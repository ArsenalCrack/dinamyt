import type { AcademyRole, JwtPayload } from '@dinamyt/shared';
import type { Db } from '@dinamyt/academy-db';
import { copiarClub } from './copiar-club';
import { PortalDijoQueNo, PortalNoResponde, type Portal } from './portal';

/** Cada cuánto se le vuelve a preguntar al portal por la misma sesión. */
const VALE_MS = 60 * 1000;
/** Si no responde por un club, cuánto se espera para volver a intentarlo. */
const ESPERA_MS = 15 * 1000;

/** Lo que el portal dice de una persona en un club. */
export type EnElClub =
  | { entra: true; rol: AcademyRole; puedeAscender: boolean }
  | { entra: false; status: number; motivo: string };

export interface Clubes {
  /**
   * Pone al día la copia del club y dice qué es en él quien pregunta. `null`:
   * el portal no responde, y vale la copia que haya.
   */
  alDia(clubId: string, pase: JwtPayload, token: string): Promise<EnElClub | null>;
  /** Algo de ese club cambió en el portal: a la próxima se vuelve a preguntar. */
  olvidar(clubId: string): void;
}

export function crearClubes(db: Db, portal: Portal): Clubes {
  // Por sesión y no por persona: si se cierra una de sus dos sesiones, el «no»
  // del portal es para esa y no puede sacar también a la otra.
  const respuestas = new Map<string, { hasta: number; dijo: Promise<EnElClub | null> }>();
  const cambios = new Map<string, number>();
  // Por club: que falle uno no deja a los demás sin lo que cambie en el portal.
  const caidos = new Map<string, number>();

  async function preguntar(clubId: string, token: string): Promise<EnElClub | null> {
    const cambio = cambios.get(clubId);
    try {
      const datos = await portal.club(clubId, token);
      await copiarClub(db, datos, () => cambios.get(clubId) === cambio);
      return { entra: true, rol: datos.role, puedeAscender: datos.canPromote };
    } catch (e) {
      if (e instanceof PortalDijoQueNo)
        return { entra: false, status: e.status, motivo: e.message };
      if (!(e instanceof PortalNoResponde)) throw e;
      caidos.set(clubId, Date.now() + ESPERA_MS);
      return null;
    }
  }

  return {
    alDia(clubId, pase, token) {
      const clave = `${clubId}:${pase.jti ?? pase.sub}`;
      const ahora = Date.now();
      const previa = respuestas.get(clave);
      if (previa && previa.hasta > ahora) return previa.dijo;
      if ((caidos.get(clubId) ?? 0) > ahora) return Promise.resolve(null);

      if (respuestas.size > 1000)
        for (const [c, r] of respuestas) if (r.hasta <= ahora) respuestas.delete(c);
      const nueva = { hasta: ahora + VALE_MS, dijo: preguntar(clubId, token) };
      respuestas.set(clave, nueva);
      // Un fallo no se recuerda.
      const quitar = () => {
        if (respuestas.get(clave) === nueva) respuestas.delete(clave);
      };
      nueva.dijo.then((r) => r ?? quitar(), quitar);
      return nueva.dijo;
    },

    olvidar(clubId) {
      cambios.set(clubId, (cambios.get(clubId) ?? 0) + 1);
      for (const clave of respuestas.keys())
        if (clave.startsWith(`${clubId}:`)) respuestas.delete(clave);
    },
  };
}
