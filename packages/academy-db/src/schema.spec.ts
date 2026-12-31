import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect } from 'vitest';
import { createTestDb } from './testing';
import {
  academyUsers,
  clubMembers,
  clubs,
  contents,
  contentViews,
  enrollments,
  gradeAdvancements,
  gradeLists,
  grades,
  martialArts,
} from './schema';

const CLUB = '00000000-0000-0000-0000-0000000000c1';
const OTRO_CLUB = '00000000-0000-0000-0000-0000000000c2';
const LISTA = '00000000-0000-0000-0000-0000000000a1';
const BLANCO = '00000000-0000-0000-0000-0000000000b1';
const AMARILLO = '00000000-0000-0000-0000-0000000000b2';
const ALUMNO = '00000000-0000-0000-0000-000000000021';
const MAESTRO = '00000000-0000-0000-0000-000000000022';

/** Dos clubes que enseñan lo mismo con la misma lista. */
async function conDosClubes() {
  const db = await createTestDb();
  await db.insert(clubs).values([
    { id: CLUB, name: 'Club' },
    { id: OTRO_CLUB, name: 'Otro club' },
  ]);
  const [arte] = await db
    .insert(martialArts)
    .values({ slug: 'hapkido', name: 'Hapkido' })
    .returning();
  await db.insert(gradeLists).values({ id: LISTA, martialArtId: arte.id, name: 'Lista' });
  await db.insert(grades).values([
    { id: BLANCO, gradeListId: LISTA, name: 'Blanco', orderIndex: 1, color: '#ffffff' },
    { id: AMARILLO, gradeListId: LISTA, name: 'Amarillo', orderIndex: 2, color: '#ffd400' },
  ]);
  return { db, arte };
}

describe('academy-db (el esquema en PGlite)', () => {
  it('una matrícula por club y arte: la misma persona puede estar en dos clubes', async () => {
    const { db, arte } = await conDosClubes();
    const suya = { studentUserId: ALUMNO, martialArtId: arte.id };
    await db.insert(enrollments).values([
      { ...suya, clubId: CLUB, currentGradeId: BLANCO, beltName: 'Blanco' },
      { ...suya, clubId: OTRO_CLUB },
    ]);
    await expect(db.insert(enrollments).values({ ...suya, clubId: CLUB })).rejects.toThrow();
  });

  it('una persona tiene un solo papel en cada club', async () => {
    const { db } = await conDosClubes();
    await db.insert(clubMembers).values([
      { clubId: CLUB, userId: MAESTRO, role: 'admin' },
      { clubId: OTRO_CLUB, userId: MAESTRO, role: 'student' },
    ]);
    await expect(
      db.insert(clubMembers).values({ clubId: CLUB, userId: MAESTRO, role: 'student' }),
    ).rejects.toThrow();
  });

  it('el avance de grado guarda los nombres tal como eran', async () => {
    const { db, arte } = await conDosClubes();
    const [matricula] = await db
      .insert(enrollments)
      .values({ clubId: CLUB, studentUserId: ALUMNO, martialArtId: arte.id })
      .returning();
    await db.insert(gradeAdvancements).values({
      enrollmentId: matricula.id,
      fromGradeId: BLANCO,
      toGradeId: AMARILLO,
      fromGradeName: 'Blanco',
      toGradeName: 'Amarillo',
      approvedByUserId: MAESTRO,
      approvedByName: 'Maestro Cóndor',
    });
    await db.update(grades).set({ name: 'Dorado' });
    const [avance] = await db.select().from(gradeAdvancements);
    expect(avance).toMatchObject({ fromGradeName: 'Blanco', toGradeName: 'Amarillo' });
  });

  it('la vista de contenido es única por (contenido, estudiante)', async () => {
    const { db, arte } = await conDosClubes();
    const [unidad] = await db
      .insert(contents)
      .values({
        clubId: CLUB,
        martialArtId: arte.id,
        title: 'Caídas básicas',
        type: 'texto',
        body: 'Nakbop: caída frontal, lateral y hacia atrás.',
        createdByUserId: MAESTRO,
      })
      .returning();
    const vista = { contentId: unidad.id, studentUserId: ALUMNO };
    await db.insert(contentViews).values(vista);
    await expect(db.insert(contentViews).values(vista)).rejects.toThrow();
  });

  it('el usuario local es único por ecosystem_user_id', async () => {
    const db = await createTestDb();
    await db.insert(academyUsers).values({ ecosystemUserId: ALUMNO, fullName: 'Alumno Uno' });
    await expect(
      db.insert(academyUsers).values({ ecosystemUserId: ALUMNO }),
    ).rejects.toThrow();
  });
});

describe('la migración 0007, sobre una base de antes de los clubes', () => {
  const CARPETA = join(__dirname, '..', 'drizzle', 'migrations');
  const { entries } = JSON.parse(readFileSync(join(CARPETA, 'meta', '_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  };
  const sql = (idx: number) =>
    readFileSync(join(CARPETA, `${entries.find((e) => e.idx === idx)!.tag}.sql`), 'utf8');

  /** Como la dejaba la siembra vieja: Hapkido con un cinturón, y nada más. */
  async function baseVieja() {
    const pg = new PGlite();
    for (const { idx } of entries.filter((e) => e.idx < 7)) await pg.exec(sql(idx));
    await pg.exec(`
      INSERT INTO academy.martial_arts (id, name) VALUES ('${LISTA}', 'Hapkido');
      INSERT INTO academy.grades (id, martial_art_id, name, order_index)
        VALUES ('${BLANCO}', '${LISTA}', 'Blanco', 1);`);
    return pg;
  }

  it('solo con el catálogo sembrado, pasa y lo deja vacío para el del portal', async () => {
    const pg = await baseVieja();
    await pg.exec(sql(7));
    const { rows } = await pg.query('SELECT count(*)::int AS n FROM academy.martial_arts');
    expect(rows).toEqual([{ n: 0 }]);
  });

  it('con datos sin club se para, y no toca nada', async () => {
    const pg = await baseVieja();
    await pg.exec(`
      INSERT INTO academy.contents (martial_art_id, grade_id, title, type, created_by_user_id)
        VALUES ('${LISTA}', '${BLANCO}', 'Caídas', 'texto', '${MAESTRO}');`);
    await expect(pg.transaction((tx) => tx.exec(sql(7)))).rejects.toThrow(/antes de los clubes/);
    const { rows } = await pg.query('SELECT count(*)::int AS n FROM academy.contents');
    expect(rows).toEqual([{ n: 1 }]);
  });
});
