import type { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as schema from '../src/db/schema';

const MIGRACIONES = join(__dirname, '../drizzle/migrations');

/** El SQL de una migración, para volver a correrla sobre datos de antes. */
export const migracion = (nombre: string) =>
  readFileSync(join(MIGRACIONES, `${nombre}.sql`), 'utf8');

/**
 * PostgreSQL de verdad para una prueba: en memoria y con las migraciones del
 * repositorio. Nunca abre `DATABASE_URL` ni `.localdb`.
 *
 * PGlite arranca con `import()` dinámico, y el contexto aislado en que Jest
 * corre cada prueba no lo admite. Con `--experimental-vm-modules` sí, pero
 * entonces no carga `jose`. El `require` de Node queda fuera de ese contexto.
 */
export async function baseDePrueba() {
  const cargar = process
    .getBuiltinModule('node:module')
    .createRequire(__filename);
  const { PGlite: EnMemoria } = cargar(
    '@electric-sql/pglite',
  ) as typeof import('@electric-sql/pglite');

  const pg: PGlite = new EnMemoria();
  const database = drizzle(pg, { schema });
  await migrate(database, {
    migrationsFolder: MIGRACIONES,
    migrationsSchema: 'ecosystem',
  });
  return { pg, database };
}

export type BaseDePrueba = Awaited<ReturnType<typeof baseDePrueba>>;

/**
 * Lo que siembra la 0025 —artes, plantillas y grados— y lo que hace con los
 * clubes que ya haya, para devolverlo después de un `TRUNCATE`.
 */
export const SEMILLAS_DEL_CATALOGO = migracion('0025_catalogo_multiarte')
  .replace(/^--(?!> ).*$/gm, '')
  .split('--> statement-breakpoint')
  .filter((sql) => /^\s*(INSERT|UPDATE)/.test(sql))
  .join('\n');

/** Vacía personas, organizaciones y catálogo. El catálogo se vuelve a sembrar. */
export const VACIAR =
  'TRUNCATE ecosystem.users, ecosystem.organizations, ecosystem.martial_arts CASCADE;';
