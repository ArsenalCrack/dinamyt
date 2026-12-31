import { and, eq, inArray, ne } from 'drizzle-orm';
import {
  notifications,
  enrollments,
  academyUsers,
  clubMembers,
  type Db,
} from '@dinamyt/academy-db';
import { porElQueVa, type ArteDelClub } from './enrollments';
import { asignadasEn, laEnsena } from './users';

export interface Aviso {
  type: string;
  title: string;
  /**
   * El cuerpo del aviso.
   *
   * Puede ser una función de la ZONA HORARIA de quien lo va a leer, y esa es
   * la única forma de escribir bien una hora en un texto que se genera en el
   * servidor: aquí no hay navegador que la ponga, y con un texto fijo «vence
   * el martes» le llega igual a quien está en Bogotá y a quien está en Madrid,
   * donde puede ser miércoles.
   */
  body?: string | null | ((zona: string | null) => string | null);
  link?: string | null;
}

/**
 * Crea la notificación in-app para varias personas (best-effort).
 *
 * Si `body` es una función, se llama una vez **por persona** con su zona
 * horaria, que Academy espeja del token del ecosystem (ver
 * `sincronizarUsuarioLocal`). Quien todavía no la tenga —no ha vuelto a entrar
 * desde el cambio— recibe `null` y el texto se escribe como antes, con la del
 * servidor.
 */
export async function notificar(
  db: Db,
  clubId: string,
  userIds: string[],
  aviso: Aviso,
) {
  const unicos = [...new Set(userIds)].filter(Boolean);
  if (unicos.length === 0) return;

  const zonas = new Map<string, string | null>();
  if (typeof aviso.body === 'function') {
    const filas = await db
      .select({ id: academyUsers.ecosystemUserId, tz: academyUsers.timezone })
      .from(academyUsers)
      .where(inArray(academyUsers.ecosystemUserId, unicos));
    for (const f of filas) zonas.set(f.id, f.tz);
  }

  await db.insert(notifications).values(
    unicos.map((userId) => ({
      clubId,
      userId,
      type: aviso.type,
      title: aviso.title,
      body:
        typeof aviso.body === 'function'
          ? (aviso.body(zonas.get(userId) ?? null) ?? null)
          : (aviso.body ?? null),
      link: aviso.link ?? null,
    })),
  );
}

/** Alumnos del club en un arte. Con cinturón, solo los que están en él: quien
 *  todavía no tiene ninguno está en el primero. */
export async function estudiantesDe(
  db: Db,
  clubId: string,
  arte: ArteDelClub,
  gradeId: string | null,
): Promise<string[]> {
  const filas = await db
    .select({ id: enrollments.studentUserId, grado: enrollments.currentGradeId })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.clubId, clubId),
        eq(enrollments.martialArtId, arte.id),
        eq(enrollments.isActive, true),
      ),
    );
  return filas
    .filter((f) => gradeId === null || porElQueVa(arte, f.grado)?.id === gradeId)
    .map((f) => f.id);
}

/** Quien enseña un arte en el club: los que lo administran, y los maestros que
 *  la den. */
export async function maestrosDe(
  db: Db,
  clubId: string,
  martialArtId: string,
): Promise<string[]> {
  const personas = await db
    .select({ id: clubMembers.userId, role: clubMembers.role })
    .from(clubMembers)
    .where(
      and(
        eq(clubMembers.clubId, clubId),
        eq(clubMembers.isActive, true),
        ne(clubMembers.role, 'student'),
      ),
    );
  const asignadas = await asignadasEn(db, clubId);
  return personas
    .filter(({ id, role }) => laEnsena(role, asignadas.get(id), martialArtId))
    .map((p) => p.id);
}
