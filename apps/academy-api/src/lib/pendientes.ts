import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { answers, attempts, pendingUploads, type Db } from '@dinamyt/academy-db';
import { Rechazo } from './rechazo';
import { borrarArchivos } from './suprimir-persona';

/** Lo dice la política de privacidad (`priv.seguridadTexto`): cambian juntos. */
const PLAZO = sql`interval '30 days'`;

/**
 * Lo que esta persona subió pasa a ser de la entrega que se está guardando, y ya
 * no vence. Vale también lo que ella misma entregó antes; lo que subió otra, o
 * lo que se borró por viejo, no.
 *
 * Va antes de guardar las respuestas: después, cualquier ruta estaría entregada.
 */
export async function tomarSubidas(tx: Db, sub: string, rutas: string[]): Promise<void> {
  if (rutas.length === 0) return;
  const pendientes = await tx
    .delete(pendingUploads)
    .where(and(inArray(pendingUploads.path, rutas), eq(pendingUploads.userId, sub)))
    .returning({ ruta: pendingUploads.path });
  const entregadas = await tx
    .select({ ruta: answers.evidenceUrl })
    .from(answers)
    .innerJoin(attempts, eq(attempts.id, answers.attemptId))
    .where(and(inArray(answers.evidenceUrl, rutas), eq(attempts.studentUserId, sub)));
  const suyas = new Set([...pendientes, ...entregadas].map(({ ruta }) => ruta));
  if (!rutas.every((ruta) => suyas.has(ruta)))
    throw new Rechazo(422, 'Ese archivo ya no está. Súbelo otra vez.');
}

/** Borra lo que lleva más de un mes subido sin entregarse. Devuelve cuánto era. */
export async function barrerSubidas(db: Db, almacen: string): Promise<number> {
  return db.transaction(async (tx) => {
    const vencidas = await tx
      .delete(pendingUploads)
      .where(lt(pendingUploads.createdAt, sql`now() - ${PLAZO}`))
      .returning({ ruta: pendingUploads.path });
    // Los archivos, antes de confirmar: si se para a la mitad, mañana se repite.
    await borrarArchivos(almacen, { archivos: vencidas.map((v) => v.ruta), carpetas: [] });
    return vencidas.length;
  });
}
