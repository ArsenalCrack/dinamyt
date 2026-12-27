/**
 * Qué enseña cada club, y cuándo se entera Membresías, contra PostgreSQL de
 * verdad: lo que se juzga es a quién le llega un cambio hecho en otra parte.
 */
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/espejo-membresias', () => ({
  espejoConfigurado: () => true,
  espejarClub: jest.fn(),
  espejarAlta: jest.fn(),
  espejarPlan: jest.fn().mockResolvedValue({ encontrado: true }),
}));

import { BadRequestException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import {
  espejarAlta,
  espejarClub,
  espejarPlan,
} from '../../common/espejo-membresias';
import {
  baseDePrueba,
  SEMILLAS_DEL_CATALOGO,
  VACIAR,
  type BaseDePrueba,
} from '../../../test/base-de-prueba';
import type { JwtTokenService } from '../auth/jwt.service';
import type { MailerService } from '../auth/mailer.service';
import type { OrgNotificationsService } from '../organizations/org-notifications.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { SyncController } from '../sync/sync.controller';
import { UsersService } from '../users/users.service';
import { artesDeOrganizaciones } from './artes-de-la-org';
import { CatalogService } from './catalog.service';

jest.setTimeout(60000);

const id = (n: number) =>
  `f2000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const superadmin = { sub: id(1), is_super_admin: true };
const maestro = id(2),
  federacion = id(10),
  club = id(11),
  suelto = id(12),
  sinPlan = id(13);
const hapkido = 'a1000000-0000-4000-8000-000000000001',
  taekwondo = 'a1000000-0000-4000-8000-000000000002',
  judo = 'a1000000-0000-4000-8000-000000000005';

describe('Las artes de una organización', () => {
  let base: BaseDePrueba;
  let catalogo: CatalogService;
  let organizaciones: OrganizationsService;

  beforeAll(async () => {
    base = await baseDePrueba();
    Object.setPrototypeOf(db, base.database);
    organizaciones = new OrganizationsService(
      new UsersService(),
      {
        firmarInvitacion: () => Promise.resolve('token'),
      } as unknown as JwtTokenService,
      {
        enviarInvitacion: () => Promise.resolve(true),
      } as unknown as MailerService,
      {
        avisar: async () => {},
        resolverPor: async () => {},
      } as unknown as OrgNotificationsService,
    );
    catalogo = new CatalogService(organizaciones);
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  beforeEach(async () => {
    const { pg, database } = base;
    await pg.exec(`${VACIAR} TRUNCATE ecosystem.subscription_plans CASCADE;`);
    await pg.exec(SEMILLAS_DEL_CATALOGO);
    await database.insert(schema.users).values([
      {
        id: superadmin.sub,
        email: 'super@example.invalid',
        fullName: 'SUPER',
        isSuperAdmin: true,
      },
      { id: maestro, email: 'maestro@example.invalid', fullName: 'MAESTRO' },
    ]);
    await database.insert(schema.organizations).values([
      { id: federacion, name: 'Federación', type: 'FEDERATION' },
      { id: club, name: 'Club afiliado', type: 'CLUB', parentId: federacion },
      { id: suelto, name: 'Club suelto', type: 'CLUB' },
      {
        id: sinPlan,
        name: 'Club sin plan',
        type: 'CLUB',
        parentId: federacion,
      },
    ]);
    await database.insert(schema.organizationArts).values([
      { orgId: club, artId: hapkido },
      { orgId: club, artId: taekwondo },
      { orgId: suelto, artId: taekwondo },
      { orgId: sinPlan, artId: taekwondo },
    ]);
    const [plan] = await database
      .insert(schema.subscriptionPlans)
      .values({ name: 'Plan', appsIncluded: ['membresias'] })
      .returning();
    await database.insert(schema.subscriptions).values(
      [club, suelto].map((orgId) => ({
        orgId,
        planId: plan.id,
        status: 'ACTIVE' as const,
        startsAt: new Date(Date.now() - 86_400_000),
        endsAt: new Date(Date.now() + 30 * 86_400_000),
      })),
    );
    jest.clearAllMocks();
  });

  const de = async (orgId: string) =>
    (await artesDeOrganizaciones([orgId])).get(orgId)!;
  const plantillaDe = async (artId: string) =>
    (
      await base.database
        .select()
        .from(schema.martialArts)
        .where(eq(schema.martialArts.id, artId))
    )[0].defaultListId!;
  const lista = (
    ownerOrgId: string | null,
    nombre: string,
    artId = taekwondo,
  ) => ({
    artId,
    ownerOrgId,
    name: nombre,
    isPublished: true,
    grades: [
      {
        name: `Blanco de ${nombre}`,
        family: 'local',
        number: null,
        color: '#ffffff',
        secondaryColor: null,
        pattern: 'solid',
        competitionGroup: null,
      },
    ],
  });
  /** A quién se avisó, y con qué primer cinturón de cada arte. */
  const avisados = () =>
    Object.fromEntries(
      jest
        .mocked(espejarClub)
        .mock.calls.map(([orgId, { arts }]) => [
          orgId,
          Object.fromEntries(
            arts!.map((a) => [a.slug, a.grades?.[0].name ?? null]),
          ),
        ]),
    );

  it('enseña las que eligió, y con la lista que hereda o la suya', async () => {
    expect((await de(club)).map((a) => [a.slug, a.list?.id])).toEqual([
      ['hapkido', await plantillaDe(hapkido)],
      ['taekwondo', await plantillaDe(taekwondo)],
    ]);
    // La federación no ha dicho qué enseña, aunque le toque una plantilla.
    expect(await de(federacion)).toEqual([]);

    const suya = await catalogo.createList(
      superadmin,
      lista(federacion, 'FED'),
    );
    expect((await de(club))[1].list).toMatchObject({
      id: suya.id,
      grades: [{ name: 'Blanco de FED' }],
    });
    await catalogo.setOrganizationArt(superadmin, club, taekwondo, {
      selectionMode: 'none',
    });
    expect((await de(club))[1]).toEqual({
      slug: 'taekwondo',
      name: 'Taekwondo',
      list: null,
    });
  });

  it('un cambio llega a quien lo hereda y abre Membresías, y a nadie más', async () => {
    await catalogo.createList(superadmin, lista(federacion, 'FED'));
    expect(avisados()).toEqual({
      [club]: { hapkido: 'Blanco', taekwondo: 'Blanco de FED' },
    });

    jest.clearAllMocks();
    await catalogo.setOrganizationArt(superadmin, suelto, taekwondo, {
      selectionMode: 'none',
    });
    expect(avisados()).toEqual({ [suelto]: { taekwondo: null } });

    jest.clearAllMocks();
    await catalogo.removeOrganizationArt(superadmin, club, hapkido);
    expect(avisados()).toEqual({ [club]: { taekwondo: 'Blanco de FED' } });

    // Una plantilla la puede estar usando cualquiera.
    jest.clearAllMocks();
    const nueva = await catalogo.createList(superadmin, lista(null, 'DNM'));
    expect(espejarClub).not.toHaveBeenCalled();
    await catalogo.setDefaultList(superadmin, taekwondo, {
      gradeListId: nueva.id,
    });
    expect(Object.keys(avisados()).sort()).toEqual([club, suelto]);
  });

  it('guardar un borrador no avisa a nadie', async () => {
    await catalogo.createList(superadmin, {
      ...lista(club, 'Borrador'),
      isPublished: false,
    });
    expect(espejarClub).not.toHaveBeenCalled();
  });

  it('afiliar o sacar un club le cambia las listas, y se avisa', async () => {
    await catalogo.createList(superadmin, lista(federacion, 'FED'));
    jest.clearAllMocks();
    await organizaciones.afiliarClubDirecto(federacion, suelto);
    expect(avisados()).toEqual({ [suelto]: { taekwondo: 'Blanco de FED' } });

    jest.clearAllMocks();
    await organizaciones.desafiliarClub(federacion, suelto);
    expect(avisados()).toEqual({ [suelto]: { taekwondo: '10.º kup' } });
  });

  it('el barrido de cada mañana las repone', async () => {
    await new SubscriptionsService(
      {} as MailerService,
      {} as OrgNotificationsService,
    ).barrerPlanes();
    const { arts } = jest
      .mocked(espejarPlan)
      .mock.calls.find(([orgId]) => orgId === club)![2]!;
    expect(arts!.map((a) => [a.slug, a.grades!.length])).toEqual([
      ['hapkido', 11],
      ['taekwondo', 22],
    ]);
  });

  it('un club nace con las artes que se eligen al fundarlo', async () => {
    const nuevo = await organizaciones.crearMiClub(maestro, {
      name: 'Dojang nuevo',
      artIds: [taekwondo, judo, taekwondo],
    });
    expect((await de(nuevo.id)).map((a) => [a.slug, a.list?.id])).toEqual([
      ['taekwondo', await plantillaDe(taekwondo)],
      ['judo', await plantillaDe(judo)],
    ]);

    await base.database
      .update(schema.martialArts)
      .set({ isActive: false })
      .where(eq(schema.martialArts.id, judo));
    for (const artIds of [[judo], ['judo'], 'judo', [id(99)]]) {
      await expect(
        organizaciones.crearMiClub(maestro, {
          name: 'No nace',
          artIds: artIds as string[],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(
      await base.database
        .select()
        .from(schema.organizations)
        .where(eq(schema.organizations.name, 'No nace')),
    ).toEqual([]);
  });

  describe('inscribir a un alumno desde Membresías', () => {
    const secretoOriginal = process.env.ECOSYSTEM_SYNC_SECRET;
    beforeEach(() => {
      process.env.ECOSYSTEM_SYNC_SECRET = 'secreto-del-espejo';
    });
    afterEach(() => {
      if (secretoOriginal === undefined)
        delete process.env.ECOSYSTEM_SYNC_SECRET;
      else process.env.ECOSYSTEM_SYNC_SECRET = secretoOriginal;
    });

    const inscribir = (extra: object = {}) =>
      new SyncController(organizaciones).alta('secreto-del-espejo', {
        ecoOrgId: club,
        email: 'alumno@example.invalid',
        fullName: 'Alumno',
        invitadoPor: maestro,
        ...extra,
      });
    const suClub = (userId: string) =>
      base.database
        .select({
          orgId: schema.orgMembers.orgId,
          invitedByUserId: schema.orgMembers.invitedByUserId,
        })
        .from(schema.orgMembers)
        .where(eq(schema.orgMembers.userId, userId));

    it('entra al club con el cinturón que le puso su maestro', async () => {
      const kup = (await de(club))[1].list!.grades[2];
      const alta = await inscribir({
        belts: [{ art: 'taekwondo', gradeId: kup.id }],
        trainsSince: '2024-02-01',
      });
      expect(alta).toMatchObject({
        belts: [
          {
            art: 'taekwondo',
            gradeId: kup.id,
            name: kup.name,
            color: kup.color,
          },
        ],
        trainsSince: '2024-02-01',
      });
      expect(await suClub(alta.ecoSub)).toEqual([
        { orgId: club, invitedByUserId: maestro },
      ]);
      expect(espejarAlta).toHaveBeenCalledTimes(1);
    });

    it('entra aunque aquí no se conozca a quien lo inscribe', async () => {
      const { ecoSub } = await inscribir({ invitadoPor: id(99) });
      expect(await suClub(ecoSub)).toEqual([
        { orgId: club, invitedByUserId: null },
      ]);
    });

    it('sin cinturón entrena el arte, y quien ya traía uno lo conserva', async () => {
      const dan = (await de(club))[1].list!.grades[13];
      await base.database.insert(schema.users).values({
        id: id(3),
        email: 'llega@example.invalid',
        fullName: 'LLEGA DE OTRO CLUB',
        passwordHash: 'x',
      });
      await new UsersService().guardarDisciplina(id(3), 'taekwondo', {
        gradeId: dan.id,
        currentGrade: dan.name,
        gradeOrder: dan.sortOrder,
        since: '2015-03-01',
      });
      const belts = [{ art: 'taekwondo', gradeId: null }];

      expect(
        await inscribir({ email: 'llega@example.invalid', belts }),
      ).toMatchObject({
        belts: [{ art: 'taekwondo', name: dan.name }],
        trainsSince: '2015-03-01',
      });
      expect(await inscribir({ belts })).toMatchObject({
        belts: [{ art: 'taekwondo', gradeId: null, name: null }],
        trainsSince: null,
      });
    });

    it('con un cinturón que el club no usa, o una fecha imposible, no se crea la cuenta', async () => {
      const gradeId = (await de(club))[0].list!.grades[0].id;
      for (const extra of [
        { belts: [{ art: 'judo', gradeId }] },
        { belts: [{ art: 'taekwondo', gradeId }] },
        {
          belts: [{ art: 'taekwondo', gradeId: null }],
          trainsSince: '2024-02-30',
        },
      ]) {
        await expect(inscribir(extra)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }
      expect(
        await base.database
          .select()
          .from(schema.users)
          .where(eq(schema.users.email, 'alumno@example.invalid')),
      ).toEqual([]);
    });
  });
});
