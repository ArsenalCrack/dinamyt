import { and, eq, inArray, ne, type SQL } from 'drizzle-orm';
import {
  answers,
  attempts,
  contents,
  enrollments,
  evaluations,
  figureAttempts,
  gradeAdvancements,
  referenceFigures,
  type Db,
} from '@dinamyt/academy-db';
import { exigirAcceso } from './publicar';
import { ARCHIVO_DE_RESULTADOS, ARCHIVO_SUBIDO } from './rutas';
import { Rechazo } from './rechazo';
import { exigirMaestroDe, type Quien } from './users';

/** De un club y un arte: lo que se publicó para un cinturón, o lo de un alumno. */
type DeQuien = { clubId: string; martialArtId: string } & (
  | { gradeId: string | null }
  | { studentUserId: string }
);

const delIntento = (db: Db, cual: SQL) =>
  db
    .select({
      clubId: referenceFigures.clubId,
      martialArtId: referenceFigures.martialArtId,
      studentUserId: figureAttempts.studentUserId,
    })
    .from(figureAttempts)
    .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
    .where(cual);

/** Por carpeta, la fila que nombra un archivo. */
const POR_CARPETA: Record<string, (db: Db, ruta: string) => PromiseLike<DeQuien[]>> = {
  contenidos: (db, ruta) =>
    db
      .select({
        clubId: contents.clubId,
        martialArtId: contents.martialArtId,
        gradeId: contents.gradeId,
      })
      .from(contents)
      .where(and(eq(contents.url, ruta), eq(contents.isDeleted, false))),
  'figuras/referencias': (db, ruta) =>
    db
      .select({
        clubId: referenceFigures.clubId,
        martialArtId: referenceFigures.martialArtId,
        gradeId: referenceFigures.gradeId,
      })
      .from(referenceFigures)
      .where(and(eq(referenceFigures.videoPath, ruta), eq(referenceFigures.isDeleted, false))),
  'figuras/intentos': (db, ruta) => delIntento(db, eq(figureAttempts.videoPath, ruta)),
  evidencias: (db, ruta) =>
    db
      .select({
        clubId: evaluations.clubId,
        martialArtId: evaluations.martialArtId,
        studentUserId: attempts.studentUserId,
      })
      .from(answers)
      .innerJoin(attempts, eq(attempts.id, answers.attemptId))
      .innerJoin(evaluations, eq(evaluations.id, attempts.evaluationId))
      .where(eq(answers.evidenceUrl, ruta)),
  certificados: (db, ruta) =>
    db
      .select({
        clubId: enrollments.clubId,
        martialArtId: enrollments.martialArtId,
        studentUserId: enrollments.studentUserId,
      })
      .from(gradeAdvancements)
      .innerJoin(enrollments, eq(enrollments.id, gradeAdvancements.enrollmentId))
      .where(eq(gradeAdvancements.certificateUrl, ruta)),
};

/**
 * De quién es un archivo. El que ninguna fila nombra no es de nadie y no se abre:
 * la unidad se borró, el certificado se cambió, la tarea no se llegó a entregar.
 */
export async function deQuienEs(db: Db, ruta: string): Promise<DeQuien | undefined> {
  const intento = ARCHIVO_DE_RESULTADOS.exec(ruta)?.[1];
  if (intento) return (await delIntento(db, eq(figureAttempts.id, intento)))[0];
  const carpeta = ARCHIVO_SUBIDO.exec(ruta)?.[1];
  return carpeta ? (await POR_CARPETA[carpeta](db, ruta))[0] : undefined;
}

/** Un archivo lo ve quien ve aquello de lo que es. */
export async function exigirVerlo(db: Db, quien: Quien, de: DeQuien): Promise<void> {
  if ('gradeId' in de) await exigirAcceso(db, quien, de);
  else if (de.studentUserId !== quien.sub) {
    if (quien.rol === 'student') throw new Rechazo(403, 'Ese archivo es de otra persona.');
    await exigirMaestroDe(db, quien, de.martialArtId);
  }
}

/**
 * ¿Alguna de estas evidencias la entregó ya otra persona? Quien enseña conoce sus
 * rutas, y nombrarla en una entrega propia se la abriría.
 */
export async function laEntregoOtro(db: Db, rutas: string[], sub: string): Promise<boolean> {
  const ajenas = await db
    .select({ id: answers.id })
    .from(answers)
    .innerJoin(attempts, eq(attempts.id, answers.attemptId))
    .where(and(inArray(answers.evidenceUrl, rutas), ne(attempts.studentUserId, sub)))
    .limit(1);
  return ajenas.length > 0;
}
