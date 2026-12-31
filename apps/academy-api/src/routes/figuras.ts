import type { FastifyInstance, FastifyRequest } from 'fastify';
import { join } from 'node:path';
import { and, desc, eq, getTableColumns } from 'drizzle-orm';
import {
  referenceFigures,
  figureAttempts,
  grades,
  academyUsers,
} from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { exigirMaestroDe } from '../lib/users';
import { esUuid } from '../lib/enrollments';
import {
  destino,
  loVisible,
  publicadoParaEditar,
  publicadoParaVer,
  type Destino,
} from '../lib/publicar';
import { Rechazo } from '../lib/rechazo';
import { notificar } from '../lib/notify';
import { registrarActividad } from '../lib/activity';
import { guardarArchivoSeguro, borrarArchivoSubido } from '../lib/uploads';
import { config } from '../config';
import { carpetaResultados } from '../lib/rutas';

/** Lee un multipart: campos de texto + UN video validado por la capa de
 *  seguridad de subidas (extensión + firma + tamaño). Lanza ErrorSubida. */
async function recibirVideo(
  req: FastifyRequest,
  subcarpeta: string,
): Promise<{ campos: Record<string, string | undefined>; videoRel: string | null }> {
  const campos: Record<string, string | undefined> = {};
  let videoRel: string | null = null;
  for await (const parte of req.parts()) {
    if (parte.type === 'file') {
      const { rel } = await guardarArchivoSeguro(parte, subcarpeta, ['video']);
      videoRel = rel;
    } else {
      campos[parte.fieldname] = String(parte.value ?? '');
    }
  }
  return { campos, videoRel };
}

/** Figuras con visión por computador (módulo dinamyt-figuras). */
export async function figurasRoutes(app: FastifyInstance) {
  // ── POST /figuras/references — subir referencia (maestro, por grado) ──────
  app.post(
    '/figuras/references',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req, reply) => {
      const db = req.server.db;
      const quien = req.academy!;
      const { campos, videoRel } = await recibirVideo(req, 'figuras/referencias');
      if (!videoRel) {
        return reply.code(422).send({ error: 'Adjunta el video de la figura (mp4/webm).' });
      }
      const anglesRel = `${videoRel}.npz`;
      let para: Destino;
      let nombre: string | undefined;
      let detectionRate: number;
      try {
        nombre = campos.name?.trim();
        if (!nombre) throw new Rechazo(422, 'La figura necesita un nombre.');
        para = await destino(db, quien, campos.martialArtId, campos.gradeId);
        // Extraer pose/ángulos de la referencia (una sola vez, se reutilizan).
        const r = await req.server.figurasClient
          .extract(join(config.uploadsDir, videoRel), join(config.uploadsDir, anglesRel))
          .catch((err) => {
            req.log?.error?.(err);
            throw new Rechazo(
              502,
              'El servicio de figuras no pudo procesar el video de referencia. ¿Está corriendo academy-figuras (:3009)?',
            );
          });
        detectionRate = r.detectionRate;
      } catch (err) {
        // El video ya se guardó y no se va a usar: fuera del disco.
        await borrarArchivoSubido(videoRel);
        await borrarArchivoSubido(anglesRel);
        throw err;
      }

      const [figura] = await db
        .insert(referenceFigures)
        .values({
          clubId: quien.club.id,
          martialArtId: para.arte.id,
          gradeId: para.gradeId,
          name: nombre,
          description: campos.description || null,
          videoPath: videoRel,
          anglesPath: anglesRel,
          detectionRate: detectionRate.toFixed(1),
          uploadedByUserId: quien.sub,
        })
        .returning();
      return reply.code(201).send(figura);
    },
  );

  // ── GET /figuras/references?martialArtId= — catálogo según rol ────────────
  app.get('/figuras/references', { preHandler: requireAcademy() }, async (req) => {
    const { martialArtId } = req.query as { martialArtId?: string };
    const db = req.server.db;
    const { visible } = await loVisible(db, req.academy!, referenceFigures, martialArtId);
    return db
      .select({
        ...getTableColumns(referenceFigures),
        /** También si es de un cinturón que la lista del club ya no trae. */
        gradoNombre: grades.name,
      })
      .from(referenceFigures)
      .leftJoin(grades, eq(grades.id, referenceFigures.gradeId))
      .where(visible)
      .orderBy(desc(referenceFigures.createdAt));
  });

  // ── PATCH /figuras/references/:id — pasarla a otro cinturón ───────────────
  app.patch(
    '/figuras/references/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as { gradeId?: string | null };
      const db = req.server.db;
      const quien = req.academy!;
      const fig = await publicadoParaEditar(db, quien, referenceFigures, id);
      const { gradeId } = await destino(db, quien, fig.martialArtId, body.gradeId);
      const [figura] = await db
        .update(referenceFigures)
        .set({ gradeId })
        .where(eq(referenceFigures.id, id))
        .returning();
      return figura;
    },
  );

  // ── DELETE /figuras/references/:id — soft delete ──────────────────────────
  app.delete(
    '/figuras/references/:id',
    { preHandler: requireAcademy(['teacher', 'admin']) },
    async (req) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      const fig = await publicadoParaEditar(db, quien, referenceFigures, id);
      await db
        .update(referenceFigures)
        .set({ isDeleted: true })
        .where(eq(referenceFigures.id, id));
      // Si un análisis la está usando, acaba en error: la figura ya no existe.
      await borrarArchivoSubido(fig.videoPath);
      if (fig.anglesPath) await borrarArchivoSubido(fig.anglesPath);
      return { ok: true };
    },
  );

  // ── POST /figuras/references/:id/attempts — el estudiante sube su figura ──
  app.post(
    '/figuras/references/:id/attempts',
    { preHandler: requireAcademy(['student']) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const db = req.server.db;
      const quien = req.academy!;
      const { fila: fig, entrena } = await publicadoParaVer(db, quien, referenceFigures, id);

      const { videoRel } = await recibirVideo(req, 'figuras/intentos');
      if (!videoRel) {
        return reply.code(422).send({ error: 'Adjunta el video de tu ejecución (mp4/webm).' });
      }

      const [intento] = await db
        .insert(figureAttempts)
        .values({
          referenceFigureId: fig.id,
          studentUserId: quien.sub,
          videoPath: videoRel,
          gradeNameSnapshot: entrena?.matricula.beltName,
        })
        .returning();

      // Bitácora: figura enviada al análisis.
      await registrarActividad(db, {
        clubId: quien.club.id,
        userId: quien.sub,
        type: 'intento_figura',
        detail: `Envió su figura «${fig.name}» al análisis`,
        martialArtId: fig.martialArtId,
        refId: intento.id,
      });

      // Análisis en segundo plano: el estudiante consulta el estado por polling.
      const outDir = carpetaResultados(intento.id);
      void (async () => {
        try {
          const r = await req.server.figurasClient.compare({
            studentVideoPath: join(config.uploadsDir, videoRel),
            referenceVideoPath: join(config.uploadsDir, fig.videoPath),
            referenceAnglesPath: join(config.uploadsDir, fig.anglesPath ?? ''),
            outDir: join(config.uploadsDir, outDir),
            baseDir: config.uploadsDir,
          });
          await db
            .update(figureAttempts)
            .set({
              status: 'COMPLETADO',
              score: r.overallScore.toFixed(2),
              resultJson: r,
              reportImgPath: r.reportImg,
              annotatedVideoPath: r.annotatedVideo,
              completedAt: new Date(),
            })
            .where(eq(figureAttempts.id, intento.id));
          await notificar(db, quien.club.id, [intento.studentUserId], {
            type: 'figura_lista',
            title: `🥋 Tu figura «${fig.name}» fue analizada: ${Math.round(r.overallScore)}/100`,
            link: '/figuras',
          });
        } catch (err) {
          await db
            .update(figureAttempts)
            .set({
              status: 'ERROR',
              errorMsg: err instanceof Error ? err.message.slice(0, 500) : 'Error de análisis',
              completedAt: new Date(),
            })
            .where(eq(figureAttempts.id, intento.id));
        }
      })();

      return reply.code(201).send(intento);
    },
  );

  // ── GET /figuras/attempts/:id — resultado (dueño o maestro del arte) ──────
  app.get('/figuras/attempts/:id', { preHandler: requireAcademy() }, async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!esUuid(id)) return reply.code(400).send({ error: 'Id inválido.' });
    const db = req.server.db;
    const quien = req.academy!;
    const [fila] = await db
      .select({ intento: figureAttempts, figura: referenceFigures })
      .from(figureAttempts)
      .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
      .where(and(eq(figureAttempts.id, id), eq(referenceFigures.clubId, quien.club.id)));
    if (!fila) return reply.code(404).send({ error: 'Intento no encontrado.' });
    if (fila.intento.studentUserId !== quien.sub)
      await exigirMaestroDe(db, quien, fila.figura.martialArtId);
    return { ...fila.intento, figura: fila.figura };
  });

  // ── GET /figuras/attempts?martialArtId=|mine=1 — historial ────────────────
  app.get('/figuras/attempts', { preHandler: requireAcademy() }, async (req) => {
    const { martialArtId, mine } = req.query as { martialArtId?: string; mine?: string };
    const db = req.server.db;
    const quien = req.academy!;
    const delClub = eq(referenceFigures.clubId, quien.club.id);

    if (mine === '1' || quien.rol === 'student') {
      return db
        .select({
          id: figureAttempts.id,
          status: figureAttempts.status,
          score: figureAttempts.score,
          gradeNameSnapshot: figureAttempts.gradeNameSnapshot,
          createdAt: figureAttempts.createdAt,
          nombre: referenceFigures.name,
          referenceFigureId: figureAttempts.referenceFigureId,
        })
        .from(figureAttempts)
        .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
        .where(and(delClub, eq(figureAttempts.studentUserId, quien.sub)))
        .orderBy(desc(figureAttempts.createdAt))
        .limit(30);
    }

    const arte = await exigirMaestroDe(db, quien, martialArtId);
    return db
      .select({
        id: figureAttempts.id,
        status: figureAttempts.status,
        score: figureAttempts.score,
        gradeNameSnapshot: figureAttempts.gradeNameSnapshot,
        createdAt: figureAttempts.createdAt,
        nombre: referenceFigures.name,
        estudiante: academyUsers.fullName,
        email: academyUsers.email,
        avatarUrl: academyUsers.avatarUrl,
      })
      .from(figureAttempts)
      .innerJoin(referenceFigures, eq(referenceFigures.id, figureAttempts.referenceFigureId))
      .leftJoin(academyUsers, eq(academyUsers.ecosystemUserId, figureAttempts.studentUserId))
      .where(and(delClub, eq(referenceFigures.martialArtId, arte.id)))
      .orderBy(desc(figureAttempts.createdAt))
      .limit(50);
  });
}
