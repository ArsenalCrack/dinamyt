import 'fastify';
import type { JwtPayload } from '@dinamyt/shared';
import type { Db } from '@dinamyt/academy-db';
import type { EnAcademy } from './lib/users';
import type { Clubes } from './lib/clubes';
import type { Llaves } from './lib/llaves';
import type { Portal } from './lib/portal';
import type { FigurasClient } from './lib/figuras-client';

declare module 'fastify' {
  interface FastifyInstance {
    /** Verifica un token del ecosystem (RS256) y devuelve su payload. */
    verifyToken: (token: string) => Promise<JwtPayload>;
    /** Conexión a la BD de Academy (inyectable para tests). */
    db: Db;
    /** El portal: quién es quién en cada club (inyectable para tests). */
    portal: Portal;
    /** La copia local de los clubes, al día con el portal. */
    clubes: Clubes;
    /** Las llaves con las que se piden los archivos. */
    llaves: Llaves;
    /** Cliente del microservicio de figuras (inyectable para tests). */
    figurasClient: FigurasClient;
  }
  interface FastifyRequest {
    /** Payload del token, presente tras pasar `requireAcademy`. */
    user?: JwtPayload;
    /** Quién pide y desde qué club, presente tras pasar `requireAcademy`. */
    academy?: EnAcademy;
  }
}
