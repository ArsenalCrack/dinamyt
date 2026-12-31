import type { FastifyInstance } from 'fastify';
import { desc, eq, getTableColumns } from 'drizzle-orm';
import { announcements, grades } from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { destino, loVisible, publicadoParaEditar } from '../lib/publicar';
import { notificar, estudiantesDe } from '../lib/notify';

/** Anuncios del maestro por arte marcial (o grado concreto). */
export async function announcementsRoutes(app: FastifyInstance) {
  // ── GET /announcements?martialArtId= — según el rol ───────────────────────
  app.get('/announcements', { preHandler: requireAcademy() }, async (req) => {
    const { martialArtId } = req.query as { martialArtId?: string };
    const db = req.server.db;
    const { visible } = await loVisible(db, req.academy!, announcements, martialArtId);
    return db
      .select({ ...getTableColumns(announcements), gradoNombre: grades.name })
      .from(announcements)
      .leftJoin(grades, eq(grades.id, announcements.gradeId))
      .where(visible)
      .orderBy(desc(announcements.createdAt))
      .limit(50);
  });

  // ── POST /announcements — publicar (maestro del arte / admin) ─────────────
  app.post(
    '/announcements',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const body = req.body as {
        martialArtId: string;
        gradeId?: string | null;
        title: string;
        body?: string;
      };
      if (!body.title?.trim()) {
        return reply.code(422).send({ error: 'El anuncio necesita un título.' });
      }
      const db = req.server.db;
      const quien = req.academy!;
      const { arte, gradeId } = await destino(
        db,
        quien,
        body.martialArtId,
        body.gradeId ?? null,
      );
      const [anuncio] = await db
        .insert(announcements)
        .values({
          clubId: quien.club.id,
          martialArtId: arte.id,
          gradeId,
          title: body.title.trim(),
          body: body.body ?? null,
          createdByUserId: quien.sub,
          createdByName: quien.usuario.fullName,
        })
        .returning();

      // Aviso a los estudiantes del grado (o de toda el arte).
      const para = await estudiantesDe(db, quien.club.id, arte, gradeId);
      await notificar(db, quien.club.id, para, {
        type: 'anuncio',
        title: `📣 ${anuncio.title}`,
        body: anuncio.body,
        link: '/tablero',
      });
      return reply.code(201).send(anuncio);
    },
  );

  // ── DELETE /announcements/:id — soft delete ───────────────────────────────
  app.delete(
    '/announcements/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      await publicadoParaEditar(db, quien, announcements, id);
      await db
        .update(announcements)
        .set({ isDeleted: true })
        .where(eq(announcements.id, id));
      return { ok: true };
    },
  );
}
