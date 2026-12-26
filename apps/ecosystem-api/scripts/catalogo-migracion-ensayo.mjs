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
// Los tonos con los que Membresías ya pinta cada cinturón.
const tono = {
  blanco: '#f3f1e8',
  amarillo: '#f5d020',
  naranja: '#f28c28',
  verde: '#3ecf8e',
  azul: '#2266ff',
  rojo: '#e8002a',
  marron: '#7b4b2a',
  negro: '#1a1a1a',
};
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

const students = async () =>
  (await pg.query('SELECT * FROM ecosystem.user_disciplines ORDER BY id')).rows;

/** Columnas, restricciones e índices de cada tabla, para ver qué se movió. */
async function structure() {
  const { rows } = await pg.query(`
    SELECT table_name AS tabla, concat_ws(' ', column_name, data_type,
             character_maximum_length, is_nullable, column_default) AS detalle
      FROM information_schema.columns WHERE table_schema = 'ecosystem'
    UNION ALL
    SELECT c.relname, conname || ' ' || pg_get_constraintdef(k.oid)
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
     WHERE k.connamespace = 'ecosystem'::regnamespace
    UNION ALL
    SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'ecosystem'
    ORDER BY 1, 2`);
  return rows;
}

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
    [fixtureId(105), secondPerson, 'hapkido', 'Grado por revisar', '2021-01-02'],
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
  const before = await students();
  const oldStructure = await structure();
  const oldTables = new Set(oldStructure.map((row) => row.tabla));
  pass(
    `${previous.length} migraciones previas aplicadas; club, academia, liga y ocho filas de legado creados`,
  );

  console.log('\n2. Migración del catálogo y conservación');
  await prepare([...previous, entry]);
  assert.deepEqual(
    (await structure()).filter((row) => oldTables.has(row.tabla)),
    oldStructure,
  );
  pass(
    `ninguna de las ${oldTables.size} tablas que ya existían cambia de columnas, restricciones ni índices`,
  );
  assert.deepEqual(await students(), before);
  pass('los cinturones de los alumnos quedan como estaban, repetidos incluidos');
  assert.deepEqual(
    (
      await pg.query(`SELECT org_id, art_id, selection_mode, grade_list_id
    FROM ecosystem.organization_arts ORDER BY org_id`)
    ).rows,
    [club, academy].map((org_id) => ({
      org_id,
      art_id: artId(1),
      selection_mode: 'inherit',
      grade_list_id: null,
    })),
  );
  pass(
    'los clubes que ya existían (CLUB y ACADEMY) quedan en hapkido y heredan; la liga, sin elegir',
  );

  console.log('\n3. Plantillas verificadas, sin equivalencias inventadas');
  const arts = (
    await pg.query(
      `SELECT slug, competition_enabled, default_list_id FROM ecosystem.martial_arts ORDER BY sort_order`,
    )
  ).rows;
  assert.deepEqual(
    arts.map((a) => [a.slug, a.competition_enabled, a.default_list_id]),
    [
      ['hapkido', true, listId(1)],
      ['taekwondo', false, listId(2)],
      ['kickboxing', false, listId(3)],
      ['karate', false, listId(4)],
      ['judo', false, listId(5)],
    ],
  );
  pass(
    'cinco artes, cada una con su plantilla en uso; solo hapkido habilita competición',
  );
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
  for (const a of [1, 2, 3, 4, 5]) {
    assert.deepEqual(
      of(a).map((g) => g.sort_order),
      of(a).map((_, puesto) => puesto + 1),
    );
  }
  pass('los puestos de cada lista van seguidos desde el 1');
  const { blanco, amarillo, naranja, verde, azul, rojo, marron, negro } = tono;
  assert.deepEqual(
    of(1).map((g) => [g.name, g.competition_group, g.color, g.secondary_color]),
    [
      ['Blanco', 'BLANCO', blanco, null],
      ['Amarillo', 'PRINCIPIANTE', amarillo, null],
      ['Naranja', 'PRINCIPIANTE', naranja, null],
      ['Naranja/Verde', 'PRINCIPIANTE', naranja, verde],
      ['Verde', 'INTERMEDIO', verde, null],
      ['Verde/Azul', 'INTERMEDIO', verde, azul],
      ['Azul', 'INTERMEDIO', azul, null],
      ['Rojo', 'AVANZADO', rojo, null],
      ['Marrón', 'AVANZADO', marron, null],
      ['Marrón/Negro', 'AVANZADO', marron, negro],
      ['Negro', 'NEGRO', negro, null],
    ],
  );
  assert.ok(of(1).every((g) => g.family === 'local' && g.number === null));
  assert.ok(
    allGrades
      .filter((g) => g.list_id !== listId(1))
      .every((g) => g.competition_group === null),
  );
  pass(
    'hapkido conserva los once nombres, grupos y tonos; ningún otro arte recibe grupos por inferencia',
  );
  assert.deepEqual(
    of(2)
      .filter((g) => g.family === 'kup')
      .map((g) => [g.number, g.color, g.secondary_color, g.pattern]),
    [
      [10, blanco, null, 'solid'],
      [9, blanco, amarillo, 'stripe'],
      [8, amarillo, null, 'solid'],
      [7, amarillo, verde, 'stripe'],
      [6, verde, null, 'solid'],
      [5, verde, azul, 'stripe'],
      [4, azul, null, 'solid'],
      [3, azul, rojo, 'stripe'],
      [2, rojo, null, 'solid'],
      [1, rojo, negro, 'stripe'],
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
          g.color === rojo &&
          g.secondary_color === negro &&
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
      .every((g) => g.color === negro),
  );
  pass(
    'DTU conserva kup, franjas, tres poom bicolores y nueve dan; no mezcla 4.º poom',
  );
  assert.deepEqual(
    of(3)
      .filter((g) => g.family === 'local')
      .map((g) => [g.color, g.number]),
    [
      [blanco, null],
      [amarillo, null],
      [naranja, null],
      [verde, null],
      [azul, null],
      [marron, null],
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
      .every((g) => g.color === negro),
  );
  pass('WAKO no inventa kyu ni amplía el programa más allá de 7.º dan');
  assert.deepEqual(
    of(4)
      .filter((g) => g.family === 'kyu')
      .map((g) => [g.number, g.color]),
    [
      [6, blanco],
      [5, amarillo],
      [4, naranja],
      [3, verde],
      [2, azul],
      [1, marron],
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
      .every((g) => g.color === negro),
  );
  pass('IOGKF España conserva sus seis kyu y diez dan negros');
  assert.equal(of(5)[0].number, null);
  assert.equal(of(5)[0].color, blanco);
  assert.deepEqual(
    of(5)
      .filter((g) => g.family === 'kyu')
      .map((g) => [g.number, g.color]),
    [
      [5, amarillo],
      [4, naranja],
      [3, verde],
      [2, azul],
      [1, marron],
    ],
  );
  assert.deepEqual(
    of(5)
      .filter((g) => g.family === 'dan')
      .map((g) => [g.number, g.color, g.secondary_color, g.pattern]),
    [
      [1, negro, null, 'solid'],
      [2, negro, null, 'solid'],
      [3, negro, null, 'solid'],
      [4, negro, null, 'solid'],
      [5, negro, null, 'solid'],
      [6, rojo, blanco, 'bands'],
      [7, rojo, blanco, 'bands'],
      [8, rojo, blanco, 'bands'],
      [9, rojo, null, 'solid'],
      [10, rojo, null, 'solid'],
    ],
  );
  pass('IJF deja el blanco sin kyu e identifica las bandas y el rojo Dan');

  console.log('\n4. Lo que la base no deja hacer');
  await rejects(
    'un arte no puede tener en uso la plantilla de otro',
    'UPDATE ecosystem.martial_arts SET default_list_id = $1 WHERE id = $2',
    [listId(2), artId(1)],
    '23503',
  );
  await rejects(
    'un club no puede seleccionar la lista de otro arte',
    "UPDATE ecosystem.organization_arts SET selection_mode = 'list', grade_list_id = $1 WHERE org_id = $2",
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
    "UPDATE ecosystem.organization_arts SET selection_mode = 'list' WHERE org_id = $1",
    [club],
    '23514',
  );
  await rejects(
    'heredar y a la vez tener una lista elegida no se puede',
    'UPDATE ecosystem.organization_arts SET grade_list_id = $1 WHERE org_id = $2',
    [listId(1), club],
    '23514',
  );
  await rejects(
    'rechaza un patrón de cinturón desconocido',
    "UPDATE ecosystem.grades SET pattern = 'inventado' WHERE id = $1",
    [gradeId(1, 5)],
    '23514',
  );
  await rejects(
    'un color va siempre como #rrggbb',
    "UPDATE ecosystem.grades SET color = 'green' WHERE id = $1",
    [gradeId(1, 5)],
    '23514',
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
    'UPDATE ecosystem.grades SET is_active = false WHERE id = $1',
    [gradeId(1, 5)],
  );
  await migrate(db, { migrationsFolder: temp, migrationsSchema: 'ecosystem' });
  assert.deepEqual(
    (
      await pg.query(
        `SELECT count(*)::integer AS total, count(*) FILTER (WHERE NOT is_active)::integer AS retirados FROM ecosystem.grades`,
      )
    ).rows[0],
    { total: 78, retirados: 1 },
  );
  pass(
    'repetir el migrador respeta el diario: no duplica semillas ni deshace cambios',
  );
  console.log(
    `\n${checks} comprobaciones correctas. Base en memoria cerrada; ningún dato real tocado.\n`,
  );
} finally {
  await pg.close();
  await rm(temp, { recursive: true, force: true });
}
