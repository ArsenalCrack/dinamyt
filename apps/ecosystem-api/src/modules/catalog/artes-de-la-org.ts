import { BadRequestException, Logger } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db';
import {
  gradeLists,
  grades,
  martialArts,
  organizationArts,
  organizations,
  orgMembers,
} from '../../db/schema';
import { organizacionesQueAbren, padresDe } from '../../common/apps-de-la-org';
import {
  espejarClub,
  espejoConfigurado,
  type ArteDelAviso,
} from '../../common/espejo-membresias';
import { cadenasDeMando } from '../../common/jerarquia';
import { esUuid } from '../../common/validacion';
import { listaQueRige } from './lista-que-rige';

const log = new Logger('ArtesDeLaOrg');

/** Un cinturón de una lista, con lo que hace falta para elegirlo y pintarlo. */
export interface GradoDeLaLista {
  id: string;
  name: string;
  sortOrder: number;
  color: string;
  secondaryColor: string | null;
  pattern: string;
}

export interface ListaEnUso {
  id: string;
  name: string;
  /** Del inicial al más alto. */
  grades: GradoDeLaLista[];
}

/** Un arte que enseña una organización. Sin lista: allí no usa cinturones. */
export interface ArteQueEnsena {
  slug: string;
  name: string;
  list: ListaEnUso | null;
}

/** Lo que eligieron estas organizaciones, y de quién es cada lista elegida. */
export function eleccionesDe(
  connection: Pick<typeof db, 'select'>,
  orgIds: readonly string[],
) {
  return connection
    .select({
      orgId: organizationArts.orgId,
      artId: organizationArts.artId,
      selectionMode: organizationArts.selectionMode,
      gradeListId: organizationArts.gradeListId,
      ownerOrgId: gradeLists.ownerOrgId,
    })
    .from(organizationArts)
    .leftJoin(gradeLists, eq(gradeLists.id, organizationArts.gradeListId))
    .where(inArray(organizationArts.orgId, [...orgIds]));
}

/**
 * Qué artes enseña cada organización y con qué cinturones, hoy.
 *
 * Enseña las que tienen fila en `organization_arts`. Qué lista le toca no
 * responde a esa pregunta: sin fila también le toca una, la plantilla.
 *
 * No pregunta quién lo pide. Quien la sirva por una ruta pone el permiso.
 */
export async function artesDeOrganizaciones(
  orgIds: readonly string[],
): Promise<Map<string, ArteQueEnsena[]>> {
  const ids = [...new Set(orgIds)];
  const resultado = new Map<string, ArteQueEnsena[]>(ids.map((id) => [id, []]));
  if (!ids.length) return resultado;

  const cadenas = cadenasDeMando(await padresDe(ids), ids);
  const elecciones = await eleccionesDe(db, [
    ...new Set([...cadenas.values()].flat()),
  ]);
  const artes = await db
    .select()
    .from(martialArts)
    .where(eq(martialArts.isActive, true))
    .orderBy(asc(martialArts.sortOrder), asc(martialArts.id));

  const usos = ids.flatMap((orgId) =>
    artes.flatMap((arte) => {
      const delArte = elecciones.filter((e) => e.artId === arte.id);
      if (!delArte.some((e) => e.orgId === orgId)) return [];
      const listId = listaQueRige(
        cadenas.get(orgId)!,
        delArte,
        arte.defaultListId,
      );
      return [{ orgId, arte, listId }];
    }),
  );

  const listas = await listasConGrados(
    usos.flatMap((uso) => (uso.listId ? [uso.listId] : [])),
  );
  for (const { orgId, arte, listId } of usos) {
    resultado.get(orgId)!.push({
      slug: arte.slug,
      name: arte.name,
      list: (listId && listas.get(listId)) || null,
    });
  }
  return resultado;
}

async function listasConGrados(
  ids: string[],
): Promise<Map<string, ListaEnUso>> {
  const listas = new Map<string, ListaEnUso>();
  if (!ids.length) return listas;
  const filas = await db
    .select({
      listId: gradeLists.id,
      listName: gradeLists.name,
      id: grades.id,
      name: grades.name,
      sortOrder: grades.sortOrder,
      color: grades.color,
      secondaryColor: grades.secondaryColor,
      pattern: grades.pattern,
    })
    .from(grades)
    .innerJoin(gradeLists, eq(gradeLists.id, grades.listId))
    .where(and(inArray(grades.listId, ids), eq(grades.isActive, true)))
    .orderBy(asc(grades.sortOrder), asc(grades.id));
  for (const { listId, listName, ...grado } of filas) {
    if (!listas.has(listId))
      listas.set(listId, { id: listId, name: listName, grades: [] });
    listas.get(listId)!.grades.push(grado);
  }
  return listas;
}

/** Un arte de varios clubes. Dos pueden usar listas distintas. */
export interface ArteConListas {
  slug: string;
  name: string;
  lists: ListaEnUso[];
}

/** Las artes que se enseñan entre todas esas organizaciones, sin repetir. */
export async function artesReunidas(
  orgIds: readonly string[],
): Promise<ArteConListas[]> {
  const porOrg = await artesDeOrganizaciones(orgIds);
  const artes = new Map<string, ArteConListas>();
  for (const { slug, name, list } of [...porOrg.values()].flat()) {
    const arte = artes.get(slug) ?? { slug, name, lists: [] };
    artes.set(slug, arte);
    if (list && !arte.lists.some((l) => l.id === list.id))
      arte.lists.push(list);
  }
  return [...artes.values()];
}

/** Las que se enseñan en los clubes de una persona. */
export async function artesDePersona(userId: string) {
  const suyas = await db
    .select({ orgId: orgMembers.orgId })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), eq(organizations.isActive, true)))
    .orderBy(asc(orgMembers.joinedAt), asc(orgMembers.id));
  return artesReunidas(suyas.map((o) => o.orgId));
}

/**
 * El cinturón pedido, buscado en las listas de esas artes, como se guarda en
 * `user_disciplines`. Vacío: no pide cambiarlo.
 *
 * Se pide por su id. Por el nombre exacto también vale: es lo que manda una
 * pestaña del portal que quedó abierta desde antes de que hubiera listas.
 */
export function cinturonElegido(
  artes: readonly ArteConListas[],
  pedido: {
    discipline: string;
    gradeId?: string | null;
    currentGrade?: string | null;
  },
) {
  const { discipline, gradeId, currentGrade } = pedido;
  const arte = artes.find((a) => a.slug === discipline);
  if (!arte)
    throw new BadRequestException('El club no enseña ese arte marcial.');
  if (gradeId === undefined && currentGrade === undefined) return {};
  if (!gradeId && !currentGrade)
    return { gradeId: null, currentGrade: null, gradeOrder: null };

  const grado = arte.lists
    .flatMap((lista) => lista.grades)
    .find((g) => (gradeId ? g.id === gradeId : g.name === currentGrade));
  if (!grado)
    throw new BadRequestException(
      'Ese cinturón ya no está en la lista del club. Recarga la página y elígelo de nuevo.',
    );
  return {
    gradeId: grado.id,
    currentGrade: grado.name,
    gradeOrder: grado.sortOrder,
  };
}

/** Las artes con las que se funda un club: que existan y estén activas. */
export async function artesParaFundar(artIds: unknown): Promise<string[]> {
  if (artIds === undefined) return [];
  if (!Array.isArray(artIds) || !artIds.every(esUuid))
    throw new BadRequestException('Las artes marciales no son válidas.');
  const pedidas = [...new Set(artIds.map((id) => id.toLowerCase()))];
  if (!pedidas.length) return [];
  const activas = await db
    .select({ id: martialArts.id })
    .from(martialArts)
    .where(
      and(inArray(martialArts.id, pedidas), eq(martialArts.isActive, true)),
    );
  if (activas.length !== pedidas.length)
    throw new BadRequestException(
      'Alguna de esas artes marciales ya no está disponible. Recarga la página.',
    );
  return pedidas;
}

/** Las artes de un club como las recibe Membresías. */
export function artesDelAviso(artes: readonly ArteQueEnsena[]): ArteDelAviso[] {
  return artes.map(({ slug, name, list }) => ({
    slug,
    name,
    grades: list?.grades ?? null,
  }));
}

/**
 * Le dice a Membresías qué artes enseñan, tal como quedan ahora, una
 * organización y las que heredan de ella. Sin organización cambió una
 * plantilla, y va a todas.
 *
 * Solo a las que abren Membresías: a las demás no hay a quién. No puede tumbar
 * lo que ya se guardó; si algo falla, lo repone el barrido diario de planes,
 * que también las lleva.
 */
export async function avisarArtes(orgId: string | null): Promise<void> {
  if (!espejoConfigurado()) return;
  try {
    const abren = (await organizacionesQueAbren('membresias')).map((o) => o.id);
    const cadenas = cadenasDeMando(await padresDe(abren), abren);
    const afectadas = abren.filter(
      (id) => !orgId || cadenas.get(id)!.includes(orgId),
    );
    const artes = await artesDeOrganizaciones(afectadas);
    for (const id of afectadas)
      espejarClub(id, { arts: artesDelAviso(artes.get(id)!) });
  } catch (e) {
    log.warn(
      `Membresías no se enteró de un cambio de cinturones (${
        e instanceof Error ? e.message : 'error'
      }); lo repone el barrido diario.`,
    );
  }
}
