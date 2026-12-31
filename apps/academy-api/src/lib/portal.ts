import type { ClubParaAcademy } from '@dinamyt/shared';
import { Rechazo } from './rechazo';

/**
 * Lo que Academy le pide al portal, siempre con el pase de la persona: es el
 * portal quien decide qué puede ver y qué puede cambiar.
 */
export interface Portal {
  club(clubId: string, token: string): Promise<ClubParaAcademy>;
  /** Sin `gradeId`: entrena ese arte, y el cinturón que tenga no se toca. */
  ponerCinturon(
    cinturon: { userId: string; art: string; gradeId?: string },
    token: string,
  ): Promise<void>;
}

/** El portal dijo que no. Su mensaje es para la persona: se enseña tal cual. */
export class PortalDijoQueNo extends Rechazo {}

/** El portal no contestó, o contestó que ahora no puede. */
export class PortalNoResponde extends Rechazo {
  constructor() {
    super(503, 'El portal de DINAMYT no responde. Inténtalo de nuevo en un momento.');
  }
}

/** Los dos corren en la misma máquina: si tarda más, no va a contestar. */
const TOPE_MS = 5000;

export function createHttpPortal(baseUrl: string): Portal {
  async function pedir(ruta: string, token: string, cuerpo?: object): Promise<unknown> {
    const res = await fetch(`${baseUrl}${ruta}`, {
      method: cuerpo ? 'PUT' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(cuerpo && { 'Content-Type': 'application/json' }),
      },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(TOPE_MS),
    }).catch(() => null);
    if (!res || res.status === 429 || res.status >= 500) throw new PortalNoResponde();

    const datos = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    if (!res.ok) {
      const mensaje = [datos?.message ?? 'El portal no lo permite.'].flat().join(' ');
      throw new PortalDijoQueNo(res.status, mensaje);
    }
    if (!datos) throw new PortalNoResponde();
    return datos;
  }

  return {
    club: (clubId, token) =>
      pedir(`/academy/clubs/${clubId}`, token) as Promise<ClubParaAcademy>,
    async ponerCinturon({ userId, art, ...cinturon }, token) {
      await pedir(`/users/${userId}/disciplines`, token, { discipline: art, ...cinturon });
    },
  };
}
