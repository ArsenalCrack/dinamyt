import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AcademyRole, ClubParaAcademy } from '@dinamyt/shared';
import { and, asc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../../db';
import {
  organizations,
  orgMembers,
  userDisciplines,
  users,
} from '../../db/schema';
import { absolutaMedia } from '../../common/almacen-imagenes';
import { papelEnAcademy } from '../../common/roles-por-app';
import { esUuid } from '../../common/validacion';
import type { JwtPayload } from '../auth/jwt.service';
import {
  artesDeOrganizaciones,
  type ArteQueEnsena,
} from '../catalog/artes-de-la-org';
import { OrganizationsService } from '../organizations/organizations.service';

type Pase = Pick<JwtPayload, 'sub' | 'is_super_admin'>;

/**
 * Su cuenta sigue en pie. Vencido el plazo para arrepentirse, se borra una
 * aplicación tras otra (`SupresionService`): lo que Academy ya borró no puede
 * volverle de aquí.
 */
const cuentaEnPie = () =>
  and(
    eq(users.isActive, true),
    or(isNull(users.borrarEl), gt(users.borrarEl, new Date())),
  );

/** Un club tiene cientos de personas; el tope es para no devolver la base. */
const TOPE_DE_PERSONAS = 5000;

@Injectable()
export class AcademyService {
  constructor(private readonly organizations: OrganizationsService) {}

  /**
   * Un club como lo necesita Academy, visto por quien pregunta. Ver
   * `ClubParaAcademy`.
   *
   * El papel se mira en la base y no en el pase: a quien se lo quitaron deja de
   * servirle aunque su pase tenga media hora por delante.
   */
  async club(user: Pase, orgId: string): Promise<ClubParaAcademy> {
    if (!esUuid(orgId)) throw new BadRequestException('El club no es válido.');
    const [club] = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        isActive: organizations.isActive,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    if (!club || club.isActive === false)
      throw new NotFoundException('Ese club ya no existe.');

    const role = await this.papelDe(user, orgId);
    if (!role)
      throw new ForbiddenException(
        'No tienes un papel en Academy en este club.',
      );

    const arts = (await artesDeOrganizaciones([orgId])).get(orgId)!;
    return {
      club: {
        id: club.id,
        name: club.name,
        logoUrl: absolutaMedia(club.logoUrl) ?? null,
      },
      role,
      canPromote:
        user.is_super_admin ||
        (await this.organizations.esGestorDe(user.sub, orgId)),
      arts,
      ...(await this.gente(orgId, arts, role === 'student' ? user.sub : null)),
    };
  }

  private async papelDe(
    user: Pase,
    orgId: string,
  ): Promise<AcademyRole | null> {
    if (user.is_super_admin) return 'admin';
    const [fila] = await db
      .select({ role: orgMembers.role, roleAcademy: orgMembers.roleAcademy })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(
        and(
          eq(orgMembers.orgId, orgId),
          eq(orgMembers.userId, user.sub),
          cuentaEnPie(),
        ),
      );
    return papelEnAcademy(fila);
  }

  /** La gente del club con papel en Academy, o solo `sub`. */
  private async gente(
    orgId: string,
    arts: readonly ArteQueEnsena[],
    sub: string | null,
  ): Promise<Pick<ClubParaAcademy, 'people' | 'everyone'>> {
    const suya = and(
      eq(orgMembers.orgId, orgId),
      sub ? eq(orgMembers.userId, sub) : undefined,
    );
    const filas = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: orgMembers.role,
        roleAcademy: orgMembers.roleAcademy,
      })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(and(suya, cuentaEnPie()))
      .orderBy(asc(users.fullName), asc(users.id))
      .limit(TOPE_DE_PERSONAS);

    const cinturones = arts.length
      ? await db
          .select({
            userId: userDisciplines.userId,
            art: userDisciplines.discipline,
            gradeId: userDisciplines.gradeId,
            name: userDisciplines.currentGrade,
          })
          .from(userDisciplines)
          .innerJoin(orgMembers, eq(orgMembers.userId, userDisciplines.userId))
          .where(
            and(
              suya,
              inArray(
                userDisciplines.discipline,
                arts.map((a) => a.slug),
              ),
            ),
          )
          .orderBy(asc(userDisciplines.discipline))
      : [];
    const porPersona = new Map<
      string,
      ClubParaAcademy['people'][number]['belts']
    >();
    for (const { userId, ...cinturon } of cinturones)
      porPersona.set(userId, [...(porPersona.get(userId) ?? []), cinturon]);

    const people = filas.flatMap((f) => {
      const role = papelEnAcademy(f);
      if (!role) return [];
      return [
        {
          id: f.id,
          fullName: f.fullName,
          email: f.email,
          avatarUrl: absolutaMedia(f.avatarUrl) ?? null,
          role,
          belts: porPersona.get(f.id) ?? [],
        },
      ];
    });
    // Con el tope alcanzado falta gente: no se puede decir que sean todos.
    return { people, everyone: !sub && filas.length < TOPE_DE_PERSONAS };
  }
}
