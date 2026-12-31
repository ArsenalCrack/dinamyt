import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { academyUsers, clubMembers, clubs, teacherMartialArts } from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { artesDelClub, esUuid, matriculasDe } from '../lib/enrollments';
import { artesDelMaestro, asignadasEn } from '../lib/users';

/** Las artes del club y quién enseña cada una (RF-ACA-06..09). Las artes y sus
 *  cinturones se cambian en el portal. */
export async function martialArtsRoutes(app: FastifyInstance) {
  // ── GET /martial-arts — las de quien pregunta, con sus cinturones ─────────
  // Un alumno, las que entrena; un maestro, las que enseña; quien administra,
  // todas las del club.
  app.get('/martial-arts', { preHandler: requireAcademy() }, async (req) => {
    const db = req.server.db;
    const quien = req.academy!;
    if (quien.rol === 'student')
      return (await matriculasDe(db, quien.club.id, quien.sub)).map((m) => m.arte);
    return artesDelMaestro(db, quien);
  });

  // ── GET /maestros — qué enseña cada maestro (admin) ───────────────────────
  // Quien administra el club no sale: lo enseña todo.
  app.get('/maestros', { preHandler: requireAcademy(['admin']) }, async (req) => {
    const db = req.server.db;
    const { club } = req.academy!;
    const maestros = await db
      .select({
        userId: clubMembers.userId,
        fullName: academyUsers.fullName,
        email: academyUsers.email,
        avatarUrl: academyUsers.avatarUrl,
      })
      .from(clubMembers)
      .innerJoin(academyUsers, eq(academyUsers.ecosystemUserId, clubMembers.userId))
      .where(
        and(
          eq(clubMembers.clubId, club.id),
          eq(clubMembers.isActive, true),
          eq(clubMembers.role, 'teacher'),
        ),
      )
      .orderBy(asc(academyUsers.fullName));
    const asignadas = await asignadasEn(db, club.id);
    return maestros.map((maestro) => ({
      ...maestro,
      /** `null`: todas las del club. */
      artes: asignadas.get(maestro.userId) ?? null,
    }));
  });

  // ── PUT /maestros/:userId/artes — elegir qué enseña (admin, RF-ACA-09) ────
  app.put(
    '/maestros/:userId/artes',
    { preHandler: requireAcademy(['admin']) },
    async (req, reply) => {
      const { userId } = req.params as { userId: string };
      const { artes } = (req.body ?? {}) as { artes?: string[] | null };
      if (!esUuid(userId)) return reply.code(400).send({ error: 'Id inválido.' });
      const db = req.server.db;
      const { club, sub } = req.academy!;

      const delClub = await artesDelClub(db, club.id);
      if (
        artes !== null &&
        (!Array.isArray(artes) ||
          artes.length === 0 ||
          !artes.every((id) => delClub.some((a) => a.id === id)))
      ) {
        return reply.code(422).send({ error: 'Elige al menos un arte de las que enseña el club.' });
      }
      const [maestro] = await db
        .select({ id: clubMembers.id })
        .from(clubMembers)
        .where(
          and(
            eq(clubMembers.clubId, club.id),
            eq(clubMembers.userId, userId),
            eq(clubMembers.isActive, true),
            eq(clubMembers.role, 'teacher'),
          ),
        );
      if (!maestro) return reply.code(404).send({ error: 'Esa persona no es maestro del club.' });

      await db.transaction(async (tx) => {
        // Se quitan unas y se ponen otras: dos a la vez, una detrás de otra.
        await tx.select().from(clubs).where(eq(clubs.id, club.id)).for('no key update');
        await tx
          .delete(teacherMartialArts)
          .where(
            and(
              eq(teacherMartialArts.clubId, club.id),
              eq(teacherMartialArts.teacherUserId, userId),
            ),
          );
        if (artes)
          await tx.insert(teacherMartialArts).values(
            [...new Set(artes)].map((martialArtId) => ({
              clubId: club.id,
              teacherUserId: userId,
              martialArtId,
              assignedByUserId: sub,
            })),
          );
      });
      return { ok: true };
    },
  );
}
