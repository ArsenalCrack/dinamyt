#!/usr/bin/env node
/**
 * Prueba la transición real 0024 → 0025, con datos sintéticos anteriores.
 * PGlite vive solo en memoria: no lee .env, DATABASE_URL ni .localdb.
 * Las copias temporales de las migraciones permiten detener el diario en
 * 0024, introducir el legado y continuar con el migrador real de Drizzle.
 *
 * pnpm --filter @dinamyt/ecosystem-api catalogo:migracion:ensayo
 */
import assert from 'node:assert/strict';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const migrations = join(import.meta.dirname, '..', 'drizzle', 'migrations');
const journal = JSON.parse(
  await readFile(join(migrations, 'meta', '_journal.json'), 'utf8'),
);
const entry = journal.entries.find((e) => e.tag === '0025_catalogo_multiarte');
assert.ok(entry, 'la migración 0025 debe estar en el diario');
const previous = journal.entries.filter((e) => e.idx < entry.idx);
assert.ok(
  previous.every((e) => e.when < entry.when),
  'el timestamp nuevo debe avanzar',
);

const artId = (n) => `a1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const listId = (n) => `b1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const gradeId = (a, n) =>
  `c1000000-0000-4000-8000-000000${String(a).padStart(2, '0')}${String(n).padStart(4, '0')}`;
const fixtureId = (n) =>
  `d1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const club = fixtureId(1);
const league = fixtureId(2);
const person = fixtureId(3);
const secondPerson = fixtureId(4);
const academy = fixtureId(5);
const unknownId = fixtureId(105);
const temp = await mkdtemp(join(tmpdir(), 'dinamyt-catalogo-migracion-'));
const pg = new PGlite();
const db = drizzle(pg);
let checks = 0;
const pass = (description) => {
  checks++;
  console.log(`  ✔ ${description}`);
};

async function prepare(entries) {
  await mkdir(join(temp, 'meta'), { recursive: true });
  for (const migration of entries) {
    await copyFile(
      join(migrations, `${migration.tag}.sql`),
      join(temp, `${migration.tag}.sql`),
    );
  }
  await writeFile(
    join(temp, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  );
  await migrate(db, { migrationsFolder: temp, migrationsSchema: 'ecosystem' });
}

async function rejects(description, statement, parameters, code) {
  await assert.rejects(
    () => pg.query(statement, parameters),
    (error) => error.code === code,
  );
  pass(description);
}

const snapshots = () =>
  pg
    .query(
      `
  SELECT id, user_id, discipline, current_grade, since::text,
         created_at::text, updated_at::text
    FROM ecosystem.user_disciplines ORDER BY id
`,
    )
    .then((r) => r.rows);

try {
  console.log('\n1. Migraciones previas y legado sintético');
  await prepare(previous);
  await pg.query(
    `INSERT INTO ecosystem.organizations (id, name, type)
    VALUES ($1, 'Club sintético multiarte', 'CLUB'), ($2, 'Liga sintética', 'LEAGUE'),
           ($3, 'Academia sintética', 'ACADEMY')`,
    [club, league, academy],
  );
  await pg.query(
    `INSERT INTO ecosystem.users (id, email, full_name)
    VALUES ($1, 'catalogo-a@example.invalid', 'Persona sintética A'),
           ($2, 'catalogo-b@example.invalid', 'Persona sintética B')`,
    [person, secondPerson],
  );
  const oldRows = [
    [fixtureId(101), person, 'hapkido', 'Verde', '2017-04-05'],
    // Duplicado histórico deliberado: esta migración no debe resolverlo.
    [fixtureId(102), person, 'hapkido', 'Negro', '2018-02-03'],
    [fixtureId(103), secondPerson, 'hapkido', 'Marrón/Negro', '2019-06-09'],
    [fixtureId(104), secondPerson, 'hapkido', 'verde', '2020-10-01'],
    [unknownId, secondPerson, 'hapkido', 'Grado por revisar', '2021-01-02'],
    [fixtureId(106), secondPerson, 'hapkido', null, null],
    [fixtureId(107), person, 'karate', 'Verde', '2022-03-04'],
    [fixtureId(108), person, 'Hapkido', 'Verde', '2023-08-09'],
  ];
  for (const row of oldRows) {
    await pg.query(
      `INSERT INTO ecosystem.user_disciplines
      (id, user_id, discipline, current_grade, since, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, '2024-01-01T10:00:00Z', '2024-02-01T11:00:00Z')`,
      row,
    );
  }
  const before = await snapshots();
  pass(
    `${previous.length} migraciones previas aplicadas; club, academia, liga y ocho filas de legado creados`,
  );

  console.log('\n2. Migración del catálogo y conservación');
  await prepare([...previous, entry]);
  assert.deepEqual(await snapshots(), before);
  pass(
    'se conservan IDs, textos, fechas de entrenamiento, timestamps y filas duplicadas',
  );
  const mapped = (
    await pg.query(`SELECT id, art_id, grade_id, current_grade_order
    FROM ecosystem.user_disciplines ORDER BY id`)
  ).rows;
  const expected = [
    [artId(1), gradeId(1, 5), 5],
    [artId(1), gradeId(1, 11), 11],
    [artId(1), gradeId(1, 10), 10],
    [artId(1), null, null],
    [artId(1), null, null],
    [artId(1), null, null],
    [null, null, null],
    [null, null, null],
  ];
  assert.deepEqual(
    mapped.map((r) => [r.art_id, r.grade_id, r.current_grade_order]),
    expected,
  );
  pass(
    'solo hapkido y los nombres exactos se enlazan; desconocidos y otras disciplinas permanecen revisables',
  );
  assert.deepEqual(
    (
      await pg.query(`SELECT org_id, art_id, selection_mode, grade_list_id
    FROM ecosystem.organization_arts ORDER BY org_id`)
    ).rows,
    [club, academy].map((org_id) => ({
      org_id,
      art_id: artId(1),
      selection_mode: 'list',
      grade_list_id: listId(1),
    })),
  );
  pass(
    'los clubes existentes (CLUB y ACADEMY) reciben hapkido con la lista local explícita; la liga, no',
  );

  console.log('\n3. Plantillas verificadas, sin equivalencias inventadas');
  const arts = (
    await pg.query(
      `SELECT slug, competition_enabled FROM ecosystem.martial_arts ORDER BY sort_order`,
    )
  ).rows;
  assert.deepEqual(
    arts.map((a) => [a.slug, a.competition_enabled]),
    [
      ['hapkido', true],
      ['taekwondo', false],
      ['kickboxing', false],
      ['karate', false],
      ['judo', false],
    ],
  );
  pass('cinco artes; solo hapkido habilita competición');
  const lists = (
    await pg.query(`SELECT gl.*, count(g.id)::integer AS grade_count
    FROM ecosystem.grade_lists gl JOIN ecosystem.grades g ON g.list_id = gl.id
    GROUP BY gl.id ORDER BY gl.id`)
  ).rows;
  assert.deepEqual(
    lists.map((l) => l.grade_count),
    [11, 22, 13, 16, 16],
  );
  assert.ok(
    lists.every(
      (l) =>
        l.owner_org_id === null &&
        l.is_published &&
        l.revision === 1 &&
        l.source_label &&
        l.source_url?.startsWith('https://') &&
        l.source_edition &&
        l.source_scope &&
        l.source_notes?.includes('2026'),
    ),
  );
  pass(
    'cinco plantillas publicadas, 78 grados y procedencia/alcance/consulta registrados',
  );
  const allGrades = (
    await pg.query(
      `SELECT * FROM ecosystem.grades ORDER BY list_id, sort_order`,
    )
  ).rows;
  const of = (a) => allGrades.filter((g) => g.list_id === listId(a));
  assert.deepEqual(
    of(1).map((g) => [g.name, g.competition_group]),
    [
      ['Blanco', 'BLANCO'],
      ['Amarillo', 'PRINCIPIANTE'],
      ['Naranja', 'PRINCIPIANTE'],
      ['Naranja/Verde', 'PRINCIPIANTE'],
      ['Verde', 'INTERMEDIO'],
      ['Verde/Azul', 'INTERMEDIO'],
      ['Azul', 'INTERMEDIO'],
      ['Rojo', 'AVANZADO'],
      ['Marrón', 'AVANZADO'],
      ['Marrón/Negro', 'AVANZADO'],
      ['Negro', 'NEGRO'],
    ],
  );
  assert.ok(of(1).every((g) => g.family === 'local' && g.number === null));
  assert.ok(
    allGrades
      .filter((g) => g.list_id !== listId(1))
      .every((g) => g.competition_group === null),
  );
  pass(
    'hapkido conserva los once nombres y grupos; ningún otro arte recibe grupos por inferencia',
  );
  assert.deepEqual(
    of(2)
      .filter((g) => g.family === 'kup')
      .map((g) => [g.number, g.color, g.secondary_color, g.pattern]),
    [
      [10, 'white', null, 'solid'],
      [9, 'white', 'yellow', 'stripe'],
      [8, 'yellow', null, 'solid'],
      [7, 'yellow', 'green', 'stripe'],
      [6, 'green', null, 'solid'],
      [5, 'green', 'blue', 'stripe'],
      [4, 'blue', null, 'solid'],
      [3, 'blue', 'red', 'stripe'],
      [2, 'red', null, 'solid'],
      [1, 'red', 'black', 'stripe'],
    ],
  );
  assert.deepEqual(
    of(2)
      .filter((g) => g.family === 'poom')
      .map((g) => g.number),
    [1, 2, 3],
  );
  assert.ok(
    of(2)
      .filter((g) => g.family === 'poom')
      .every(
        (g) =>
          g.color === 'red' &&
          g.secondary_color === 'black' &&
          g.pattern === 'bicolor',
      ),
  );
  assert.deepEqual(
    of(2)
      .filter((g) => g.family === 'dan')
      .map((g) => g.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  assert.ok(
    of(2)
      .filter((g) => g.family === 'dan')
      .every((g) => g.color === 'black'),
  );
  pass(
    'DTU conserva kup, franjas, tres poom bicolores y nueve dan; no mezcla 4.º poom',
  );
  assert.deepEqual(
    of(3)
      .filter((g) => g.family === 'local')
      .map((g) => [g.color, g.number]),
    [
      ['white', null],
      ['yellow', null],
      ['orange', null],
      ['green', null],
      ['blue', null],
      ['brown', null],
    ],
  );
  assert.deepEqual(
    of(3)
      .filter((g) => g.family === 'dan')
      .map((g) => g.number),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.ok(
    of(3)
      .filter((g) => g.family === 'dan')
      .every((g) => g.color === 'black'),
  );
  pass('WAKO no inventa kyu ni amplía el programa más allá de 7.º dan');
  assert.deepEqual(
    of(4)
      .filter((g) => g.family === 'kyu')
      .map((g) => [g.number, g.color]),
    [
      [6, 'white'],
      [5, 'yellow'],
      [4, 'orange'],
      [3, 'green'],
      [2, 'blue'],
      [1, 'brown'],
    ],
  );
  assert.deepEqual(
    of(4)
      .filter((g) => g.family === 'dan')
      .map((g) => g.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.ok(
    of(4)
      .filter((g) => g.family === 'dan')
      .every((g) => g.color === 'black'),
  );
  pass('IOGKF España conserva sus seis kyu y diez dan negros');
  assert.equal(of(5)[0].number, null);
  assert.equal(of(5)[0].color, 'white');
  assert.deepEqual(
    of(5)
      .filter((g) => g.family === 'kyu')
      .map((g) => [g.number, g.color]),
    [
      [5, 'yellow'],
      [4, 'orange'],
      [3, 'green'],
      [2, 'blue'],
      [1, 'brown'],
    ],
  );
  assert.deepEqual(
    of(5)
      .filter((g) => g.family === 'dan')
      .map((g) => [g.number, g.color, g.secondary_color, g.pattern]),
    [
      [1, 'black', null, 'solid'],
      [2, 'black', null, 'solid'],
      [3, 'black', null, 'solid'],
      [4, 'black', null, 'solid'],
      [5, 'black', null, 'solid'],
      [6, 'red', 'white', 'bands'],
      [7, 'red', 'white', 'bands'],
      [8, 'red', 'white', 'bands'],
      [9, 'red', null, 'solid'],
      [10, 'red', null, 'solid'],
    ],
  );
  pass('IJF deja el blanco sin kyu e identifica las bandas y el rojo Dan');

  console.log('\n4. Integridad y conservación de referencias');
  await rejects(
    'FK impide referenciar un arte inexistente',
    'UPDATE ecosystem.user_disciplines SET art_id = $1 WHERE id = $2',
    [fixtureId(999), unknownId],
    '23503',
  );
  await rejects(
    'FK impide referenciar un grado inexistente',
    'UPDATE ecosystem.user_disciplines SET grade_id = $1 WHERE id = $2',
    [fixtureId(999), unknownId],
    '23503',
  );
  await rejects(
    'un club no puede seleccionar la lista de otro arte',
    'UPDATE ecosystem.organization_arts SET grade_list_id = $1 WHERE org_id = $2',
    [listId(2), club],
    '23503',
  );
  await rejects(
    'un club no puede tener dos configuraciones del mismo arte',
    'INSERT INTO ecosystem.organization_arts (org_id, art_id) VALUES ($1, $2)',
    [club, artId(1)],
    '23505',
  );
  await rejects(
    'modo list exige una lista explícita',
    'UPDATE ecosystem.organization_arts SET grade_list_id = NULL WHERE org_id = $1',
    [club],
    '23514',
  );
  await rejects(
    'modo inherit exige quitar la selección explícita',
    "UPDATE ecosystem.organization_arts SET selection_mode = 'inherit' WHERE org_id = $1",
    [club],
    '23514',
  );
  await rejects(
    'rechaza un patrón de cinturón desconocido',
    "UPDATE ecosystem.grades SET pattern = 'inventado' WHERE id = $1",
    [gradeId(1, 5)],
    '23514',
  );
  await rejects(
    'un grado concedido no se puede borrar',
    'DELETE FROM ecosystem.grades WHERE id = $1',
    [gradeId(1, 5)],
    '23503',
  );
  await pg.query('DELETE FROM ecosystem.organizations WHERE id = $1', [
    academy,
  ]);
  assert.deepEqual(
    (await pg.query('SELECT org_id FROM ecosystem.organization_arts')).rows,
    [{ org_id: club }],
  );
  pass('eliminar un club se lleva su configuración de artes y nada más');
  await pg.query(
    'UPDATE ecosystem.grades SET is_active = false, name = $1, sort_order = 50 WHERE id = $2',
    ['Verde retirado', gradeId(1, 5)],
  );
  assert.deepEqual(await snapshots(), before);
  const awarded = (
    await pg.query(
      'SELECT grade_id, current_grade_order FROM ecosystem.user_disciplines WHERE id = $1',
      [fixtureId(101)],
    )
  ).rows[0];
  assert.deepEqual(awarded, {
    grade_id: gradeId(1, 5),
    current_grade_order: 5,
  });
  pass(
    'retirar, renombrar o reordenar el grado conserva la FK y ambos snapshots del alumno',
  );
  await migrate(db, { migrationsFolder: temp, migrationsSchema: 'ecosystem' });
  assert.equal(
    (await pg.query('SELECT count(*)::integer AS n FROM ecosystem.grades'))
      .rows[0].n,
    78,
  );
  assert.deepEqual(await snapshots(), before);
  assert.equal(
    (
      await pg.query('SELECT is_active FROM ecosystem.grades WHERE id = $1', [
        gradeId(1, 5),
      ])
    ).rows[0].is_active,
    false,
  );
  pass(
    'repetir el migrador respeta el diario: no duplica semillas ni sobrescribe cambios',
  );
  console.log(
    `\n${checks} comprobaciones correctas. Base en memoria cerrada; ningún dato real tocado.\n`,
  );
} finally {
  await pg.close();
  await rm(temp, { recursive: true, force: true });
}
