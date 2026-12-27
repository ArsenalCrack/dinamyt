import { readFileSync } from 'fs';
import { join } from 'path';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect } from 'vitest';

/**
 * La 0023 sobre una base con datos de antes, y con un dueño que NO es
 * superusuario: es como corre en producción, donde RLS también se le aplica a
 * la migración. Con el usuario por defecto de PGlite se saltaría las reglas y
 * esto pasaría aunque no hubiera tocado ni una fila.
 */
const CARPETA = join(__dirname, '..', 'drizzle', 'migrations');
const { entries } = JSON.parse(
  readFileSync(join(CARPETA, 'meta', '_journal.json'), 'utf8'),
) as { entries: { tag: string }[] };
const LA_NUEVA = '0023_cinturon_por_arte';

async function aplicar(pg: PGlite, tag: string) {
  const sql = readFileSync(join(CARPETA, `${tag}.sql`), 'utf8');
  await pg.transaction(async (tx) => {
    for (const s of sql.split('--> statement-breakpoint')) await tx.exec(s);
  });
}

async function baseDeAntes() {
  const pg = new PGlite();
  for (const { tag } of entries) {
    if (tag === LA_NUEVA) break;
    await aplicar(pg, tag);
  }
  await pg.exec(`
    CREATE ROLE dueno NOLOGIN;
    ALTER SCHEMA membresias OWNER TO dueno;
    DO $$ DECLARE t text; BEGIN
      FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'membresias' LOOP
        EXECUTE format('ALTER TABLE membresias.%I OWNER TO dueno', t);
      END LOOP;
    END $$;
    INSERT INTO membresias.orgs (id, name, slug) VALUES
      ('00000000-0000-4000-8000-0000000000a1', 'Club A', 'club-a'),
      ('00000000-0000-4000-8000-0000000000b1', 'Club B', 'club-b');
    INSERT INTO membresias.users (email, full_name, org_id, belt) VALUES
      ('azul@a.com', 'AZUL', '00000000-0000-4000-8000-0000000000a1', 'Azul'),
      ('bicolor@b.com', 'BICOLOR', '00000000-0000-4000-8000-0000000000b1', 'Marrón/Negro'),
      ('raro@b.com', 'RARO', '00000000-0000-4000-8000-0000000000b1', 'Azul punta roja'),
      ('nuevo@a.com', 'NUEVO', '00000000-0000-4000-8000-0000000000a1', NULL);
    SET ROLE dueno;
  `);
  await aplicar(pg, LA_NUEVA);
  await pg.exec('RESET ROLE');
  return pg;
}

describe('0023 · sobre los clubes que ya existían', () => {
  it('enseñan hapkido con sus once grados, y cada cinturón queda enlazado', async () => {
    const pg = await baseDeAntes();

    const { rows: clubes } = await pg.query<{
      name: string;
      arts: { slug: string; grades: { name: string; sortOrder: number }[] }[];
    }>('SELECT name, arts FROM membresias.orgs ORDER BY name');
    expect(clubes.map((c) => c.arts.map((a) => a.slug))).toEqual([
      ['hapkido'],
      ['hapkido'],
    ]);
    expect(clubes[0].arts[0].grades.map((g) => g.name)).toEqual([
      'Blanco',
      'Amarillo',
      'Naranja',
      'Naranja/Verde',
      'Verde',
      'Verde/Azul',
      'Azul',
      'Rojo',
      'Marrón',
      'Marrón/Negro',
      'Negro',
    ]);

    const { rows: cinturones } = await pg.query(`
      SELECT u.email, b.art, b.name, b.sort_order, b.color, b.secondary_color, b.pattern,
             b.grade_id IS NOT NULL AS enlazado
        FROM membresias.user_belts b JOIN membresias.users u ON u.id = b.user_id
       ORDER BY u.email`);
    expect(cinturones).toEqual([
      {
        email: 'azul@a.com',
        art: 'hapkido',
        name: 'Azul',
        sort_order: 7,
        color: '#2266ff',
        secondary_color: null,
        pattern: 'solid',
        enlazado: true,
      },
      {
        email: 'bicolor@b.com',
        art: 'hapkido',
        name: 'Marrón/Negro',
        sort_order: 10,
        color: '#7b4b2a',
        secondary_color: '#1a1a1a',
        pattern: 'bicolor',
        enlazado: true,
      },
      // No está en la lista: conserva lo que decía, sin inventarle un grado.
      {
        email: 'raro@b.com',
        art: 'hapkido',
        name: 'Azul punta roja',
        sort_order: null,
        color: null,
        secondary_color: null,
        pattern: null,
        enlazado: false,
      },
    ]);
  });

  it('un club que nace después no enseña nada hasta que lo diga', async () => {
    const pg = await baseDeAntes();
    const { rows } = await pg.query<{ arts: unknown[] }>(
      "INSERT INTO membresias.orgs (name, slug) VALUES ('Nuevo', 'nuevo') RETURNING arts",
    );
    expect(rows[0].arts).toEqual([]);
  });
});
