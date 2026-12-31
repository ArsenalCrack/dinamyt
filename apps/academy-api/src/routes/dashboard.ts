import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import {
  academyUsers,
  announcements,
  attempts,
  clubMembers,
  contents,
  contentViews,
  enrollments,
  evaluations,
  figureAttempts,
  referenceFigures,
} from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { artesDelMaestro } from '../lib/users';
import { matriculasDe } from '../lib/enrollments';
import { loDelArte } from '../lib/publicar';

/**
 * Bandeja de pendientes por rol:
 * - Estudiante: tareas/cuestionarios sin entregar (con vencimiento), material
 *   sin ver, intentos en revisión y anuncios recientes.
 * - Maestro/admin: intentos por calificar en sus artes, tareas próximas a
 *   vencer, figuras recientes y alumnos a los que nadie les ha puesto arte.
 */
export async function dashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard', { preHandler: requireAcademy() }, async (req) => {
    const db = req.server.db;
    const { club, rol, sub } = req.academy!;
    const ahora = new Date();

    if (rol === 'student') {
      const pendientes: unknown[] = [];
      const enRevision: unknown[] = [];
      let materialSinVer = 0;
      const anuncios: unknown[] = [];

      const entrena = await matriculasDe(db, club.id, sub);
      for (const { arte, accesibles } of entrena) {
        // Evaluaciones disponibles aún no agotadas.
        const evals = await db
          .select()
          .from(evaluations)
          .where(loDelArte(evaluations, club.id, arte.id, accesibles))
          .orderBy(asc(evaluations.dueAt));
        const misIntentos = await db
          .select()
          .from(attempts)
          .where(
            and(
              eq(attempts.studentUserId, sub),
              inArray(attempts.evaluationId, evals.map((e) => e.id)),
            ),
          );
        for (const e of evals) {
          const propios = misIntentos.filter((a) => a.evaluationId === e.id);
          if (propios.some((a) => a.status === 'ENVIADO')) {
            enRevision.push({ id: e.id, title: e.title, kind: e.kind, arte: arte.name });
            continue;
          }
          const disponible = !e.availableFrom || new Date(e.availableFrom) <= ahora;
          const vencida = !!e.dueAt && new Date(e.dueAt) < ahora;
          if (disponible && propios.length < e.maxAttempts && !vencida) {
            pendientes.push({
              id: e.id,
              title: e.title,
              kind: e.kind,
              dueAt: e.dueAt,
              arte: arte.name,
              grado: accesibles.find((g) => g.id === e.gradeId)?.name ?? null,
            });
          }
        }

        // Material de su cinturón sin ver.
        const sinVer = await db
          .select({ id: contents.id })
          .from(contents)
          .leftJoin(
            contentViews,
            and(eq(contentViews.contentId, contents.id), eq(contentViews.studentUserId, sub)),
          )
          .where(
            and(
              loDelArte(contents, club.id, arte.id, accesibles.slice(-1)),
              isNull(contentViews.id),
            ),
          );
        materialSinVer += sinVer.length;

        // Anuncios visibles.
        const avisos = await db
          .select()
          .from(announcements)
          .where(loDelArte(announcements, club.id, arte.id, accesibles))
          .orderBy(desc(announcements.createdAt))
          .limit(5);
        anuncios.push(...avisos.map((a) => ({ ...a, arte: arte.name })));
      }

      // Figuras propias recién analizadas.
      const figuras = await db
        .select({
          id: figureAttempts.id,
          status: figureAttempts.status,
          score: figureAttempts.score,
          createdAt: figureAttempts.createdAt,
          nombre: referenceFigures.name,
        })
        .from(figureAttempts)
        .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
        .where(and(eq(referenceFigures.clubId, club.id), eq(figureAttempts.studentUserId, sub)))
        .orderBy(desc(figureAttempts.createdAt))
        .limit(5);

      return {
        rol,
        /** Sin arte no ve nada todavía: se la tiene que poner su maestro. */
        sinArte: entrena.length === 0,
        pendientes,
        enRevision,
        materialSinVer,
        anuncios,
        figuras,
      };
    }

    const arteIds = (await artesDelMaestro(db, req.academy!)).map((a) => a.id);
    const evaluacionesSuyas = and(
      eq(evaluations.clubId, club.id),
      inArray(evaluations.martialArtId, arteIds),
    );

    const porCalificar = await db
      .select({
        attemptId: attempts.id,
        submittedAt: attempts.submittedAt,
        evaluacion: evaluations.title,
        kind: evaluations.kind,
        martialArtId: evaluations.martialArtId,
        estudiante: academyUsers.fullName,
        email: academyUsers.email,
        avatarUrl: academyUsers.avatarUrl,
      })
      .from(attempts)
      .innerJoin(evaluations, eq(evaluations.id, attempts.evaluationId))
      .leftJoin(academyUsers, eq(academyUsers.ecosystemUserId, attempts.studentUserId))
      .where(and(evaluacionesSuyas, eq(attempts.status, 'ENVIADO')))
      .orderBy(asc(attempts.submittedAt));

    const proximasAVencer = await db
      .select()
      .from(evaluations)
      .where(
        and(evaluacionesSuyas, eq(evaluations.isDeleted, false), gt(evaluations.dueAt, ahora)),
      )
      .orderBy(asc(evaluations.dueAt))
      .limit(8);

    const figuras = await db
      .select({
        id: figureAttempts.id,
        status: figureAttempts.status,
        score: figureAttempts.score,
        createdAt: figureAttempts.createdAt,
        nombre: referenceFigures.name,
        estudiante: academyUsers.fullName,
      })
      .from(figureAttempts)
      .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
      .leftJoin(academyUsers, eq(academyUsers.ecosystemUserId, figureAttempts.studentUserId))
      .where(
        and(
          eq(referenceFigures.clubId, club.id),
          inArray(referenceFigures.martialArtId, arteIds),
        ),
      )
      .orderBy(desc(figureAttempts.createdAt))
      .limit(8);

    const alumnosSinArte = await db
      .select({ id: clubMembers.id })
      .from(clubMembers)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.clubId, clubMembers.clubId),
          eq(enrollments.studentUserId, clubMembers.userId),
          eq(enrollments.isActive, true),
        ),
      )
      .where(
        and(
          eq(clubMembers.clubId, club.id),
          eq(clubMembers.isActive, true),
          eq(clubMembers.role, 'student'),
          isNull(enrollments.id),
        ),
      );

    return {
      rol,
      porCalificar,
      proximasAVencer,
      figuras,
      alumnosSinArte: alumnosSinArte.length,
    };
  });
}
