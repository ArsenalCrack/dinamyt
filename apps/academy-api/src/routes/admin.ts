import type { FastifyInstance } from 'fastify';
import { and, asc, count, eq, gte } from 'drizzle-orm';
import {
  academyUsers,
  clubMembers,
  enrollments,
  martialArts,
  contents,
  evaluations,
  attempts,
  gradeAdvancements,
} from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { esUuid } from '../lib/enrollments';

/** Administración del club en Academy (RF-ACA-26, 28). Quién entra y con qué
 *  papel se decide en el portal; aquí solo se le puede cerrar la puerta. */
export async function adminRoutes(app: FastifyInstance) {
  // ── GET /admin/users — la gente del club (RF-ACA-26) ──────────────────────
  app.get('/admin/users', { preHandler: requireAcademy(['admin']) }, async (req) => {
    const db = req.server.db;
    const { club } = req.academy!;
    const personas = await db
      .select({
        userId: clubMembers.userId,
        role: clubMembers.role,
        suspended: clubMembers.suspended,
        fullName: academyUsers.fullName,
        email: academyUsers.email,
        avatarUrl: academyUsers.avatarUrl,
      })
      .from(clubMembers)
      .innerJoin(academyUsers, eq(academyUsers.ecosystemUserId, clubMembers.userId))
      .where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.isActive, true)))
      .orderBy(asc(academyUsers.fullName));
    const mats = await db
      .select({ userId: enrollments.studentUserId, arte: martialArts.name })
      .from(enrollments)
      .innerJoin(martialArts, eq(martialArts.id, enrollments.martialArtId))
      .where(and(eq(enrollments.clubId, club.id), eq(enrollments.isActive, true)));
    return personas.map((p) => ({
      ...p,
      matriculas: mats.filter((m) => m.userId === p.userId).map((m) => m.arte),
    }));
  });

  // ── PATCH /admin/users/:userId — suspender o devolver el acceso ───────────
  // Solo en este club: en otro en el que esté, sigue entrando.
  app.patch(
    '/admin/users/:userId',
    { preHandler: requireAcademy(['admin']) },
    async (req, reply) => {
      const { userId } = req.params as { userId: string };
      const { suspended } = (req.body ?? {}) as { suspended?: boolean };
      if (!esUuid(userId)) return reply.code(400).send({ error: 'Id inválido.' });
      if (typeof suspended !== 'boolean') {
        return reply.code(422).send({ error: 'Di si se suspende o se reactiva.' });
      }
      const db = req.server.db;
      const suya = and(
        eq(clubMembers.clubId, req.academy!.club.id),
        eq(clubMembers.userId, userId),
        eq(clubMembers.isActive, true),
      );
      const [miembro] = await db.select().from(clubMembers).where(suya);
      if (!miembro) return reply.code(404).send({ error: 'Esa persona no está en el club.' });
      // Ni a sí mismo ni a otro administrador: el que quede fuera no podría
      // volver a entrar para deshacerlo.
      if (miembro.role === 'admin') {
        return reply.code(422).send({
          error:
            'A quien administra el club no se le suspende aquí. ' +
            'Si ya no debe administrarlo, cámbiale el papel en el portal.',
        });
      }
      await db.update(clubMembers).set({ suspended, updatedAt: new Date() }).where(suya);
      return { ok: true };
    },
  );

  // ── GET /admin/reports?dias=30 — actividad (RF-ACA-28) ────────────────────
  app.get('/admin/reports', { preHandler: requireAcademy(['admin']) }, async (req) => {
    const { dias } = req.query as { dias?: string };
    const periodoDias = Math.max(1, parseInt(dias ?? '30', 10) || 30);
    const desde = new Date(Date.now() - periodoDias * 24 * 60 * 60 * 1000);
    const db = req.server.db;
    const { club } = req.academy!;

    const porArte = await db
      .select({ arte: martialArts.name, alumnos: count() })
      .from(enrollments)
      .innerJoin(martialArts, eq(martialArts.id, enrollments.martialArtId))
      .where(and(eq(enrollments.clubId, club.id), eq(enrollments.isActive, true)))
      .groupBy(martialArts.name)
      .orderBy(asc(martialArts.name));
    const matriculas = porArte.reduce((suma, a) => suma + a.alumnos, 0);

    // Evaluaciones completadas y avances de grado en el período.
    const [completadas] = await db
      .select({ total: count() })
      .from(attempts)
      .innerJoin(evaluations, eq(evaluations.id, attempts.evaluationId))
      .where(
        and(
          eq(evaluations.clubId, club.id),
          eq(attempts.status, 'CALIFICADO'),
          gte(attempts.submittedAt, desde),
        ),
      );
    const [avances] = await db
      .select({ total: count() })
      .from(gradeAdvancements)
      .innerJoin(enrollments, eq(enrollments.id, gradeAdvancements.enrollmentId))
      .where(and(eq(enrollments.clubId, club.id), gte(gradeAdvancements.advancedAt, desde)));

    return {
      periodoDias,
      usuariosPorArte: Object.fromEntries(porArte.map((a) => [a.arte, a.alumnos])),
      evaluacionesCompletadas: completadas.total,
      avancesDeGrado: avances.total,
      // Tasa de avance: avances del período sobre matrículas activas.
      tasaAvance: matriculas ? Math.round((100 * avances.total) / matriculas) : 0,
      totales: {
        usuarios: await db.$count(
          clubMembers,
          and(eq(clubMembers.clubId, club.id), eq(clubMembers.isActive, true)),
        ),
        matriculas,
        contenidos: await db.$count(
          contents,
          and(eq(contents.clubId, club.id), eq(contents.isDeleted, false)),
        ),
        evaluaciones: await db.$count(
          evaluations,
          and(eq(evaluations.clubId, club.id), eq(evaluations.isDeleted, false)),
        ),
      },
    };
  });
}
