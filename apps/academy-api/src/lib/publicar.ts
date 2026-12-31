import { and, eq, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import {
  announcements,
  contents,
  evaluations,
  referenceFigures,
  type Db,
} from '@dinamyt/academy-db';
import {
  esParaEstosGrados,
  esUuid,
  matriculaDe,
  paraEstosGrados,
  type ArteDelClub,
  type Entrena,
  type Grado,
} from './enrollments';
import { Rechazo } from './rechazo';
import { exigirMaestroDe, type EnAcademy, type Quien } from './users';

/** Lo que un maestro publica para un arte de su club. */
type Publicable =
  | typeof contents
  | typeof evaluations
  | typeof referenceFigures
  | typeof announcements;

/** Para quién es algo. Sin cinturón, para todos. */
export interface Destino {
  arte: ArteDelClub;
  gradeId: string | null;
}

/**
 * Para quién se publica: un arte que quien publica enseña en el club abierto
 * (RF-ACA-09), y un cinturón de su lista o todos. Un formulario no puede
 * mandar `null`: ahí «todos» viaja vacío.
 */
export async function destino(
  db: Db,
  quien: EnAcademy,
  martialArtId: string | undefined,
  gradeId: string | null | undefined,
): Promise<Destino> {
  if (!esUuid(martialArtId)) throw new Rechazo(422, 'Elige el arte marcial.');
  const arte = await exigirMaestroDe(db, quien, martialArtId);
  const cual = gradeId === '' ? null : gradeId;
  if (cual === undefined || !esParaEstosGrados(cual, arte.grados))
    throw new Rechazo(422, 'Elige un cinturón de la lista del club, o «Todos los cinturones».');
  return { arte, gradeId: cual };
}

/** Algo publicado en el club abierto. Lo de otro club, desde aquí, no existe. */
async function buscar<T extends Publicable>(
  db: Db,
  { club }: EnAcademy,
  tabla: T,
  id: string,
): Promise<T['$inferSelect']> {
  if (!esUuid(id)) throw new Rechazo(400, 'Id inválido.');
  const [fila] = await db
    .select()
    .from(tabla as PgTable)
    .where(and(eq(tabla.id, id), eq(tabla.clubId, club.id), eq(tabla.isDeleted, false)));
  if (!fila) throw new Rechazo(404, 'Eso no está en este club, o ya se borró.');
  return fila as T['$inferSelect'];
}

/**
 * Quién ve algo de un arte: quien lo enseña en el club, y el alumno que lo
 * entrena si es de su cinturón o de uno anterior (RF-ACA-14). Si es alumno,
 * devuelve lo que entrena.
 */
export async function exigirAcceso(
  db: Db,
  quien: Quien,
  { martialArtId, gradeId }: { martialArtId: string; gradeId: string | null },
): Promise<Entrena | null> {
  if (quien.rol !== 'student') {
    await exigirMaestroDe(db, quien, martialArtId);
    return null;
  }
  const entrena = await matriculaDe(db, quien.club.id, quien.sub, martialArtId);
  if (!entrena) throw new Rechazo(403, 'No entrenas esa arte marcial en este club.');
  if (!esParaEstosGrados(gradeId, entrena.accesibles))
    throw new Rechazo(403, 'Es de un cinturón más alto que el tuyo: se abre cuando llegues a él.');
  return entrena;
}

/** Algo publicado, para cambiarlo o borrarlo: hay que enseñar su arte. */
export async function publicadoParaEditar<T extends Publicable>(
  db: Db,
  quien: EnAcademy,
  tabla: T,
  id: string,
) {
  const fila = await buscar(db, quien, tabla, id);
  await exigirMaestroDe(db, quien, fila.martialArtId);
  return fila;
}

/** Algo publicado, para verlo: el maestro de su arte, o el alumno al que ya se le
 *  abrió. */
export async function publicadoParaVer<T extends Publicable>(
  db: Db,
  quien: EnAcademy,
  tabla: T,
  id: string,
) {
  const fila = await buscar(db, quien, tabla, id);
  return { fila, entrena: await exigirAcceso(db, quien, fila) };
}

/** Para un `where`: lo publicado de un arte en un club. Con cinturones, solo lo
 *  de esos y lo que es para todos. */
export const loDelArte = (
  tabla: Publicable,
  clubId: string,
  martialArtId: string,
  grados?: Grado[],
) =>
  and(
    eq(tabla.clubId, clubId),
    eq(tabla.martialArtId, martialArtId),
    eq(tabla.isDeleted, false),
    grados && paraEstosGrados(tabla.gradeId, grados),
  );

/** Lo mismo, según quién pregunta: el maestro todo, el alumno lo que ya ve. */
export async function loVisible(
  db: Db,
  quien: EnAcademy,
  tabla: Publicable,
  martialArtId: string | undefined,
): Promise<{ visible: SQL | undefined; entrena: Entrena | null }> {
  if (!esUuid(martialArtId)) throw new Rechazo(400, 'martialArtId es obligatorio.');
  const entrena = await exigirAcceso(db, quien, { martialArtId, gradeId: null });
  return {
    visible: loDelArte(tabla, quien.club.id, martialArtId, entrena?.accesibles),
    entrena,
  };
}
