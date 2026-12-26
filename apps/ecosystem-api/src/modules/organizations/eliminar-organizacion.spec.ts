/**
 * Eliminar una organización, contra PostgreSQL de verdad.
 *
 * Lo que se rompe aquí no es la decisión, es una llave foránea: la migración
 * 0025 le dio a cada club una fila en `organization_arts`, y con eso eliminar
 * CUALQUIER club devolvía un 500. Una base simulada no lo ve.
 */
jest.mock('../../db', () => ({ db: {} }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { baseDePrueba, type BaseDePrueba } from '../../../test/base-de-prueba';
import type { JwtTokenService } from '../auth/jwt.service';
import type { MailerService } from '../auth/mailer.service';
import type { UsersService } from '../users/users.service';
import type { OrgNotificationsService } from './org-notifications.service';
import { OrganizationsService } from './organizations.service';

jest.setTimeout(60000);

/** La plantilla de hapkido de la 0025, la que recibe cada club que ya existía. */
const HAPKIDO = 'a1000000-0000-4000-8000-000000000001';
const LISTA_LOCAL = 'b1000000-0000-4000-8000-000000000001';

describe('Eliminar una organización', () => {
  let base: BaseDePrueba;
  let servicio: OrganizationsService;

  beforeAll(async () => {
    base = await baseDePrueba();
    // El servicio usa el `db` del módulo: aquí hereda de la base en memoria.
    Object.setPrototypeOf(db, base.database);
    servicio = new OrganizationsService(
      {} as UsersService,
      {} as JwtTokenService,
      {} as MailerService,
      {} as OrgNotificationsService,
    );
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  async function crear(name: string, type: 'CLUB' | 'LEAGUE' = 'CLUB') {
    const [org] = await base.database
      .insert(schema.organizations)
      .values({ name, type })
      .returning();
    return org.id;
  }

  it('un club vacío se va con su arte y su lista elegida', async () => {
    const club = await crear('Club que se cierra');
    const otro = await crear('Club que sigue');
    await base.database.insert(schema.organizationArts).values(
      [club, otro].map((orgId) => ({
        orgId,
        artId: HAPKIDO,
        selectionMode: 'list',
        gradeListId: LISTA_LOCAL,
      })),
    );

    await expect(servicio.remove(club)).resolves.toEqual({ ok: true });

    const quedan = await base.database.select().from(schema.organizationArts);
    expect(quedan.map((fila) => fila.orgId)).toEqual([otro]);
    await expect(servicio.remove(club)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('con listas de cinturones propias no se elimina, y dice qué hacer', async () => {
    const liga = await crear('Liga con lista', 'LEAGUE');
    await base.database
      .insert(schema.gradeLists)
      .values({ artId: HAPKIDO, ownerOrgId: liga, name: 'Lista de la liga' });

    const intento = servicio.remove(liga);
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toThrow(/listas de cinturones propias/);
  });

  it('un club con historial se desactiva, no da un 500', async () => {
    const club = await crear('Club que invitó a alguien');
    await base.database
      .insert(schema.orgInvitations)
      .values({ orgId: club, email: 'alguien@demo.invalid' });

    const intento = servicio.remove(club);
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toThrow(/desactívala en su lugar/);
  });
});
