import { and, eq, getTableColumns, inArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import {
  suCinturon,
  type ClubParaAcademy,
  type PersonaParaAcademy,
} from '@dinamyt/shared';
import {
  academyUsers,
  announcements,
  clubArts,
  clubMembers,
  clubs,
  contents,
  enrollments,
  evaluations,
  gradeLists,
  grades,
  martialArts,
  referenceFigures,
  type Db,
} from '@dinamyt/academy-db';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Un arte del club, con el id que tiene aquí. */
interface ArteCopiada {
  id: string;
  slug: string;
  grados: { id: string; name: string }[];
}

/**
 * Deja la copia de un club como dice el portal: el club, sus artes con la lista
 * de cinturones que usa, su gente y qué entrena cada alumno.
 *
 * Corre cada vez que alguien entra, así que lo normal es que no haya nada que
 * cambiar: lee, compara y escribe solo lo distinto.
 *
 * `sigueValiendo` se pregunta ya con el club bloqueado: si mientras tanto
 * alguien ascendió, lo que se trajo es de antes y se tira.
 *
 * De lo que llega se nombra cada campo: el portal se despliega aparte, y uno
 * nuevo que aquí no tenga columna no puede cerrarle Academy a nadie.
 */
export async function copiarClub(
  db: Db,
  datos: ClubParaAcademy,
  sigueValiendo: () => boolean = () => true,
): Promise<void> {
  await db.transaction(async (tx) => {
    const { id, name, logoUrl } = datos.club;
    const club = { id, name, logoUrl };
    await tx.insert(clubs).values(club).onConflictDoNothing();
    // Bloquea la fila: dos copias del mismo club van una detrás de otra.
    const guardado = await tx.select().from(clubs).where(eq(clubs.id, club.id)).for('update');
    if (!sigueValiendo()) return;
    await dejarComo(tx, clubs, ['id'], guardado, [club]);

    const artes = await copiarArtes(tx, datos);
    await copiarGente(tx, datos, artes);
    await reubicar(tx, club.id);
  });
}

async function copiarArtes(tx: Tx, { club, arts }: ClubParaAcademy): Promise<ArteCopiada[]> {
  const leerArtes = () =>
    tx
      .select()
      .from(martialArts)
      .where(
        inArray(
          martialArts.slug,
          arts.map((a) => a.slug),
        ),
      );
  await dejarComo(
    tx,
    martialArts,
    ['slug'],
    await leerArtes(),
    arts.map(({ slug, name }) => ({ slug, name })),
  );
  const idDe = new Map((await leerArtes()).map((a) => [a.slug, a.id]));
  const artes = arts.map((a) => ({ ...a, id: idDe.get(a.slug)! }));

  const listas = artes.flatMap(({ id, list }) => (list ? [{ ...list, martialArtId: id }] : []));
  const idsListas = listas.map((l) => l.id);
  await dejarComo(
    tx,
    gradeLists,
    ['id'],
    await tx.select().from(gradeLists).where(inArray(gradeLists.id, idsListas)),
    listas.map(({ id, martialArtId, name }) => ({ id, martialArtId, name })),
  );
  await dejarComo(
    tx,
    grades,
    ['id'],
    await tx.select().from(grades).where(inArray(grades.gradeListId, idsListas)),
    listas.flatMap((l) =>
      l.grades.map(({ id, name, sortOrder, color, secondaryColor, pattern }) => ({
        id,
        gradeListId: l.id,
        name,
        orderIndex: sortOrder,
        color,
        secondaryColor,
        pattern,
        isActive: true,
      })),
    ),
  );
  await dejarComo(
    tx,
    clubArts,
    ['clubId', 'martialArtId'],
    await tx.select().from(clubArts).where(eq(clubArts.clubId, club.id)),
    artes.map((a) => ({
      clubId: club.id,
      martialArtId: a.id,
      gradeListId: a.list?.id ?? null,
      isActive: true,
    })),
  );
  return artes.map(({ id, slug, list }) => ({ id, slug, grados: list?.grades ?? [] }));
}

async function copiarGente(
  tx: Tx,
  { club, people, everyone }: ClubParaAcademy,
  artes: ArteCopiada[],
): Promise<void> {
  const ids = people.map((p) => p.id);
  // Con todo el club delante, quien no venga ya no está. Un alumno solo trae su
  // propia fila: de los demás no dice nada.
  const deQuienes = (persona: PgColumn) => (everyone ? undefined : inArray(persona, ids));

  await dejarComo(
    tx,
    academyUsers,
    ['ecosystemUserId'],
    await tx.select().from(academyUsers).where(inArray(academyUsers.ecosystemUserId, ids)),
    people.map((p) => ({
      ecosystemUserId: p.id,
      fullName: p.fullName,
      email: p.email,
      avatarUrl: p.avatarUrl,
    })),
  );
  await dejarComo(
    tx,
    clubMembers,
    ['clubId', 'userId'],
    await tx
      .select()
      .from(clubMembers)
      .where(and(eq(clubMembers.clubId, club.id), deQuienes(clubMembers.userId))),
    people.map((p) => ({ clubId: club.id, userId: p.id, role: p.role, isActive: true })),
  );
  await dejarComo(
    tx,
    enrollments,
    ['clubId', 'studentUserId', 'martialArtId'],
    await tx
      .select()
      .from(enrollments)
      .where(and(eq(enrollments.clubId, club.id), deQuienes(enrollments.studentUserId))),
    people
      .filter((p) => p.role === 'student')
      .flatMap((p) =>
        loQueEntrena(p, artes).map((m) => ({
          clubId: club.id,
          studentUserId: p.id,
          ...m,
          isActive: true,
        })),
      ),
  );
}

/** Qué artes entrena un alumno en este club, y con qué cinturón. */
function loQueEntrena({ belts }: PersonaParaAcademy, artes: ArteCopiada[]) {
  // Con un solo arte en el club no hace falta decir cuál, como en el portal.
  const suyos =
    belts.length === 0 && artes.length === 1
      ? [{ art: artes[0].slug, gradeId: null, name: null }]
      : belts;
  return suyos.flatMap(({ art, gradeId, name }) => {
    const arte = artes.find((a) => a.slug === art);
    if (!arte) return [];
    const grado = suCinturon(arte.grados, gradeId, name);
    return [
      {
        martialArtId: arte.id,
        currentGradeId: grado?.id ?? null,
        beltName: grado?.name ?? name,
      },
    ];
  });
}

/**
 * Lo publicado para un cinturón que la lista del club ya no trae pasa al que se
 * llama igual, si lo hay. Lo que no, se queda por ubicar: lo elige el maestro.
 */
async function reubicar(tx: Tx, clubId: string): Promise<void> {
  for (const tabla of [contents, evaluations, referenceFigures, announcements]) {
    await tx.execute(sql`
      UPDATE ${tabla} AS t SET grade_id = nuevo.id
      FROM ${grades} AS viejo, ${clubArts} AS ca, ${grades} AS nuevo
      WHERE t.club_id = ${clubId}
        AND viejo.id = t.grade_id
        AND ca.club_id = t.club_id AND ca.martial_art_id = t.martial_art_id
        AND NOT (viejo.is_active AND viejo.grade_list_id = ca.grade_list_id)
        AND nuevo.grade_list_id = ca.grade_list_id
        AND nuevo.is_active AND nuevo.name = viejo.name`);
  }
}

/**
 * Deja una tabla como dice el portal: escribe lo nuevo y lo distinto, y apaga
 * lo que ya no viene. Lo apaga y no lo borra: de ahí cuelga historia.
 *
 * Escribe siempre en el orden de `clave`. La lista de una federación la usan
 * varios clubes, y dos copias a la vez en órdenes distintos se quedarían
 * esperándose la una a la otra.
 */
async function dejarComo<Fila extends object>(
  tx: Tx,
  tabla: PgTable,
  unica: (keyof NoInfer<Fila> & string)[],
  antes: ({ id: string } & Record<keyof NoInfer<Fila>, unknown>)[],
  quiero: Fila[],
): Promise<void> {
  const columnas: Record<string, PgColumn> = getTableColumns(tabla);
  const clave = (fila: Record<keyof NoInfer<Fila>, unknown>) =>
    unica.map((c) => fila[c]).join(':');
  const guardadas = new Map(antes.map((f) => [clave(f), f]));
  const vienen = new Map(quiero.map((f) => [clave(f), f]));

  const campos = Object.keys(quiero[0] ?? {}) as (keyof Fila & string)[];
  const distintas = [...vienen.keys()]
    .sort()
    .filter((c) => campos.some((campo) => guardadas.get(c)?.[campo] !== vienen.get(c)![campo]))
    .map((c) => vienen.get(c)!);
  if (distintas.length > 0) {
    const set: Record<string, SQL> = { updatedAt: sql`now()` };
    for (const campo of campos) set[campo] = sql.raw(`excluded."${columnas[campo].name}"`);
    await tx
      .insert(tabla)
      .values(distintas)
      .onConflictDoUpdate({ target: unica.map((c) => columnas[c]), set });
  }

  const sobran = antes.filter(
    (f) => 'isActive' in f && f.isActive && !vienen.has(clave(f)),
  );
  if (sobran.length > 0) {
    await tx
      .update(tabla)
      .set({ isActive: false, updatedAt: new Date() } as never)
      .where(
        inArray(
          columnas.id,
          sobran.map((f) => f.id),
        ),
      );
  }
}
