import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, getTableColumns, isNull, inArray } from 'drizzle-orm';
import { clubs, notifications } from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';

/** Campana de notificaciones in-app. */
export async function notificationsRoutes(app: FastifyInstance) {
  // Las de todos los clubes en los que sigue: con dos, no hay que abrir cada
  // uno para enterarse. De uno que dejó, no.
  const mias = (req: FastifyRequest) =>
    and(
      eq(notifications.userId, req.academy!.sub),
      inArray(notifications.clubId, [
        req.academy!.club.id,
        ...(req.user!.academy_clubs ?? []).map((c) => c.id),
      ]),
    );

  // ── GET /notifications — las mías (últimas 50) + contador de no leídas ────
  app.get('/notifications', { preHandler: requireAcademy() }, async (req) => {
    const db = req.server.db;
    const notificaciones = await db
      .select({ ...getTableColumns(notifications), clubName: clubs.name })
      .from(notifications)
      .innerJoin(clubs, eq(clubs.id, notifications.clubId))
      .where(mias(req))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    const noLeidas = await db.$count(
      notifications,
      and(mias(req), isNull(notifications.readAt)),
    );
    return { notificaciones, noLeidas };
  });

  // ── POST /notifications/read — marcar leídas (ids concretos o todas) ──────
  app.post('/notifications/read', { preHandler: requireAcademy() }, async (req) => {
    const { ids } = (req.body ?? {}) as { ids?: string[] };
    await req.server.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          mias(req),
          isNull(notifications.readAt),
          ids?.length ? inArray(notifications.id, ids) : undefined,
        ),
      );
    return { ok: true };
  });
}
