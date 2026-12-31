'use client';

import { leerPase, obtenerToken } from './sesion';

/**
 * El club abierto. La API contesta por uno cada vez: el que diga la cabecera
 * que pone `lib/api.ts`, o el principal de la persona si no va ninguno.
 *
 * Es de la pestaña, y sigue siéndolo al recargarla: si en la de al lado se abre
 * otro club, esta sigue publicando en el que se ve arriba. El último elegido
 * queda además en el equipo, para la próxima que se abra. Los dos van por
 * persona: en un equipo compartido, nadie abre el de otra.
 */
function clave(): string | null {
  const pase = obtenerToken();
  const sub = pase && leerPase(pase)?.sub;
  return sub ? `academy_club_${sub}` : null;
}

export function clubAbierto(): string | null {
  const suya = clave();
  return suya && (sessionStorage.getItem(suya) ?? localStorage.getItem(suya));
}

/** Deja la pestaña en este club, sin recordarlo para otro día. */
export function fijarClub(club: string) {
  const suya = clave();
  if (suya) sessionStorage.setItem(suya, club);
}

/** Cambia de club. Recarga: todo lo que hay en pantalla era del otro. */
export function abrirClub(club: string, ruta = '/tablero') {
  const suya = clave();
  if (suya) localStorage.setItem(suya, club);
  fijarClub(club);
  window.location.assign(ruta);
}

export function olvidarClub() {
  const suya = clave();
  if (!suya) return;
  sessionStorage.removeItem(suya);
  localStorage.removeItem(suya);
}
