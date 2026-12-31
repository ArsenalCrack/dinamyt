'use client';

import { leerPase, obtenerToken, type Rol } from './api';
import type { ClaveTexto } from './i18n';

/** Lo que dice el pase: para pintar antes de que conteste la API, que es quien
 *  comprueba la firma. */
export interface Sesion {
  sub: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
}

export function getSesion(): Sesion | null {
  const pase = obtenerToken();
  const p = pase && leerPase(pase);
  if (!p) return null;
  return {
    sub: p.sub ?? '',
    email: p.email ?? '',
    fullName: p.fullName ?? '',
    isSuperAdmin: p.is_super_admin === true,
  };
}

/** De quién es cada pantalla. Las que no están aquí son de todos. */
const DE_QUIEN: Record<string, Rol[]> = {
  admin: ['admin'],
  maestro: ['teacher', 'admin'],
  notas: ['student'],
  progreso: ['student'],
};
export const leToca = (ruta: string, rol: Rol): boolean =>
  DE_QUIEN[ruta.split('/')[1]]?.includes(rol) ?? true;

/** Cómo se llama su papel, para `t()`. */
export function claveDelRol(rol: Rol | null, superAdmin = false): ClaveTexto {
  if (superAdmin) return 'rol.superAdmin';
  return rol ? `rol.${rol}` : 'rol.ninguno';
}
