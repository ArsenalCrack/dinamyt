import type { FastifyInstance } from 'fastify';
import { pendingUploads } from '@dinamyt/academy-db';
import { requireAcademy } from '../plugins/auth';
import { borrarArchivoSubido, guardarArchivoSeguro } from '../lib/uploads';

/** Subidas sueltas: la evidencia de una tarea (video, imagen o PDF) que el
 *  estudiante adjunta desde su equipo o celular. Devuelve la ruta relativa
 *  que luego viaja como `evidenceUrl` al entregar. Hasta entonces es suya y
 *  está pendiente (`lib/pendientes.ts`). */
export async function uploadsRoutes(app: FastifyInstance) {
  app.post(
    '/uploads/evidencia',
    { preHandler: requireAcademy(['student']) },
    async (req, reply) => {
      for await (const parte of req.parts()) {
        if (parte.type !== 'file') continue;
        const { rel } = await guardarArchivoSeguro(parte, 'evidencias', [
          'video',
          'imagen',
          'documento',
        ]);
        try {
          await req.server.db
            .insert(pendingUploads)
            .values({ path: rel, userId: req.academy!.sub });
        } catch (err) {
          await borrarArchivoSubido(rel);
          throw err;
        }
        return reply.code(201).send({ url: rel });
      }
      return reply.code(422).send({ error: 'Adjunta un archivo.' });
    },
  );
}
