jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/catalogo-legado', () => ({
  referenciasDelGradoLegado: jest.fn(),
}));
jest.mock('../../common/espejo-membresias', () => ({
  espejarPersona: jest.fn(),
}));

import { BadRequestException } from '@nestjs/common';
import { db } from '../../db';
import { referenciasDelGradoLegado } from '../../common/catalogo-legado';
import { espejarPersona } from '../../common/espejo-membresias';
import { UsersService } from './users.service';

const anterior = {
  id: 'disciplina',
  userId: 'alumno',
  discipline: 'hapkido',
  currentGrade: 'Verde',
  currentGradeOrder: 5,
  gradeId: 'grado-verde',
  artId: 'hapkido',
  since: '2020-01-01',
};

function preparar(existente: typeof anterior | null = anterior) {
  let guardado: Record<string, unknown> = {};
  const cadena = {
    from: () => cadena,
    where: () => cadena,
    limit: () => Promise.resolve(existente ? [existente] : []),
    set: (datos: Record<string, unknown>) => {
      guardado = datos;
      return cadena;
    },
    values: (datos: Record<string, unknown>) => {
      guardado = datos;
      return cadena;
    },
    returning: () => Promise.resolve([{ ...existente, ...guardado }]),
  };
  Object.assign(db, {
    select: () => cadena,
    update: () => cadena,
    insert: () => cadena,
  });
  return { service: new UsersService(), datos: () => guardado };
}

describe('Disciplinas · transición al catálogo', () => {
  beforeEach(() => jest.clearAllMocks());

  it('corregir la antigüedad conserva el grado y el orden históricos, aunque se reenvíe su nombre', async () => {
    const { service, datos } = preparar();
    const fila = await service.setDiscipline('alumno', {
      discipline: 'hapkido',
      currentGrade: 'Verde',
      since: '2021-02-03',
    });
    expect(referenciasDelGradoLegado).not.toHaveBeenCalled();
    expect(datos()).not.toHaveProperty('currentGradeOrder');
    expect(fila).toMatchObject({
      gradeId: 'grado-verde',
      currentGradeOrder: 5,
      since: '2021-02-03',
    });
  });

  it('un grado desconocido conserva el texto y quita la referencia anterior', async () => {
    jest.mocked(referenciasDelGradoLegado).mockResolvedValue({
      artId: 'hapkido',
      gradeId: null,
      currentGradeOrder: null,
    });
    const { service } = preparar();
    const fila = await service.setDiscipline('alumno', {
      discipline: 'hapkido',
      currentGrade: 'Grado de la escuela',
    });
    expect(fila).toMatchObject({
      currentGrade: 'Grado de la escuela',
      gradeId: null,
      currentGradeOrder: null,
    });
  });

  it('quitar un cinturón quita también su grado enlazado y su orden', async () => {
    jest.mocked(referenciasDelGradoLegado).mockResolvedValue({
      artId: 'hapkido',
      gradeId: null,
      currentGradeOrder: null,
    });
    const { service } = preparar();
    const fila = await service.setDiscipline('alumno', {
      discipline: 'hapkido',
      currentGrade: null,
    });
    expect(fila).toMatchObject({
      currentGrade: null,
      gradeId: null,
      currentGradeOrder: null,
    });
    expect(espejarPersona).toHaveBeenCalledWith('alumno', {
      belt: null,
      trainsSince: '2020-01-01',
    });
  });

  it('un nuevo grado conocido guarda la referencia y la instantánea de su orden', async () => {
    jest.mocked(referenciasDelGradoLegado).mockResolvedValue({
      artId: 'hapkido',
      gradeId: 'grado-azul',
      currentGradeOrder: 7,
    });
    const { service } = preparar(null);
    const fila = await service.setDiscipline('alumno', {
      discipline: 'hapkido',
      currentGrade: 'Azul',
    });
    expect(fila).toMatchObject({
      currentGrade: 'Azul',
      gradeId: 'grado-azul',
      currentGradeOrder: 7,
    });
  });

  it('taekwondo no pisa el cinturón de hapkido del espejo de Membresías', async () => {
    jest.mocked(referenciasDelGradoLegado).mockResolvedValue({
      artId: 'taekwondo',
      gradeId: null,
      currentGradeOrder: null,
    });
    const { service } = preparar(null);
    await service.setDiscipline('alumno', {
      discipline: 'taekwondo',
      currentGrade: '8.º kup',
    });
    expect(espejarPersona).not.toHaveBeenCalled();
  });

  it('rechaza fechas imposibles antes de escribir', async () => {
    const { service } = preparar();
    await expect(
      service.setDiscipline('alumno', {
        discipline: 'hapkido',
        since: '2026-02-30',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
