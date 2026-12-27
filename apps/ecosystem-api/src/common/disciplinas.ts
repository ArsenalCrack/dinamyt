import { asc, eq } from 'drizzle-orm';
import { db } from '../db';
import { grades, martialArts, userDisciplines } from '../db/schema';

/**
 * Las artes que entrena una persona, con el cinturón que tiene en cada una.
 *
 * El nombre es el que tenía el cinturón al otorgarlo. El color y el puesto son
 * los de hoy: corregir un color en la lista se ve en quien ya lo lleva.
 */
export function disciplinasDe(userId: string) {
  return db
    .select({
      id: userDisciplines.id,
      discipline: userDisciplines.discipline,
      artName: martialArts.name,
      gradeId: userDisciplines.gradeId,
      currentGrade: userDisciplines.currentGrade,
      gradeOrder: userDisciplines.gradeOrder,
      since: userDisciplines.since,
      sortOrder: grades.sortOrder,
      color: grades.color,
      secondaryColor: grades.secondaryColor,
      pattern: grades.pattern,
    })
    .from(userDisciplines)
    .leftJoin(grades, eq(grades.id, userDisciplines.gradeId))
    .leftJoin(martialArts, eq(martialArts.slug, userDisciplines.discipline))
    .where(eq(userDisciplines.userId, userId))
    .orderBy(asc(martialArts.sortOrder), asc(userDisciplines.discipline));
}

/** Un cinturón como viaja a Membresías. Sin `name`: lo entrena y aún no tiene. */
export interface CinturonDelAviso {
  art: string;
  gradeId: string | null;
  name: string | null;
  sortOrder: number | null;
  color: string | null;
  secondaryColor: string | null;
  pattern: string | null;
}

/**
 * Lo mismo, como lo recibe Membresías. Allí «entrena desde» es uno por persona:
 * va la fecha más antigua.
 */
export async function cinturonesDelAviso(
  userId: string,
): Promise<{ belts: CinturonDelAviso[]; trainsSince: string | null }> {
  const filas = await disciplinasDe(userId);
  return {
    belts: filas.map((f) => ({
      art: f.discipline,
      gradeId: f.gradeId,
      name: f.currentGrade,
      sortOrder: f.sortOrder ?? f.gradeOrder,
      color: f.color,
      secondaryColor: f.secondaryColor,
      pattern: f.pattern,
    })),
    trainsSince:
      filas.flatMap((f) => (f.since ? [f.since] : [])).sort()[0] ?? null,
  };
}
