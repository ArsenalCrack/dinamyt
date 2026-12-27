import { isDeepStrictEqual } from 'util';
import { eq } from 'drizzle-orm';
import { orgs, type Arte, type Db, type Grado } from '@dinamyt/membresias-db';
import { repasarCinturones } from './cinturones';
import { COLOR, PATRONES, SLUG, esUuid, type Campo } from './validacion';

/**
 * Qué artes enseña un club, en orden, y con qué cinturones.
 *
 * Con portal lo dicen sus avisos (`/sync/club` y `/sync/plan`). Sin portal lo
 * elige el maestro entre las plantillas (`PUT /mi-club/artes`). En los dos casos
 * se reemplazan enteras.
 */
export async function artesDe(db: Db, orgId: string): Promise<Arte[]> {
  const [club] = await db
    .select({ arts: orgs.arts })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);
  return club?.arts ?? [];
}

/** Guarda las artes del club. Devuelve si cambió algo. */
export async function fijarArtes(db: Db, orgId: string, artes: Arte[]): Promise<boolean> {
  if (isDeepStrictEqual(await artesDe(db, orgId), artes)) return false;
  await db
    .update(orgs)
    .set({ arts: artes, updatedAt: new Date() })
    .where(eq(orgs.id, orgId));
  await repasarCinturones(db, orgId, artes);
  return true;
}

function esGrado(g: Partial<Grado> | null): boolean {
  return (
    g !== null &&
    typeof g === 'object' &&
    esUuid(g.id) &&
    typeof g.name === 'string' &&
    g.name.length > 0 &&
    g.name.length <= 50 &&
    Number.isInteger(g.sortOrder) &&
    COLOR.test(g.color ?? '') &&
    (g.secondaryColor == null || COLOR.test(g.secondaryColor)) &&
    PATRONES.includes(g.pattern ?? '')
  );
}

/**
 * Las artes tal como las manda el portal. O están todas bien o no se toca nada:
 * media lista dejaría a gente sin su cinturón.
 */
export function artesDelPortal(valor: unknown): Campo<Arte[]> {
  const bien =
    Array.isArray(valor) &&
    valor.every(
      (a: Partial<Arte> | null) =>
        a !== null &&
        typeof a === 'object' &&
        SLUG.test(a.slug ?? '') &&
        typeof a.name === 'string' &&
        a.name.length > 0 &&
        a.name.length <= 100 &&
        (a.grades === null || (Array.isArray(a.grades) && a.grades.every(esGrado))),
    );
  if (!bien) return { ok: false, error: 'Las artes del club no llegaron bien.' };
  return {
    ok: true,
    valor: (valor as Arte[]).map(({ slug, name, grades }) => ({
      slug,
      name,
      grades:
        grades?.map((g) => ({
          id: g.id,
          name: g.name,
          sortOrder: g.sortOrder,
          color: g.color,
          secondaryColor: g.secondaryColor ?? null,
          pattern: g.pattern,
        })) ?? null,
    })),
  };
}
