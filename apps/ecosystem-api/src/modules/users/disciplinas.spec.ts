/**
 * El cinturón de una persona en cada arte, contra PostgreSQL de verdad: qué se
 * acepta, qué se guarda y qué llega al carnet de Membresías.
 */
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/espejo-membresias', () => ({
  espejarPersona: jest.fn(),
}));

import { BadRequestException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { espejarPersona } from '../../common/espejo-membresias';
import { validarGrado } from '../../common/validacion';
import {
  baseDePrueba,
  migracion,
  SEMILLAS_DEL_CATALOGO,
  VACIAR,
  type BaseDePrueba,
} from '../../../test/base-de-prueba';
import { UsersService } from './users.service';

jest.setTimeout(60000);

const id = (n: number) =>
  `f1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const club = id(10),
  otroClub = id(11),
  alumno = id(1);
const hapkido = 'a1000000-0000-4000-8000-000000000001',
  taekwondo = 'a1000000-0000-4000-8000-000000000002',
  karate = 'a1000000-0000-4000-8000-000000000004';

describe('El cinturón de una persona', () => {
  let base: BaseDePrueba;
  let servicio: UsersService;

  beforeAll(async () => {
    base = await baseDePrueba();
    Object.setPrototypeOf(db, base.database);
    servicio = new UsersService();
  });
  afterAll(async () => {
    await base?.pg.close();
  });
  beforeEach(async () => {
    await base.pg.exec(VACIAR);
    await base.pg.exec(SEMILLAS_DEL_CATALOGO);
    await base.database.insert(schema.users).values({
      id: alumno,
      email: 'alumno@demo.invalid',
      fullName: 'ALUMNO',
    });
    await base.database.insert(schema.organizations).values([
      { id: club, name: 'Club de dos artes', type: 'CLUB' },
      { id: otroClub, name: 'Club de karate', type: 'CLUB' },
    ]);
    await base.database.insert(schema.organizationArts).values([
      { orgId: club, artId: hapkido },
      { orgId: club, artId: taekwondo },
      { orgId: otroClub, artId: karate },
    ]);
    await base.database
      .insert(schema.orgMembers)
      .values({ userId: alumno, orgId: club, role: 'student' });
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      currentGrade: 'Verde',
      since: '2020-01-01',
    });
    jest.clearAllMocks();
  });

  const guardado = () =>
    base.database
      .select()
      .from(schema.userDisciplines)
      .where(eq(schema.userDisciplines.userId, alumno))
      .orderBy(schema.userDisciplines.discipline);

  const grado = async (listId: string, name: string) =>
    (
      await base.database
        .select()
        .from(schema.grades)
        .where(
          and(eq(schema.grades.listId, listId), eq(schema.grades.name, name)),
        )
    )[0];

  /** La plantilla que rige en un arte sin que nadie haya elegido otra. */
  const plantilla = async (artId: string) =>
    (
      await base.database
        .select()
        .from(schema.martialArts)
        .where(eq(schema.martialArts.id, artId))
    )[0].defaultListId!;

  it('corregir la antigüedad no toca el cinturón', async () => {
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      since: '2021-02-03',
    });
    expect(await guardado()).toMatchObject([
      { currentGrade: 'Verde', since: '2021-02-03' },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belts: [expect.objectContaining({ art: 'hapkido', name: 'Verde' })],
      trainsSince: '2021-02-03',
    });
  });

  it('quitar el cinturón conserva la antigüedad y llega al carnet', async () => {
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      gradeId: null,
    });
    expect(await guardado()).toMatchObject([
      {
        gradeId: null,
        currentGrade: null,
        gradeOrder: null,
        since: '2020-01-01',
      },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belts: [
        expect.objectContaining({ art: 'hapkido', gradeId: null, name: null }),
      ],
      trainsSince: '2020-01-01',
    });
  });

  it('cada arte lleva el suyo, y a Membresías van los dos con sus colores', async () => {
    const lista = await plantilla(taekwondo);
    for (const nombre of ['8.º kup', '7.º kup']) {
      await servicio.setDiscipline(alumno, {
        discipline: 'taekwondo',
        gradeId: (await grado(lista, nombre)).id,
        since: '2018-05-05',
      });
    }
    const kup = await grado(lista, '7.º kup');
    const verde = await grado(await plantilla(hapkido), 'Verde');
    expect(await guardado()).toMatchObject([
      { discipline: 'hapkido', gradeId: verde.id, currentGrade: 'Verde' },
      {
        discipline: 'taekwondo',
        gradeId: kup.id,
        currentGrade: '7.º kup',
        gradeOrder: kup.sortOrder,
      },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belts: [verde, kup].map((g, i) => ({
        art: ['hapkido', 'taekwondo'][i],
        gradeId: g.id,
        name: g.name,
        sortOrder: g.sortOrder,
        color: g.color,
        secondaryColor: g.secondaryColor,
        pattern: g.pattern,
      })),
      // «Entrena desde» es uno por persona: el más antiguo.
      trainsSince: '2018-05-05',
    });
  });

  it('solo se otorga un cinturón de la lista de su club', async () => {
    const deKarate = await grado(await plantilla(karate), '5.º kyu');
    for (const pedido of [
      { discipline: 'karate', gradeId: deKarate.id },
      { discipline: 'hapkido', gradeId: deKarate.id },
      { discipline: 'hapkido', currentGrade: 'Fucsia' },
    ]) {
      await expect(
        servicio.setDiscipline(alumno, pedido),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await guardado()).toMatchObject([{ currentGrade: 'Verde' }]);
    expect(espejarPersona).not.toHaveBeenCalled();

    // En cuanto entra al club que lo enseña, sí.
    await base.database
      .insert(schema.orgMembers)
      .values({ userId: alumno, orgId: otroClub, role: 'student' });
    await expect(
      servicio.setDiscipline(alumno, {
        discipline: 'karate',
        gradeId: deKarate.id,
      }),
    ).resolves.toMatchObject({ currentGrade: '5.º kyu' });
  });

  it('dejar un arte borra su fila, y a Membresías le llegan las que quedan', async () => {
    await servicio.setDiscipline(alumno, { discipline: 'taekwondo' });
    await servicio.quitarDisciplina(alumno, 'hapkido');
    expect(await guardado()).toMatchObject([
      { discipline: 'taekwondo', currentGrade: null },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belts: [expect.objectContaining({ art: 'taekwondo', name: null })],
      trainsSince: null,
    });
    // Repetirlo no avisa de nada.
    jest.clearAllMocks();
    await servicio.quitarDisciplina(alumno, 'hapkido');
    expect(espejarPersona).not.toHaveBeenCalled();
  });

  it('corregir la lista cambia el color que se ve, no el nombre que se otorgó', async () => {
    const verde = await grado(await plantilla(hapkido), 'Verde');
    await base.database
      .update(schema.grades)
      .set({ name: 'Verde claro', color: '#00ff00' })
      .where(eq(schema.grades.id, verde.id));
    const { disciplines, arts } = (await servicio.getProfile(alumno))!;
    expect(disciplines).toMatchObject([
      { artName: 'Hapkido', currentGrade: 'Verde', color: '#00ff00' },
    ]);
    expect(arts.map((a) => [a.slug, a.lists.length])).toEqual([
      ['hapkido', 1],
      ['taekwondo', 1],
    ]);
    expect(arts[0].lists[0].grades.map((g) => g.name)).toContain('Verde claro');
  });

  it('la 0026 enlaza lo que coincide exacto y conserva el texto de lo demás', async () => {
    await base.pg.exec(`
      DROP INDEX ecosystem.uq_user_disciplines_user_art;
      ALTER TABLE ecosystem.user_disciplines DROP COLUMN grade_id, DROP COLUMN grade_order;
      DELETE FROM ecosystem.user_disciplines;
      INSERT INTO ecosystem.user_disciplines (user_id, discipline, current_grade) VALUES
        ('${alumno}', 'hapkido', 'Verde'),
        ('${alumno}', 'taekwondo', 'Amarillo'),
        ('${alumno}', 'judo', NULL);
    `);
    await base.pg.exec(migracion('0026_cinturon_por_arte'));
    const verde = await grado(await plantilla(hapkido), 'Verde');
    expect(await guardado()).toMatchObject([
      { discipline: 'hapkido', gradeId: verde.id, gradeOrder: verde.sortOrder },
      { discipline: 'judo', gradeId: null, currentGrade: null },
      { discipline: 'taekwondo', gradeId: null, currentGrade: 'Amarillo' },
    ]);
  });

  it('la 0026 deja con hapkido a los clubes que nacieron sin decir su arte', async () => {
    const nuevo = id(12),
      federacion = id(13);
    await base.database.insert(schema.organizations).values([
      { id: nuevo, name: 'Club de entonces', type: 'CLUB' },
      { id: federacion, name: 'Federación', type: 'FEDERATION' },
    ]);
    await base.pg.exec(`
      DROP INDEX ecosystem.uq_user_disciplines_user_art;
      ALTER TABLE ecosystem.user_disciplines DROP COLUMN grade_id, DROP COLUMN grade_order;
    `);
    await base.pg.exec(migracion('0026_cinturon_por_arte'));
    const quienEnsena = await base.database
      .select({
        orgId: schema.organizationArts.orgId,
        artId: schema.organizationArts.artId,
        modo: schema.organizationArts.selectionMode,
      })
      .from(schema.organizationArts)
      .orderBy(schema.organizationArts.orgId, schema.organizationArts.artId);
    expect(quienEnsena).toEqual([
      { orgId: club, artId: hapkido, modo: 'inherit' },
      { orgId: club, artId: taekwondo, modo: 'inherit' },
      { orgId: otroClub, artId: karate, modo: 'inherit' },
      { orgId: nuevo, artId: hapkido, modo: 'inherit' },
    ]);
  });
});

describe('Lo que se acepta como grado', () => {
  it.each([
    undefined,
    {},
    { discipline: '  ' },
    { discipline: 'x'.repeat(81) },
    { discipline: 'hapkido', currentGrade: '' },
    { discipline: 'hapkido', currentGrade: 7 },
    { discipline: 'hapkido', currentGrade: 'x'.repeat(51) },
    { discipline: 'hapkido', gradeId: 'verde' },
    { discipline: 'hapkido', currentGrade: 'Verde\u0000' },
    { discipline: 'hapkido', since: '2026-02-30' },
    { discipline: 'hapkido', since: '2026-13-01' },
    { discipline: 'hapkido', since: '01/02/2026' },
  ])('rechaza %j', (datos) => {
    expect(() => validarGrado(datos as never)).toThrow(BadRequestException);
  });

  it('deja pasar lo que manda el portal, y `null` para borrar', () => {
    for (const datos of [
      { discipline: 'hapkido', currentGrade: 'Verde/Azul', since: null },
      { discipline: 'hapkido', currentGrade: null, since: '2024-02-29' },
      { discipline: 'hapkido' },
    ]) {
      expect(validarGrado(datos)).toBe(datos);
    }
  });
});
