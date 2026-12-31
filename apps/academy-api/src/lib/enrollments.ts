import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import {
  clubArts,
  enrollments,
  grades,
  martialArts,
  type Db,
} from '@dinamyt/academy-db';

/** UUID v4-ish: valida params de ruta para responder 400 en vez de 500. */
export function esUuid(v: string | undefined | null): v is string {
  return (
    !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  );
}

export type Matricula = typeof enrollments.$inferSelect;
export type Grado = typeof grades.$inferSelect;

export interface ArteDelClub {
  id: string;
  slug: string;
  name: string;
  /** Los cinturones de la lista en uso, de menor a mayor. Vacío: no usa. */
  grados: Grado[];
}

/** Las artes que enseña un club, con sus cinturones. */
export async function artesDelClub(db: Db, clubId: string): Promise<ArteDelClub[]> {
  const filas = await db
    .select({
      id: martialArts.id,
      slug: martialArts.slug,
      name: martialArts.name,
      grado: grades,
    })
    .from(clubArts)
    .innerJoin(martialArts, eq(martialArts.id, clubArts.martialArtId))
    .leftJoin(
      grades,
      and(eq(grades.gradeListId, clubArts.gradeListId), eq(grades.isActive, true)),
    )
    .where(and(eq(clubArts.clubId, clubId), eq(clubArts.isActive, true)))
    .orderBy(asc(martialArts.name), asc(grades.orderIndex));

  const artes = new Map<string, ArteDelClub>();
  for (const { grado, ...arte } of filas) {
    const suya = artes.get(arte.id) ?? { ...arte, grados: [] };
    if (grado) suya.grados.push(grado);
    artes.set(arte.id, suya);
  }
  return [...artes.values()];
}

/** Lo que entrena un alumno: el arte, su cinturón y hasta dónde ve. */
export interface Entrena {
  matricula: Matricula;
  arte: ArteDelClub;
  /** Su cinturón en la lista del club. Sin él, `matricula.beltName` dice si es
   *  que no tiene o que el suyo no está en la lista. */
  grado: Grado | null;
  /** El suyo y los anteriores (RF-ACA-14). Los superiores siguen bloqueados. */
  accesibles: Grado[];
}

/** Lo que entrena un alumno en el club. */
export async function matriculasDe(
  db: Db,
  clubId: string,
  studentUserId: string,
): Promise<Entrena[]> {
  const filas = await db
    .select()
    .from(enrollments)
    .where(
      and(
        eq(enrollments.clubId, clubId),
        eq(enrollments.studentUserId, studentUserId),
        eq(enrollments.isActive, true),
      ),
    );
  return (await artesDelClub(db, clubId)).flatMap((arte) => {
    const matricula = filas.find((m) => m.martialArtId === arte.id);
    if (!matricula) return [];
    const accesibles = gradosAccesibles(arte, matricula.currentGradeId);
    const grado = arte.grados.find((g) => g.id === matricula.currentGradeId) ?? null;
    return [{ matricula, arte, grado, accesibles }];
  });
}

/** Lo mismo, de un solo arte. `null`: no lo entrena aquí. */
export async function matriculaDe(
  db: Db,
  clubId: string,
  studentUserId: string,
  martialArtId: string,
): Promise<Entrena | null> {
  const suyas = await matriculasDe(db, clubId, studentUserId);
  return suyas.find((m) => m.arte.id === martialArtId) ?? null;
}

/** Quien no tiene cinturón, o tiene uno que la lista del club no trae, empieza
 *  por el primero. */
export function gradosAccesibles({ grados }: ArteDelClub, suyo: string | null): Grado[] {
  const hasta = Math.max(
    0,
    grados.findIndex((g) => g.id === suyo),
  );
  return grados.slice(0, hasta + 1);
}

/** El cinturón por el que va: el último que se le abre. */
export const porElQueVa = (arte: ArteDelClub, suyo: string | null): Grado | undefined =>
  gradosAccesibles(arte, suyo).at(-1);

/** Para un `where`: lo de estos cinturones y lo que es para todos. */
export const paraEstosGrados = (columna: PgColumn, grados: Grado[]) =>
  or(
    isNull(columna),
    inArray(
      columna,
      grados.map((g) => g.id),
    ),
  );

/** Lo mismo, con algo ya leído. */
export const esParaEstosGrados = (gradeId: string | null, grados: Grado[]) =>
  gradeId === null || grados.some((g) => g.id === gradeId);
