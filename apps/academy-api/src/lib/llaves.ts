import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { JwtPayload } from '@dinamyt/shared';
import { config } from '../config';

const COOKIE = 'academy_archivos';
/** Una sin usar en este rato ya no abre: el pase que guarda dura menos. */
const OLVIDO_MS = 60 * 60 * 1000;

/**
 * La llave de los archivos: una cookie que recibe quien entra en Academy.
 *
 * Todo lo demás pide el pase en una cabecera, y ni `<img>` ni `<video>` ni un
 * enlace abierto en otra pestaña pueden mandarla. La cookie dice de qué sesión
 * son, y aquí está su último pase, que se comprueba como en cualquier petición:
 * al cerrar la sesión, la llave deja de abrir.
 *
 * El pase no va dentro: crece con los clubes, y el navegador tira sin avisar una
 * cookie de más de 4 KB. Vive en memoria; si la API se reinicia, la pone otra vez
 * la siguiente pantalla que se abra.
 */
export interface Llaves {
  /** Se la da a quien acaba de entrar, o le guarda el pase nuevo. */
  dar(req: FastifyRequest, reply: FastifyReply, pase: JwtPayload, token: string): void;
  /** El pase de la que trae una petición, si trae alguna de estas. */
  pase(req: FastifyRequest): string | undefined;
  /** Al salir: la que trae deja de abrir en el acto. */
  quitar(req: FastifyRequest): void;
}

const laQueTrae = ({ headers }: FastifyRequest) =>
  headers.cookie?.match(new RegExp(`(?:^|;) *${COOKIE}=([\\w-]+)`))?.[1];

export function crearLlaves(): Llaves {
  const secreto = randomBytes(32);
  const pases = new Map<string, { token: string; visto: number }>();
  const soloHttps = config.webUrl.startsWith('https:') ? '; Secure' : '';

  return {
    dar(req, reply, { jti, sub }, token) {
      // Una por sesión, aunque el pase se renueve.
      const llave = createHmac('sha256', secreto).update(jti ?? sub).digest('base64url');
      const ahora = Date.now();
      if (pases.size > 1000)
        for (const [l, p] of pases) if (p.visto + OLVIDO_MS < ahora) pases.delete(l);
      pases.set(llave, { token, visto: ahora });
      if (laQueTrae(req) !== llave)
        reply.header(
          'set-cookie',
          `${COOKIE}=${llave}; Path=/; HttpOnly; SameSite=Lax${soloHttps}`,
        );
    },

    pase: (req) => pases.get(laQueTrae(req) ?? '')?.token,

    quitar: (req) => void pases.delete(laQueTrae(req) ?? ''),
  };
}
