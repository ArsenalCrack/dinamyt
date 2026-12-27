import { isDeepStrictEqual } from 'util';
import { and, eq, inArray } from 'drizzle-orm';
import { userBelts, users, type Arte, type Db, type Grado } from '@dinamyt/membresias-db';
import { COLOR, PATRONES, SLUG, esUuid, type Campo } from './validacion';

/**
 * El cinturón de una persona en cada arte que entrena.
 *
 * El nombre es el que tenía el cinturón cuando se lo ganó. El puesto y los
 * colores son los de la lista de hoy (`alDia`): corregir un color en la lista se
 * ve en quien ya lo lleva.
 */
export interface Cinturon {
  /** El `slug` del arte. */
  art: string;
  gradeId: string | null;
  /** Sin él, entrena ese arte y todavía no tiene cinturón. */
  name: string | null;
  sortOrder: number | null;
  color: string | null;
  secondaryColor: string | null;
  pattern: string | null;
}

/** Lo que cambia en una ficha: el cinturón de un arte, o que ya no lo entrena. */
export type CambioDeCinturon = Cinturon | { art: string; remove: true };

const sinCinturon = (art: string): Cinturon => ({
  art,
  gradeId: null,
  name: null,
  sortOrder: null,
  color: null,
  secondaryColor: null,
  pattern: null,
});

const conGrado = (art: string, g: Grado): Cinturon => ({
  art,
  gradeId: g.id,
  name: g.name,
  sortOrder: g.sortOrder,
  color: g.color,
  secondaryColor: g.secondaryColor,
  pattern: g.pattern,
});

/**
 * Los cinturones de estas personas, solo en las artes que enseña el club y en
 * su orden. Los de un arte que el club dejó de enseñar siguen guardados, y
 * vuelven si la agrega otra vez.
 */
export async function cinturonesDe(
  db: Db,
  artes: Arte[],
  personas: string[],
): Promise<Map<string, Cinturon[]>> {
  const salida = new Map(personas.map((id) => [id, [] as Cinturon[]]));
  if (!artes.length || !personas.length) return salida;

  const filas = await db
    .select()
    .from(userBelts)
    .where(inArray(userBelts.userId, personas));
  for (const { slug, grades } of artes) {
    for (const { userId, updatedAt: _, ...cinturon } of filas) {
      if (cinturon.art !== slug) continue;
      // Donde no se usan cinturones solo cuenta que lo entrena.
      salida.get(userId)!.push(grades ? cinturon : sinCinturon(slug));
    }
  }
  return salida;
}

/**
 * El mismo cinturón, con el puesto y los colores que tiene hoy en la lista del
 * club. Se busca por su id y, si no está, por su nombre: los grados de una copia
 * estrenan id. El nombre no cambia.
 */
export function alDia(artes: Arte[], cinturon: Cinturon): Cinturon {
  const { art, gradeId, name } = cinturon;
  const grados = name ? artes.find((a) => a.slug === art)?.grades : null;
  const grado =
    grados?.find((g) => g.id === gradeId) ?? grados?.find((g) => g.name === name);
  return grado ? { ...conGrado(art, grado), name } : cinturon;
}

/** La lista del club cambió: los cinturones ya puestos la siguen. */
export async function repasarCinturones(
  db: Db,
  orgId: string,
  artes: Arte[],
): Promise<void> {
  const filas = await db
    .select({ fila: userBelts })
    .from(userBelts)
    .innerJoin(users, eq(users.id, userBelts.userId))
    .where(eq(users.orgId, orgId));
  for (const { fila } of filas) {
    const { userId, updatedAt: _, ...antes } = fila;
    const ahora = alDia(artes, antes);
    if (!isDeepStrictEqual(ahora, antes)) await guardarCinturones(db, userId, [ahora]);
  }
}

export async function guardarCinturones(
  db: Db,
  userId: string,
  cambios: CambioDeCinturon[],
): Promise<void> {
  for (const { art, ...cambio } of cambios) {
    if ('remove' in cambio) {
      await db
        .delete(userBelts)
        .where(and(eq(userBelts.userId, userId), eq(userBelts.art, art)));
      continue;
    }
    const valores = { ...cambio, updatedAt: new Date() };
    await db
      .insert(userBelts)
      .values({ userId, art, ...valores })
      .onConflictDoUpdate({ target: [userBelts.userId, userBelts.art], set: valores });
  }
}

/** Pone estos y quita los demás: el portal los manda siempre todos. */
export async function reemplazarCinturones(
  db: Db,
  userId: string,
  cinturones: Cinturon[],
): Promise<void> {
  await db.delete(userBelts).where(eq(userBelts.userId, userId));
  await guardarCinturones(db, userId, cinturones);
}

/**
 * Lo que pide el maestro, comprobado contra la lista de su club. Por cada arte,
 * `gradeId` (o `null`, si aún no tiene) o `remove` si ya no lo entrena.
 */
export function cambiosDeCinturon(
  artes: Arte[],
  pedidos: unknown,
): Campo<CambioDeCinturon[]> {
  if (pedidos === undefined) return { ok: true, valor: [] };
  if (!Array.isArray(pedidos)) return { ok: false, error: 'Los cinturones no llegaron bien.' };

  const valor: CambioDeCinturon[] = [];
  for (const pedido of pedidos as ({ art?: string; gradeId?: string | null; remove?: boolean } | null)[]) {
    const arte = artes.find((a) => a.slug === pedido?.art);
    if (!arte) return { ok: false, error: 'El club no enseña ese arte marcial.' };
    if (pedido!.remove) {
      valor.push({ art: arte.slug, remove: true });
      continue;
    }
    if (!pedido!.gradeId) {
      valor.push(sinCinturon(arte.slug));
      continue;
    }
    const grado = arte.grades?.find((g) => g.id === pedido!.gradeId);
    if (!grado) {
      return {
        ok: false,
        error:
          'Ese cinturón ya no está en la lista del club. Recarga la página y elígelo de nuevo.',
      };
    }
    valor.push(conGrado(arte.slug, grado));
  }
  return { ok: true, valor };
}

/** Los cinturones de una persona tal como los manda el portal. */
export function cinturonesDelPortal(valor: unknown): Campo<Cinturon[]> {
  const bien =
    Array.isArray(valor) &&
    valor.every(
      (c: Partial<Cinturon> | null) =>
        c !== null &&
        typeof c === 'object' &&
        SLUG.test(c.art ?? '') &&
        (c.gradeId == null || esUuid(c.gradeId)) &&
        (c.name == null || (typeof c.name === 'string' && c.name.length <= 50)) &&
        (c.sortOrder == null || Number.isInteger(c.sortOrder)) &&
        (c.color == null || COLOR.test(c.color)) &&
        (c.secondaryColor == null || COLOR.test(c.secondaryColor)) &&
        (c.pattern == null || PATRONES.includes(c.pattern)),
    );
  if (!bien) return { ok: false, error: 'Los cinturones no llegaron bien.' };
  return {
    ok: true,
    valor: (valor as Cinturon[]).map((c) => ({
      art: c.art,
      gradeId: c.gradeId ?? null,
      name: c.name || null,
      sortOrder: c.sortOrder ?? null,
      color: c.color ?? null,
      secondaryColor: c.secondaryColor ?? null,
      pattern: c.pattern ?? null,
    })),
  };
}

/**
 * El cinturón como lo mandaba el portal antes de que hubiera varias artes: solo
 * el nombre, y siempre de hapkido. Se borra cuando el ecosistema nuevo lleve
 * tiempo en producción.
 */
export const cinturonDeAntes = (artes: Arte[], nombre: string | null): CambioDeCinturon =>
  nombre
    ? alDia(artes, { ...sinCinturon('hapkido'), name: nombre })
    : { art: 'hapkido', remove: true };
