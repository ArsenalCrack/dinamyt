import type { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { join } from 'node:path';
import * as schema from '../src/db/schema';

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
    migrationsFolder: join(__dirname, '../drizzle/migrations'),
    migrationsSchema: 'ecosystem',
  });
  return { pg, database };
}

export type BaseDePrueba = Awaited<ReturnType<typeof baseDePrueba>>;
