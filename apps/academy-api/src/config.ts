import * as dotenv from 'dotenv';
import { resolve } from 'node:path';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT ?? '3007', 10),
  /** JWKS del ecosystem para verificar la firma RS256 de los tokens. */
  ecosystemJwksUrl:
    process.env.ECOSYSTEM_JWKS_URL ?? 'http://localhost:3001/auth/jwks',
  /** API del ecosystem: el club, sus artes, su gente y sus cinturones. */
  ecosystemApiUrl: process.env.ECOSYSTEM_API_URL ?? 'http://localhost:3001',
  /** URL pública de academy-web: a su login vuelve quien abre un archivo sin entrar. */
  webUrl: process.env.ACADEMY_WEB_URL ?? 'http://localhost:3008',
  corsOrigins: (
    process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3008'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  /** Almacén local de archivos (videos de figuras, reportes). Servido en /files. */
  uploadsDir: resolve(
    process.env.ACADEMY_UPLOADS_DIR ?? resolve(process.cwd(), '../../.uploads/academy'),
  ),
  /** Microservicio Python de figuras (MediaPipe + DTW). */
  figurasServiceUrl: process.env.FIGURAS_SERVICE_URL ?? 'http://localhost:3009',
};
