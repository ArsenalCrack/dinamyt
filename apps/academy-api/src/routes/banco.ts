import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import {
  questionBank,
  gradeAdvancements,
  enrollments,
  martialArts,
  academyUsers,
  type Db,
} from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { exigirMaestroDe, type EnAcademy } from '../lib/users';
import { esUuid } from '../lib/enrollments';
import { Rechazo } from '../lib/rechazo';
import { borrarArchivoSubido, guardarArchivoSeguro } from '../lib/uploads';

/** Un ascenso dado en el club abierto. */
async function buscarAvance(db: Db, { club }: EnAcademy, id: string) {
  if (!esUuid(id)) throw new Rechazo(400, 'Id inválido.');
  const [fila] = await db
    .select({
      id: gradeAdvancements.id,
      fromGradeName: gradeAdvancements.fromGradeName,
      toGradeName: gradeAdvancements.toGradeName,
      approvedByName: gradeAdvancements.approvedByName,
      notes: gradeAdvancements.notes,
      certificateUrl: gradeAdvancements.certificateUrl,
      advancedAt: gradeAdvancements.advancedAt,
      studentUserId: enrollments.studentUserId,
      estudianteNombre: academyUsers.fullName,
      martialArtId: enrollments.martialArtId,
      arteNombre: martialArts.name,
    })
    .from(gradeAdvancements)
    .innerJoin(enrollments, eq(enrollments.id, gradeAdvancements.enrollmentId))
    .innerJoin(martialArts, eq(martialArts.id, enrollments.martialArtId))
    .leftJoin(academyUsers, eq(academyUsers.ecosystemUserId, enrollments.studentUserId))
    .where(and(eq(gradeAdvancements.id, id), eq(enrollments.clubId, club.id)));
  if (!fila) throw new Rechazo(404, 'Avance no encontrado.');
  return fila;
}

/**
 * Deja un archivo como el certificado de un ascenso y devuelve el de antes, que
 * hay que borrar: lleva el nombre de la persona, y si se queda sigue abriéndose
 * con su dirección. Con la fila bloqueada, de dos que lleguen a la vez no se
 * pierde ninguno.
 */
async function ponerCertificado(db: Db, id: string, rel: string): Promise<string | null> {
  const suyo = eq(gradeAdvancements.id, id);
  return db
    .transaction(async (tx) => {
      const [antes] = await tx
        .select({ certificado: gradeAdvancements.certificateUrl })
        .from(gradeAdvancements)
        .where(suyo)
        .for('update');
      if (!antes) throw new Rechazo(404, 'Avance no encontrado.');
      await tx.update(gradeAdvancements).set({ certificateUrl: rel }).where(suyo);
      return antes.certificado;
    })
    .catch(async (err) => {
      await borrarArchivoSubido(rel); // subido y sin apuntar: tampoco se queda
      throw err;
    });
}

/** Banco personal de preguntas del maestro + certificado de ascenso. */
export async function bancoRoutes(app: FastifyInstance) {
  // ── GET /banco?martialArtId= — mis preguntas guardadas ────────────────────
  app.get(
    '/banco',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { martialArtId } = req.query as { martialArtId?: string };
      const db = req.server.db;
      const { club, sub } = req.academy!;
      const arte = await exigirMaestroDe(db, req.academy!, martialArtId);
      return db
        .select()
        .from(questionBank)
        .where(
          and(
            eq(questionBank.clubId, club.id),
            eq(questionBank.teacherUserId, sub),
            eq(questionBank.martialArtId, arte.id),
            eq(questionBank.isDeleted, false),
          ),
        )
        .orderBy(desc(questionBank.createdAt))
        .limit(100);
    },
  );

  // ── POST /banco — guardar una pregunta como plantilla reutilizable ────────
  app.post(
    '/banco',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const body = req.body as {
        martialArtId: string;
        type: 'opcion_multiple' | 'evidencia';
        prompt: string;
        points?: number;
        opciones?: { text: string; isCorrect?: boolean }[];
        criterios?: { label: string; maxPoints?: number }[];
      };
      if (!body.prompt?.trim()) {
        return reply.code(422).send({ error: 'La pregunta necesita un enunciado.' });
      }
      if (!['opcion_multiple', 'evidencia'].includes(body.type)) {
        return reply.code(422).send({ error: 'Tipo de pregunta inválido.' });
      }
      const db = req.server.db;
      const { club, sub } = req.academy!;
      await exigirMaestroDe(db, req.academy!, body.martialArtId);
      const [fila] = await db
        .insert(questionBank)
        .values({
          clubId: club.id,
          teacherUserId: sub,
          martialArtId: body.martialArtId,
          type: body.type,
          prompt: body.prompt.trim(),
          points: Math.max(1, body.points ?? 1),
          opciones: body.opciones ?? null,
          criterios: body.criterios ?? null,
        })
        .returning();
      return reply.code(201).send(fila);
    },
  );

  // ── DELETE /banco/:id ──────────────────────────────────────────────────────
  app.delete(
    '/banco/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!esUuid(id)) return reply.code(400).send({ error: 'Id inválido.' });
      const { club, sub } = req.academy!;
      const filas = await req.server.db
        .update(questionBank)
        .set({ isDeleted: true })
        .where(
          and(
            eq(questionBank.id, id),
            eq(questionBank.clubId, club.id),
            eq(questionBank.teacherUserId, sub),
          ),
        )
        .returning();
      if (filas.length === 0) return reply.code(404).send({ error: 'No encontrada.' });
      return { ok: true };
    },
  );

  // ── GET /avances/:id — datos del certificado de ascenso ───────────────────
  // Lo ve el propio estudiante, el maestro del arte o el admin.
  app.get('/avances/:id', { preHandler: requireAcademy() }, async (req) => {
    const { id } = req.params as { id: string };
    const db = req.server.db;
    const quien = req.academy!;
    const avance = await buscarAvance(db, quien, id);
    if (avance.studentUserId !== quien.sub)
      await exigirMaestroDe(db, quien, avance.martialArtId);
    return { ...avance, club: quien.club };
  });

  // ── POST /avances/:id/certificado — subir certificado oficial (maestro) ────
  // El maestro sube un PDF o imagen como certificado oficial de ascenso.
  // Reemplaza cualquier certificado anterior para este avance.
  app.post(
    '/avances/:id/certificado',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      const avance = await buscarAvance(db, quien, id);
      await exigirMaestroDe(db, quien, avance.martialArtId);

      // Procesar el archivo (PDF o imagen).
      for await (const parte of req.parts()) {
        if (parte.type !== 'file') continue;
        const { rel } = await guardarArchivoSeguro(parte, 'certificados', [
          'documento',
          'imagen',
        ]);
        const anterior = await ponerCertificado(db, id, rel);
        if (anterior) await borrarArchivoSubido(anterior);
        return reply.code(200).send({ certificateUrl: rel });
      }
      return reply.code(422).send({ error: 'Adjunta un archivo PDF o imagen.' });
    },
  );
}
