/**
 * Lo que Academy recibe de un club, contra PostgreSQL de verdad: lo que se
 * juzga es quién ve a quién.
 */
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/espejo-membresias', () => ({
  espejoConfigurado: () => false,
}));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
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
import { UsersService } from '../users/users.service';
import { AcademyService } from './academy.service';

jest.setTimeout(60000);

const id = (n: number) =>
  `f4000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const club = id(10),
  otro = id(11);
const hapkido = 'a1000000-0000-4000-8000-000000000001',
  taekwondo = 'a1000000-0000-4000-8000-000000000002';

const PERSONAS = {
  dueno: id(1),
  maestro: id(2),
  coach: id(3),
  alumna: id(4),
  auxiliar: id(5),
  acudiente: id(6),
  ajeno: id(7),
  superadmin: id(8),
};
const pase = (quien: keyof typeof PERSONAS) => ({
  sub: PERSONAS[quien],
  is_super_admin: quien === 'superadmin',
});

describe('Un club para Academy', () => {
  let base: BaseDePrueba;
  let academy: AcademyService;

  beforeAll(async () => {
    base = await baseDePrueba();
    Object.setPrototypeOf(db, base.database);
    academy = new AcademyService(
      new OrganizationsService(
        new UsersService(),
        {} as JwtTokenService,
        {} as MailerService,
        {} as OrgNotificationsService,
      ),
    );
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  beforeEach(async () => {
    const { pg, database } = base;
    await pg.exec(`${VACIAR}`);
    await pg.exec(SEMILLAS_DEL_CATALOGO);
    await database.insert(schema.users).values(
      Object.entries(PERSONAS).map(([nombre, sub]) => ({
        id: sub,
        email: `${nombre}@example.invalid`,
        fullName: nombre.toUpperCase(),
        avatarUrl: nombre === 'alumna' ? '/media/foto.webp' : null,
        isSuperAdmin: nombre === 'superadmin',
      })),
    );
    await database.insert(schema.organizations).values([
      { id: club, name: 'Club', type: 'CLUB' },
      { id: otro, name: 'Otro', type: 'CLUB' },
    ]);
    await database.insert(schema.orgMembers).values([
      { orgId: club, userId: PERSONAS.dueno, role: 'owner' },
      { orgId: club, userId: PERSONAS.maestro, role: 'maestro' },
      { orgId: club, userId: PERSONAS.coach, role: 'coach' },
      { orgId: club, userId: PERSONAS.alumna, role: 'student' },
      { orgId: club, userId: PERSONAS.auxiliar, role: 'staff' },
      { orgId: club, userId: PERSONAS.acudiente, role: 'guardian' },
      { orgId: otro, userId: PERSONAS.ajeno, role: 'owner' },
      { orgId: otro, userId: PERSONAS.alumna, role: 'student' },
    ]);
    await database.insert(schema.organizationArts).values([
      { orgId: club, artId: hapkido },
      { orgId: otro, artId: taekwondo },
    ]);
    await database.insert(schema.userDisciplines).values([
      {
        userId: PERSONAS.alumna,
        discipline: 'hapkido',
        currentGrade: 'Naranja',
      },
      { userId: PERSONAS.alumna, discipline: 'taekwondo' },
    ]);
  });

  it('al maestro le da a toda la gente con papel, y las artes de su club', async () => {
    const r = await academy.club(pase('maestro'), club);

    expect(r).toMatchObject({
      club: { id: club, name: 'Club' },
      role: 'admin',
      canPromote: true,
      everyone: true,
    });
    expect(r.people.map((p) => [p.fullName, p.role])).toEqual([
      ['ALUMNA', 'student'],
      ['COACH', 'teacher'],
      ['DUENO', 'admin'],
      ['MAESTRO', 'admin'],
    ]);
    // El taekwondo lo entrena en el otro club: aquí no se nombra.
    expect(r.people[0].belts).toEqual([
      { art: 'hapkido', gradeId: null, name: 'Naranja' },
    ]);
    expect(r.arts.map((a) => a.slug)).toEqual(['hapkido']);
    expect(r.arts[0].list?.grades[0]).toMatchObject({
      name: 'Blanco',
      sortOrder: 1,
    });
  });

  it('a la alumna le da solo lo suyo', async () => {
    const r = await academy.club(pase('alumna'), club);

    expect(r).toMatchObject({
      role: 'student',
      canPromote: false,
      everyone: false,
    });
    expect(r.people.map((p) => p.id)).toEqual([PERSONAS.alumna]);
  });

  it('un papel puesto a mano que Academy no conoce no cuenta', async () => {
    await base.database
      .update(schema.orgMembers)
      .set({ roleAcademy: 'maestro' })
      .where(eq(schema.orgMembers.userId, PERSONAS.alumna));

    // Ni le abre la lista del club, ni sale en ella con un papel que no existe.
    const suyo = await academy.club(pase('alumna'), club);
    expect(suyo).toMatchObject({ role: 'student', everyone: false });
    const { people } = await academy.club(pase('dueno'), club);
    expect(people.find((p) => p.id === PERSONAS.alumna)?.role).toBe('student');
  });

  it('el coach enseña, pero los cinturones los da quien gestiona', async () => {
    const r = await academy.club(pase('coach'), club);
    expect(r).toMatchObject({ role: 'teacher', canPromote: false });
  });

  it('quien no tiene papel en ese club no entra', async () => {
    for (const quien of ['ajeno', 'auxiliar', 'acudiente'] as const)
      await expect(academy.club(pase(quien), club)).rejects.toThrow(
        ForbiddenException,
      );
  });

  it('a quien se está borrando no lo entrega, ni le abre', async () => {
    const vence = (dias: number) =>
      base.database
        .update(schema.users)
        .set({ borrarEl: new Date(Date.now() + dias * 86_400_000) })
        .where(eq(schema.users.id, PERSONAS.alumna));
    const suGente = async () =>
      (await academy.club(pase('dueno'), club)).people.map((p) => p.fullName);

    // Todavía puede arrepentirse: sigue en todo.
    await vence(3);
    expect(await suGente()).toContain('ALUMNA');
    await vence(-1);
    expect(await suGente()).toEqual(['COACH', 'DUENO', 'MAESTRO']);
    await expect(academy.club(pase('alumna'), club)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('el super admin entra a cualquiera como administrador', async () => {
    const r = await academy.club(pase('superadmin'), otro);
    expect(r).toMatchObject({ role: 'admin', canPromote: true });
    expect(r.people.map((p) => p.fullName)).toEqual(['AJENO', 'ALUMNA']);
  });

  it('un club desactivado ya no se abre', async () => {
    await base.database
      .update(schema.organizations)
      .set({ isActive: false })
      .where(eq(schema.organizations.id, club));
    await expect(academy.club(pase('dueno'), club)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('las fotos llegan con la dirección completa', async () => {
    const antes = process.env.MEDIA_PUBLIC_URL;
    process.env.MEDIA_PUBLIC_URL = 'https://media.example.invalid';
    try {
      const r = await academy.club(pase('alumna'), club);
      expect(r.people[0].avatarUrl).toBe(
        'https://media.example.invalid/media/foto.webp',
      );
    } finally {
      if (antes === undefined) delete process.env.MEDIA_PUBLIC_URL;
      else process.env.MEDIA_PUBLIC_URL = antes;
    }
  });
});
