import { and, asc, eq } from 'drizzle-orm';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CABECERA_CLUB, type AcademyRole, type JwtPayload } from '@dinamyt/shared';
import { clubMembers, clubs, type Db } from '@dinamyt/academy-db';
import { registrarIngreso } from '../lib/activity';
import { esUuid } from '../lib/enrollments';
import { PortalNoResponde } from '../lib/portal';
import { Rechazo } from '../lib/rechazo';
import { sincronizarUsuarioLocal, type EnAcademy, type Quien } from '../lib/users';

/**
 * Verificador por defecto: descarga y cachea el JWKS del ecosystem y valida la
 * firma RS256 del token (RF-ACA-01). Academy NUNCA emite tokens.
 */
export function createRemoteVerifier(jwksUrl: string) {
  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return async (token: string): Promise<JwtPayload> => {
    const { payload } = await jwtVerify(token, jwks, { algorithms: ['RS256'] });
    return payload as unknown as JwtPayload;
  };
}

/** Lo que un club le abre a quien pregunta. */
type Abierto = Pick<EnAcademy, 'club' | 'rol' | 'puedeAscender'>;

/** Un pase que vale y cuyo plan trae Academy. El super admin pasa siempre. */
async function comprobar(server: FastifyInstance, token: string): Promise<JwtPayload> {
  const pase = await server.verifyToken(token).catch(() => {
    throw new Rechazo(401, 'Tu sesión venció. Vuelve a entrar.');
  });
  if (!pase.is_super_admin && !pase.app_scopes?.includes('academy'))
    throw new Rechazo(403, 'Tu plan no incluye DINAMYT Academy.', { code: 'SIN_PLAN' });
  return pase;
}

/**
 * Los clubes que esta petición puede intentar abrir, por orden. El que pide la
 * web, y ninguno más; sin pedir, los del pase, con el principal delante. El super
 * admin abre cualquiera.
 */
async function porAbrir(db: Db, pase: JwtPayload, pedido: unknown): Promise<string[]> {
  const suyos = (pase.academy_clubs ?? []).map((c) => c.id);
  if (typeof pedido === 'string' && pedido !== '') {
    if (suyos.includes(pedido) || (pase.is_super_admin && esUuid(pedido))) return [pedido];
    throw new Rechazo(403, 'Ese club ya no te abre DINAMYT Academy.', { code: 'CLUB_AJENO' });
  }
  if (suyos.length > 0) {
    const principal = suyos.filter((id) => id === pase.org_id);
    return [...principal, ...suyos.filter((id) => id !== pase.org_id)];
  }
  if (!pase.is_super_admin)
    throw new Rechazo(
      403,
      'Ninguno de tus clubes te da un papel en DINAMYT Academy. ' +
        'Pídele a tu maestro que te ponga como alumno en el portal.',
      { code: 'SIN_CLUB' },
    );
  const todos = await db.select({ id: clubs.id }).from(clubs).orderBy(asc(clubs.name));
  if (todos.length === 0)
    throw new Rechazo(
      403,
      'Todavía no hay ningún club en Academy. Cada uno aparece cuando entra alguien de él.',
      { code: 'SIN_CLUBES' },
    );
  return todos.map((c) => c.id);
}

/**
 * Abre un club: pone al día su copia con el portal, que es quien dice si la
 * persona sigue en él y qué es. Si no se le abre, lanza el porqué.
 */
async function abrir(
  { clubes, db }: FastifyInstance,
  clubId: string,
  pase: JwtPayload,
  token: string,
): Promise<Abierto> {
  const delPortal = await clubes.alDia(clubId, pase, token);
  if (delPortal && !delPortal.entra) {
    if (delPortal.status === 401) throw new Rechazo(401, delPortal.motivo);
    throw new Rechazo(403, delPortal.motivo, { code: 'CLUB_AJENO' });
  }

  const [fila] = await db
    .select({ club: clubs, miembro: clubMembers })
    .from(clubs)
    .leftJoin(
      clubMembers,
      and(eq(clubMembers.clubId, clubs.id), eq(clubMembers.userId, pase.sub)),
    )
    .where(eq(clubs.id, clubId));
  // Con el portal caído vale lo último que dijo de esta persona.
  const rol =
    delPortal?.rol ??
    (pase.is_super_admin ? 'admin' : fila?.miembro?.isActive && fila.miembro.role);
  if (!fila || !rol) throw new PortalNoResponde();

  const { id, name, logoUrl } = fila.club;
  if (fila.miembro?.suspended && !pase.is_super_admin)
    throw new Rechazo(
      403,
      `Tu acceso a Academy en ${name} está suspendido. Habla con tu club.`,
      { code: 'SUSPENDIDO', club: name },
    );
  return {
    club: { id, name, logoUrl },
    rol,
    // Sin respuesta del portal no se sabe: si lo intenta, contestará él.
    puedeAscender: delPortal?.puedeAscender ?? rol !== 'student',
  };
}

/** El primero que se le abra. Si no es ninguno, vale el porqué del primero. */
async function elPrimeroQueAbra(
  server: FastifyInstance,
  candidatos: string[],
  pase: JwtPayload,
  token: string,
): Promise<Abierto> {
  let porque: unknown;
  for (const clubId of candidatos) {
    try {
      return await abrir(server, clubId, pase, token);
    } catch (e) {
      // Con la sesión cerrada no abre ninguno, y un fallo nuestro no es un «no».
      if (!(e instanceof Rechazo) || e.status === 401) throw e;
      porque ??= e;
    }
  }
  throw porque;
}

/**
 * La puerta de Academy (RF-ACA-01..03, 26):
 * 1. Exige un token válido con el scope `academy`. El super admin pasa siempre.
 * 2. Abre el club que pide la web o, sin pedir ninguno, el primero que se le abra.
 * 3. Si se pasan `roles`, exige uno de ellos.
 * En éxito inyecta `req.user` (payload) y `req.academy` (quién y desde dónde), y
 * le da la llave de los archivos.
 */
export function requireAcademy(roles?: AcademyRole[]) {
  return async function (req: FastifyRequest, reply: FastifyReply) {
    const { server, headers } = req;
    if (!headers.authorization?.startsWith('Bearer '))
      throw new Rechazo(401, 'Token de autenticación requerido.');
    const token = headers.authorization.slice(7);
    const pase = await comprobar(server, token);

    const candidatos = await porAbrir(server.db, pase, headers[CABECERA_CLUB]);
    const abierto = await elPrimeroQueAbra(server, candidatos, pase, token);
    if (roles && !roles.includes(abierto.rol))
      throw new Rechazo(403, `Tu rol no permite esta acción (requiere: ${roles.join(', ')}).`);

    const usuario = await sincronizarUsuarioLocal(server.db, pase);
    // Bitácora: «entró a la plataforma» (una vez por sesión de ~30 min).
    await registrarIngreso(server.db, abierto.club.id, pase.sub);

    req.user = pase;
    req.academy = { ...abierto, sub: pase.sub, usuario, token };
    server.llaves.dar(req, reply, pase, token);
  };
}

/** Quién pide un archivo: el pase que guarda su llave (`lib/llaves.ts`). */
export async function porSuLlave(req: FastifyRequest) {
  const token = req.server.llaves.pase(req);
  if (!token) throw new Rechazo(401, 'Entra en Academy para abrir ese archivo.');
  return { token, pase: await comprobar(req.server, token) };
}

/** Le abre el club de un archivo, que no es siempre el que tiene abierto. */
export async function abrirClub(
  server: FastifyInstance,
  clubId: string,
  { pase, token }: { pase: JwtPayload; token: string },
): Promise<Quien> {
  if (!pase.is_super_admin && !pase.academy_clubs?.some((c) => c.id === clubId))
    throw new Rechazo(403, 'Ese archivo es de un club en el que no estás.');
  return { ...(await abrir(server, clubId, pase, token)), sub: pase.sub };
}
