'use client';

import { useState } from 'react';
import { suCinturon } from '@dinamyt/shared';
import api from './api';
import type { GradoCatalogo } from './catalogo';

type Pintura = Pick<GradoCatalogo, 'color' | 'secondaryColor' | 'pattern'>;

/** Un arte que se enseña en los clubes de una persona. Dos clubes, dos listas. */
export interface ArteDePersona {
  /** Con él se guarda en `user_disciplines`. */
  slug: string;
  name: string;
  /** Vacío: ninguno de sus clubes usa cinturones en este arte. */
  lists: { id: string; name: string; grades: (Pintura & { id: string; name: string })[] }[];
}

/** Un arte que entrena, con el cinturón que tiene y desde cuándo. */
export interface DisciplinaDePersona {
  id: string;
  /** El `slug` del arte. */
  discipline: string;
  artName: string | null;
  gradeId: string | null;
  /** El nombre del cinturón cuando se lo dieron. */
  currentGrade: string | null;
  since: string | null;
}

/** Lo que trae el perfil de una persona sobre sus artes. */
export interface ArtesDePersona {
  id: string;
  arts: ArteDePersona[];
  disciplines: DisciplinaDePersona[];
}

/** Lo que se elige en el desplegable, además de un cinturón por su id. */
export const SIN_CINTURON = '';
export const NO_LO_ENTRENA = 'no-lo-entrena';
/** El que ya tiene, cuando la lista del club ya no lo trae. */
export const EL_QUE_TIENE = 'el-que-tiene';

interface Eleccion {
  grado: string;
  desde: string;
}

/** Lo que hay guardado de una persona en un arte, como se ve en el formulario. */
function loGuardado(
  arte: ArteDePersona,
  suya: DisciplinaDePersona | undefined,
  varias: boolean,
): Eleccion {
  const desde = suya?.since?.slice(0, 10) ?? '';
  if (!suya) return { grado: varias ? NO_LO_ENTRENA : SIN_CINTURON, desde };
  if (!suya.currentGrade) return { grado: SIN_CINTURON, desde };
  const grados = arte.lists.flatMap((l) => l.grades);
  const elSuyo = suCinturon(grados, suya.gradeId, suya.currentGrade);
  return { grado: elSuyo?.id ?? EL_QUE_TIENE, desde };
}

/**
 * El cinturón y la antigüedad de una persona en cada arte de sus clubes.
 *
 * Se guardan aparte del perfil, y solo lo que cambió: son otra tabla y otra
 * petición, y los pone quien gestiona el club.
 */
export function useCinturones(persona: ArtesDePersona | null) {
  const [cambios, setCambios] = useState<Record<string, Partial<Eleccion>>>({});
  const varias = (persona?.arts.length ?? 0) > 1;
  const artes = (persona?.arts ?? []).map((arte) => {
    const suya = persona?.disciplines.find((d) => d.discipline === arte.slug);
    const antes = loGuardado(arte, suya, varias);
    return { arte, suya, antes, ahora: { ...antes, ...cambios[arte.slug] } };
  });

  function cambiar(slug: string, cambio: Partial<Eleccion>) {
    setCambios((antes) => ({ ...antes, [slug]: { ...antes[slug], ...cambio } }));
  }

  async function guardar() {
    if (!persona) return;
    const ruta = `/users/${persona.id}/disciplines`;
    // De uno en uno: cada cambio viaja a Membresías, y tiene que llegar el último.
    for (const { arte, suya, antes, ahora } of artes) {
      if (ahora.grado === NO_LO_ENTRENA) {
        if (suya) await api.delete(`${ruta}/${encodeURIComponent(arte.slug)}`);
        continue;
      }
      const cambio = {
        ...(ahora.grado !== antes.grado && { gradeId: ahora.grado || null }),
        ...(ahora.desde !== antes.desde && { since: ahora.desde || null }),
      };
      if (Object.keys(cambio).length) await api.put(ruta, { discipline: arte.slug, ...cambio });
    }
    setCambios({});
  }

  return { artes, varias, cambiar, guardar };
}
