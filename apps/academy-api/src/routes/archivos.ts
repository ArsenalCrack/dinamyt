import { mkdirSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { config } from '../config';
import { deQuienEs, exigirVerlo } from '../lib/archivos';
import { Rechazo } from '../lib/rechazo';
import { abrirClub, porSuLlave } from '../plugins/auth';

/**
 * Los archivos del almacén: videos y láminas del programa, tareas, certificados y
 * figuras. Cada uno se le abre a quien ve aquello de lo que es.
 */
export async function archivosRoutes(app: FastifyInstance) {
  mkdirSync(config.uploadsDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: config.uploadsDir,
    serve: false,
    cacheControl: false,
  });

  // En todas las respuestas, también en un «no»: Cloudflare guarda por su cuenta
  // lo que acaba en `.png`, `.pdf` o `.mp4`, y se lo daría al siguiente. Lo demás
  // los sirve como datos inertes: si algo malicioso burlara la revisión de la
  // subida, el navegador no lo ejecutaría.
  app.addHook('onRequest', async (_req, reply) => {
    reply.headers({
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-site',
    });
  });

  // Abierto en una pestaña, el «no» lo lee una persona. Sin sesión, a entrar.
  app.setErrorHandler((err, req, reply) => {
    if (!(err instanceof Rechazo) || !req.headers.accept?.includes('text/html')) throw err;
    if (err.status === 401)
      return reply.redirect(
        `${config.webUrl}/login?motivo=${encodeURIComponent(err.message)}`,
      );
    return reply.code(err.status).type('text/plain; charset=utf-8').send(err.message);
  });

  app.get('/files/*', async (req, reply) => {
    const { db } = req.server;
    const ruta = (req.params as { '*': string })['*'];
    const sesion = await porSuLlave(req);
    const de = await deQuienEs(db, ruta);
    if (!de) throw new Rechazo(404, 'Ese archivo no existe, o ya se borró.');
    await exigirVerlo(db, await abrirClub(req.server, de.clubId, sesion), de);
    // Con esa cabecera Safari deja un PDF en blanco, y dentro de un PDF nada se
    // ejecuta como página nuestra.
    if (ruta.endsWith('.pdf')) reply.removeHeader('Content-Security-Policy');
    return reply.sendFile(ruta);
  });

  // Quien sale de Academy la devuelve: sin esto, sus archivos se abrirían en ese
  // equipo hasta que el portal diera la sesión por cerrada.
  app.delete('/llave', async (req) => {
    req.server.llaves.quitar(req);
    return { ok: true };
  });
}
