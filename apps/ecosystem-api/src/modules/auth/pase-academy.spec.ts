/**
 * Qué clubes de Academy lleva el pase, contra PostgreSQL de verdad: a un club
 * cerrado lo descarta la consulta, y una base de mentira diría que sí a todos.
 */
jest.mock('../../db', () => ({ db: {} }));

import { eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import {
  baseDePrueba,
  VACIAR,
  type BaseDePrueba,
} from '../../../test/base-de-prueba';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import type { JwtPayload, JwtTokenService } from './jwt.service';
import type { MailerService } from './mailer.service';
import type { SessionsService } from './sessions.service';

jest.setTimeout(60000);

const id = (n: number) =>
  `f5000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const persona = id(1);
const [condor, sur, federacion] = [id(10), id(11), id(12)];
const [academy, membresias] = [id(20), id(21)];

const VIGENTE = {
  status: 'ACTIVE' as const,
  startsAt: new Date(Date.now() - 86_400_000),
  endsAt: new Date(Date.now() + 86_400_000),
};

describe('Los clubes de Academy en el pase', () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await baseDePrueba();
    Object.setPrototypeOf(db, base.database);
    await base.database.insert(schema.subscriptionPlans).values([
      { id: academy, name: 'Academy', appsIncluded: ['academy'] },
      { id: membresias, name: 'Membresías', appsIncluded: ['membresias'] },
    ]);
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  beforeEach(async () => {
    const { pg, database } = base;
    await pg.exec(VACIAR);
    await database.insert(schema.users).values({
      id: persona,
      email: 'persona@example.invalid',
      fullName: 'PERSONA',
    });
    await database.insert(schema.organizations).values([
      { id: federacion, name: 'Federación', type: 'FEDERATION' },
      { id: sur, name: 'Dojang Sur', type: 'CLUB' },
      {
        id: condor,
        name: 'Academia Cóndor',
        type: 'CLUB',
        parentId: federacion,
      },
    ]);
  });

  const esta = (orgId: string, role: string, roleAcademy?: string) =>
    base.database
      .insert(schema.orgMembers)
      .values({ orgId, userId: persona, role, roleAcademy });
  const paga = (orgId: string, planId: string) =>
    base.database
      .insert(schema.subscriptions)
      .values({ orgId, planId, ...VIGENTE });

  async function pase(): Promise<JwtPayload> {
    let firmado: JwtPayload | undefined;
    const service = new AuthService(
      {} as UsersService,
      {
        signToken: (p: JwtPayload) => {
          firmado = p;
          return '';
        },
      } as unknown as JwtTokenService,
      {} as MailerService,
      {} as SessionsService,
    );
    const [user] = await base.database.select().from(schema.users);
    await (
      service as unknown as {
        buildToken: (u: typeof user, jti: string) => Promise<string>;
      }
    ).buildToken(user, 'sesion-1');
    return firmado!;
  }

  it('los que la pagan, ellos o su federación, por su nombre', async () => {
    await esta(sur, 'maestro');
    await esta(condor, 'competitor');
    await paga(federacion, academy);
    await paga(sur, membresias);
    // Maestro en el club sin Academy: eso no se la abre en ese.
    expect((await pase()).academy_clubs).toEqual([
      { id: condor, name: 'Academia Cóndor' },
    ]);

    await paga(sur, academy);
    expect((await pase()).academy_clubs).toEqual([
      { id: condor, name: 'Academia Cóndor' },
      { id: sur, name: 'Dojang Sur' },
    ]);
  });

  it('con plan personal, todos los suyos', async () => {
    await esta(sur, 'member');
    await base.database
      .insert(schema.userSubscriptions)
      .values({ userId: persona, planId: academy, ...VIGENTE });
    expect((await pase()).academy_clubs).toEqual([
      { id: sur, name: 'Dojang Sur' },
    ]);
  });

  it('ni donde es acudiente o auxiliar, ni uno cerrado', async () => {
    await esta(condor, 'guardian');
    await esta(sur, 'staff');
    await paga(federacion, academy);
    await paga(sur, academy);
    const payload = await pase();
    expect(payload.app_scopes).toEqual(['academy']);
    expect(payload.academy_clubs).toEqual([]);

    await base.database
      .update(schema.orgMembers)
      .set({ role: 'student' })
      .where(eq(schema.orgMembers.userId, persona));
    await base.database
      .update(schema.organizations)
      .set({ isActive: false })
      .where(eq(schema.organizations.id, condor));
    expect((await pase()).academy_clubs).toEqual([
      { id: sur, name: 'Dojang Sur' },
    ]);
  });

  it('un papel puesto a mano que Academy no conoce no cuenta', async () => {
    await esta(sur, 'student', 'maestro');
    await paga(sur, academy);
    expect(await pase()).toMatchObject({
      role_academy: 'student',
      academy_clubs: [{ id: sur }],
    });
  });
});
