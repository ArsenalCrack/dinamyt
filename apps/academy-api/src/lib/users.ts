import { and, eq } from 'drizzle-orm';
import type { JwtPayload, AcademyRole } from '@dinamyt/shared';
import {
  academyUsers,
  clubArts,
  clubs,
  teacherMartialArts,
  type Db,
} from '@dinamyt/academy-db';
import { artesDelClub, esUuid, type ArteDelClub } from './enrollments';
import { Rechazo } from './rechazo';

export type UsuarioLocal = typeof academyUsers.$inferSelect;

/** Quién pide y desde qué club: lo que `requireAcademy` deja en la petición. */
export interface EnAcademy {
  /** Su id en el ecosystem, el mismo que guardan todas las tablas. */
  sub: string;
  usuario: UsuarioLocal;
  /** El club abierto. Todo lo que se lee o se escribe es de él. */
  club: Pick<typeof clubs.$inferSelect, 'id' | 'name' | 'logoUrl'>;
  /** Lo que es en ese club, hoy, según el portal. */
  rol: AcademyRole;
  /** Los cinturones los da quien gestiona el club en el portal. */
  puedeAscender: boolean;
  /** El pase con el que entró: con él se le pide al portal lo que haga. */
  token: string;
}

/** Lo que decide qué ve una persona. */
export type Quien = Pick<EnAcademy, 'sub' | 'club' | 'rol'>;

/**
 * Espejo local de la persona (RF-ACA-05): crea su fila la primera vez. El
 * nombre, el correo y la foto los mantiene la copia del club
 * (`copiar-club.ts`); del pase solo se toma la zona horaria.
 */
export async function sincronizarUsuarioLocal(
  db: Db,
  payload: JwtPayload,
): Promise<UsuarioLocal> {
  const suya = eq(academyUsers.ecosystemUserId, payload.sub);
  const timezone = payload.timezone ?? null;
  const [existente] = await db.select().from(academyUsers).where(suya).limit(1);

  if (!existente) {
    // Dos peticiones suyas a la vez, la primera vez que entra: gana una.
    await db
      .insert(academyUsers)
      .values({
        ecosystemUserId: payload.sub,
        fullName: payload.fullName ?? null,
        email: payload.email ?? null,
        timezone,
      })
      .onConflictDoNothing();
    const [creado] = await db.select().from(academyUsers).where(suya).limit(1);
    return creado;
  }

  // La zona cambia cuando la persona viaja o se muda, y el ecosystem la
  // vuelve a detectar en cada renovación del pase. Espejarla aquí es lo que
  // hace que los avisos que escribe Academy salgan con SU hora.
  if (timezone && timezone !== existente.timezone) {
    const [actualizado] = await db
      .update(academyUsers)
      .set({ timezone, updatedAt: new Date() })
      .where(suya)
      .returning();
    return actualizado;
  }
  return existente;
}

/**
 * Lo que enseña cada maestro del club (RF-ACA-09), de las artes que el club da
 * hoy. Quien no sale las enseña todas: también quien solo tenía una que el club
 * dejó, que si no se quedaría sin ninguna.
 */
export async function asignadasEn(db: Db, clubId: string): Promise<Map<string, string[]>> {
  const filas = await db
    .select({
      maestro: teacherMartialArts.teacherUserId,
      arte: teacherMartialArts.martialArtId,
    })
    .from(teacherMartialArts)
    .innerJoin(
      clubArts,
      and(
        eq(clubArts.clubId, teacherMartialArts.clubId),
        eq(clubArts.martialArtId, teacherMartialArts.martialArtId),
      ),
    )
    .where(and(eq(teacherMartialArts.clubId, clubId), eq(clubArts.isActive, true)));
  const asignadas = new Map<string, string[]>();
  for (const { maestro, arte } of filas)
    asignadas.set(maestro, [...(asignadas.get(maestro) ?? []), arte]);
  return asignadas;
}

/** Quien administra enseña todas; un maestro, las que le asignaron, o todas si
 *  no le asignaron ninguna. */
export const laEnsena = (rol: AcademyRole, suyas: string[] | undefined, arteId: string) =>
  rol === 'admin' || (suyas?.includes(arteId) ?? true);

/** Las artes del club que enseña quien pregunta, con sus cinturones. */
export async function artesDelMaestro(
  db: Db,
  { sub, club, rol }: Quien,
): Promise<ArteDelClub[]> {
  if (rol === 'student') return [];
  const suyas = (await asignadasEn(db, club.id)).get(sub);
  return (await artesDelClub(db, club.id)).filter((a) => laEnsena(rol, suyas, a.id));
}

/** Lo de un arte lo ve y lo toca quien lo enseña en el club abierto. */
export async function exigirMaestroDe(
  db: Db,
  quien: Quien,
  martialArtId: string | undefined,
): Promise<ArteDelClub> {
  if (!esUuid(martialArtId)) throw new Rechazo(400, 'martialArtId es obligatorio.');
  const arte = (await artesDelMaestro(db, quien)).find((a) => a.id === martialArtId);
  if (!arte) throw new Rechazo(403, 'No enseñas esa arte marcial en este club.');
  return arte;
}
