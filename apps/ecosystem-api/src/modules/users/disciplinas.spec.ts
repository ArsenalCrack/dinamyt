/**
 * El grado de una persona, contra PostgreSQL de verdad: qué se guarda y qué
 * llega al carnet de Membresías, que solo tiene sitio para un cinturón.
 */
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/espejo-membresias', () => ({
  espejarPersona: jest.fn(),
}));

import { BadRequestException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { espejarPersona } from '../../common/espejo-membresias';
import { validarGrado } from '../../common/validacion';
import { baseDePrueba, type BaseDePrueba } from '../../../test/base-de-prueba';
import { UsersService } from './users.service';

jest.setTimeout(60000);

describe('El grado de una persona', () => {
  let base: BaseDePrueba;
  let servicio: UsersService;
  let alumno: string;

  beforeAll(async () => {
    base = await baseDePrueba();
    Object.setPrototypeOf(db, base.database);
    servicio = new UsersService();
  });
  afterAll(async () => {
    await base?.pg.close();
  });
  beforeEach(async () => {
    jest.clearAllMocks();
    await base.pg.exec('TRUNCATE ecosystem.users CASCADE');
    const [persona] = await base.database
      .insert(schema.users)
      .values({ email: 'alumno@demo.invalid', fullName: 'ALUMNO' })
      .returning();
    alumno = persona.id;
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      currentGrade: 'Verde',
      since: '2020-01-01',
    });
  });

  const guardado = () =>
    base.database
      .select()
      .from(schema.userDisciplines)
      .where(eq(schema.userDisciplines.userId, alumno));

  it('corregir la antigüedad no toca el cinturón', async () => {
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      since: '2021-02-03',
    });
    expect(await guardado()).toMatchObject([
      { currentGrade: 'Verde', since: '2021-02-03' },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belt: 'Verde',
      trainsSince: '2021-02-03',
    });
  });

  it('quitar el cinturón conserva la antigüedad y llega al carnet', async () => {
    await servicio.setDiscipline(alumno, {
      discipline: 'hapkido',
      currentGrade: null,
    });
    expect(await guardado()).toMatchObject([
      { currentGrade: null, since: '2020-01-01' },
    ]);
    expect(espejarPersona).toHaveBeenLastCalledWith(alumno, {
      belt: null,
      trainsSince: '2020-01-01',
    });
  });

  it('el grado de otro arte se guarda aparte y no pisa el del carnet', async () => {
    jest.clearAllMocks();
    for (const currentGrade of ['8.º kup', '7.º kup']) {
      await servicio.setDiscipline(alumno, {
        discipline: 'taekwondo',
        currentGrade,
      });
    }
    expect(espejarPersona).not.toHaveBeenCalled();
    const filas = await guardado();
    expect(filas.map((f) => [f.discipline, f.currentGrade]).sort()).toEqual([
      ['hapkido', 'Verde'],
      ['taekwondo', '7.º kup'],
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
