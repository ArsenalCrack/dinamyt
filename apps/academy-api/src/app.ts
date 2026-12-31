import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { mkdirSync } from 'node:fs';
import type { JwtPayload } from '@dinamyt/shared';
import { db as defaultDb, type Db } from '@dinamyt/academy-db';
import { config } from './config';
import { createRemoteVerifier } from './plugins/auth';
import { createHttpFigurasClient, type FigurasClient } from './lib/figuras-client';
import { createHttpPortal, type Portal } from './lib/portal';
import { crearClubes } from './lib/clubes';
import { Rechazo } from './lib/rechazo';
import { healthRoutes } from './routes/health';
import { martialArtsRoutes } from './routes/martial-arts';
import { contentsRoutes } from './routes/contents';
import { evaluationsRoutes } from './routes/evaluations';
import { progressRoutes } from './routes/progress';
import { adminRoutes } from './routes/admin';
import { notificationsRoutes } from './routes/notifications';
import { announcementsRoutes } from './routes/announcements';
import { dashboardRoutes } from './routes/dashboard';
import { figurasRoutes } from './routes/figuras';
import { historialRoutes } from './routes/historial';
import { uploadsRoutes } from './routes/uploads';
import { bancoRoutes } from './routes/banco';
import { syncRoutes } from './routes/sync';

export interface BuildAppDeps {
  /** Verificador de tokens. Por defecto usa el JWKS remoto del ecosystem;
   *  en tests se inyecta uno local para no depender de la red. */
  verifyToken?: (token: string) => Promise<JwtPayload>;
  /** BD de Academy. Por defecto la conexión real; en tests se inyecta PGlite. */
  db?: Db;
  /** El portal, de donde salen los clubes y su gente; en tests se simula. */
  portal?: Portal;
  /** Cliente del microservicio de figuras; en tests se simula. */
  figurasClient?: FigurasClient;
}

export function buildApp(deps: BuildAppDeps = {}): FastifyInstance {
  // En producción los errores (p. ej. del análisis de figuras en segundo
  // plano) deben quedar en los logs de la plataforma; en tests, silencio.
  const app = Fastify({ logger: process.env.NODE_ENV === 'production' });

  app.decorate(
    'verifyToken',
    deps.verifyToken ?? createRemoteVerifier(config.ecosystemJwksUrl),
  );
  app.decorate('db', deps.db ?? defaultDb);
  app.decorate('portal', deps.portal ?? createHttpPortal(config.ecosystemApiUrl));
  app.decorate('clubes', crearClubes(app.db, app.portal));
  app.decorate(
    'figurasClient',
    deps.figurasClient ?? createHttpFigurasClient(config.figurasServiceUrl),
  );

  app.setErrorHandler<FastifyError | Rechazo>((err, req, reply) => {
    if (err instanceof Rechazo)
      return reply.code(err.status).send({ error: err.message, ...err.cierre });
    // Lo que rechaza Fastify: un cuerpo mal escrito, un archivo demasiado grande.
    if (err.statusCode && err.statusCode < 500) return reply.send(err);
    // El mensaje de un fallo trae la consulta con sus valores, que son datos de
    // otras personas. Va al registro, y a la pantalla no.
    req.log.error(err);
    return reply
      .code(500)
      .send({ error: 'Algo falló en Academy. Inténtalo de nuevo en un momento.' });
  });

  void app.register(cors, { origin: config.corsOrigins });
  // Videos de figuras: hasta 300 MB por archivo.
  void app.register(multipart, { limits: { fileSize: 300 * 1024 * 1024 } });
  // Archivos generados y subidos (videos, reportes, evidencias). Se sirven
  // como datos inertes: nosniff + CSP nula → aunque algo malicioso burlara la
  // validación de subida, el navegador jamás lo ejecutaría desde aquí.
  mkdirSync(config.uploadsDir, { recursive: true });
  void app.register(fastifyStatic, {
    root: config.uploadsDir,
    prefix: '/files/',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });

  void app.register(healthRoutes);
  void app.register(martialArtsRoutes);
  void app.register(contentsRoutes);
  void app.register(evaluationsRoutes);
  void app.register(progressRoutes);
  void app.register(adminRoutes);
  void app.register(notificationsRoutes);
  void app.register(announcementsRoutes);
  void app.register(dashboardRoutes);
  void app.register(figurasRoutes);
  void app.register(historialRoutes);
  void app.register(uploadsRoutes);
  void app.register(bancoRoutes);
  void app.register(syncRoutes);

  return app;
}
