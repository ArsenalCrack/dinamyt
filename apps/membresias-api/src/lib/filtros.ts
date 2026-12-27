import { and, asc, desc, eq, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { userBelts, users, type Arte } from '@dinamyt/membresias-db';
import type { EstadoMembresia } from './billing';

/**
 * La gente de este club. Quien fue eliminado (`eliminado_el`) ya no lo es: su
 * fila vaciada solo existe para que sus pagos y su asistencia sigan sumando
 * (ver `lib/eliminar-del-club.ts`).
 *
 * Toda consulta que enseñe o cuente personas sin filtrar `is_active = true`
 * parte de aquí. Las que sí filtran ya lo dejan fuera solas: un eliminado
 * nunca está activo.
 */
export function deEsteClub(orgId: string): SQL {
  return and(eq(users.orgId, orgId), isNull(users.eliminadoEl))!;
}

/**
 * Los filtros y el ORDEN de los listados de gente.
 *
 * **Por qué está aquí y no en la pantalla.** Los dos listados que usa el
 * maestro —el roster del panel y la lista de alumnos— van por páginas, y la
 * regla de `lib/paginacion.ts` no admite excepciones: *si se pagina, se filtra
 * en el servidor*. Ordenar o filtrar en el navegador sobre una página de 25
 * acomoda veinticinco personas de doscientas, así que quien pidiera «los
 * vencidos» se llevaría los vencidos que hubiera dentro de la primera página —
 * que es peor que no ofrecer el filtro, porque el número que sale al lado
 * parece una cuenta y no lo es.
 *
 * Aquí vive lo COMÚN a los dos listados: leer una opción de la query sin
 * fiarse de ella, ordenar por grado, y las dos listas de ids que hacen falta
 * cuando el filtro se decide fuera de SQL. Lo que solo sabe cada ruta —el
 * vencimiento, que vive en la membresía— se queda en su ruta.
 */

/**
 * Una opción de la query, o la de por defecto.
 *
 * Todo lo que llega de fuera pasa por aquí: un `?orden=;drop` no es un error
 * que haya que explicarle a nadie, es un listado ordenado por nombre.
 */
export function opcion<T extends string>(
  valor: unknown,
  permitidas: readonly T[],
  porDefecto: T,
): T {
  return typeof valor === 'string' && (permitidas as readonly string[]).includes(valor)
    ? (valor as T)
    : porDefecto;
}

/** Lo mismo para un filtro que puede no estar puesto: `null` es «no filtres». */
export function opcionOpcional<T extends string>(
  valor: unknown,
  permitidas: readonly T[],
): T | null {
  return typeof valor === 'string' && (permitidas as readonly string[]).includes(valor)
    ? (valor as T)
    : null;
}

/** Cómo se puede ordenar una lista de gente. `nombre` es lo de siempre. */
export const ORDENES = [
  'nombre',
  'nombre_desc',
  'cinturon',
  'cinturon_desc',
  'reciente',
  'antiguo',
] as const;
export type Orden = (typeof ORDENES)[number];

/**
 * El roster admite uno más: por fecha de vencimiento, que es «quién debe
 * primero». No está en la lista de arriba porque esa fecha no vive en `users`
 * sino en la membresía, y la arma su propia ruta.
 */
export const ORDENES_ROSTER = [...ORDENES, 'vence'] as const;
export type OrdenRoster = (typeof ORDENES_ROSTER)[number];

/** Quién sale en la lista de alumnos según su acceso a la app. */
export const ACCESOS = ['activos', 'inactivos', 'todos'] as const;
export type Acceso = (typeof ACCESOS)[number];

/** Estados de cobro por los que se puede filtrar el roster. */
export const ESTADOS_COBRO: readonly EstadoMembresia[] = [
  'al_dia',
  'por_vencer',
  'vencido',
  'sin_plan',
];

/**
 * `in (…)` que aguanta la lista vacía: si no hay nadie dentro, no pasa nadie.
 *
 * Sin esto, un filtro que no encuentra a nadie —«vencidos» en un club que va al
 * día— llega a la base con un `in ()` que no es SQL válido, y el maestro ve un
 * error del servidor donde tenía que ver una lista vacía.
 */
export function enLista(columna: PgColumn, ids: string[]): SQL {
  return ids.length ? inArray(columna, ids) : sql`false`;
}

/** Y su contrario: si no hay a quién dejar fuera, pasan todos. */
export function fueraDeLista(columna: PgColumn, ids: string[]): SQL {
  return ids.length ? notInArray(columna, ids) : sql`true`;
}

/**
 * Los filtros por arte (`?art=`, su slug) y por cinturón (`?grade=`, el id del
 * grado), y por qué arte se ordena cuando se pide el orden por cinturón: el que
 * se esté filtrando o, sin filtro, el primero del club que use cinturones.
 *
 * Lo que no sea de este club no filtra nada: una lista vacía se leería como
 * «este club no tiene alumnos».
 */
export function porCinturon(
  artes: Arte[],
  { art, grade }: { art?: string; grade?: string },
): { filtro?: SQL; arte: string | null } {
  const conLista = artes.filter((a) => a.grades);
  const delGrado = conLista.find((a) => a.grades!.some((g) => g.id === grade));
  const arte = delGrado ?? artes.find((a) => a.slug === art);
  if (!arte) return { arte: conLista[0]?.slug ?? null };
  return {
    filtro: sql`exists (select 1 from ${userBelts}
      where ${userBelts.userId} = ${users.id} and ${userBelts.art} = ${arte.slug}
        ${delGrado ? sql`and ${userBelts.gradeId} = ${grade}` : sql``})`,
    arte: arte.slug,
  };
}

/**
 * El puesto de su cinturón en un arte. Sin cinturón vale −1: va antes que el
 * primero subiendo y al final bajando.
 */
const puestoEn = (arte: string): SQL =>
  sql`coalesce((select ${userBelts.sortOrder} from ${userBelts}
    where ${userBelts.userId} = ${users.id} and ${userBelts.art} = ${arte}), -1)`;

/**
 * El `ORDER BY` de un listado de gente. `arte` es el de `porCinturon`; sin
 * ninguno que use cinturones, ese orden se queda en el del nombre.
 *
 * Siempre acaba en el nombre: dentro del mismo cinturón —o del mismo día de
 * alta— dos personas tienen que salir siempre en el mismo sitio, o al pasar de
 * página la base las baraja y alguna aparece dos veces mientras otra no
 * aparece nunca.
 */
export function ordenDeGente(orden: Orden, arte: string | null): SQL[] {
  switch (orden) {
    case 'nombre_desc':
      return [desc(users.fullName)];
    case 'cinturon':
      return [...(arte ? [asc(puestoEn(arte))] : []), asc(users.fullName)];
    case 'cinturon_desc':
      return [...(arte ? [desc(puestoEn(arte))] : []), asc(users.fullName)];
    case 'reciente':
      return [desc(users.createdAt), asc(users.fullName)];
    case 'antiguo':
      return [asc(users.createdAt), asc(users.fullName)];
    default:
      return [asc(users.fullName)];
  }
}
