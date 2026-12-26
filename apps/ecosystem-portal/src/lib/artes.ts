import { useEffect, useState } from 'react';

/** Un arte marcial, para la portada: su nombre y si Campeonatos tiene su reglamento. */
export interface ArtePortada {
  name: string;
  competitionEnabled: boolean;
}

/**
 * Lo que va escrito en el HTML de la portada: lo que leen los buscadores y lo
 * que se ve mientras contesta el catálogo, o si no contesta.
 *
 * Quien manda es el catálogo (`GET /catalog/arts`): un arte nuevo sale solo, y
 * esta lista únicamente ahorra la espera.
 */
const DE_ENTRADA: readonly ArtePortada[] = [
  { name: 'Hapkido', competitionEnabled: true },
  { name: 'Taekwondo', competitionEnabled: false },
  { name: 'Kickboxing', competitionEnabled: false },
  { name: 'Karate', competitionEnabled: false },
  { name: 'Judo', competitionEnabled: false },
];

/** Una petición por visita, aunque la usen las insignias y la nota del torneo. */
let peticion: Promise<ArtePortada[]> | null = null;

async function obtenerArtes(): Promise<ArtePortada[]> {
  const origen = process.env.NEXT_PUBLIC_ECOSYSTEM_API_URL || 'http://localhost:3001';
  // Sin sesión: una visita pública no necesita renovar ni mandar su pase.
  const respuesta = await fetch(`${origen}/catalog/arts`);
  if (!respuesta.ok) throw new Error('No se pudo leer el catálogo de artes.');
  return (await respuesta.json()) as ArtePortada[];
}

export function useArtes(): readonly ArtePortada[] {
  const [artes, setArtes] = useState(DE_ENTRADA);
  useEffect(() => {
    let sigueAqui = true;
    peticion ??= obtenerArtes();
    peticion
      .then((delCatalogo) => {
        if (sigueAqui && delCatalogo.length) setArtes(delCatalogo);
      })
      // Sin API, la portada se queda con lo que ya decía.
      .catch(() => {});
    return () => {
      sigueAqui = false;
    };
  }, []);
  return artes;
}

/** «hapkido», «hapkido y taekwondo», «hapkido, taekwondo y karate»… */
export function enLista(nombres: string[], idioma: string): string {
  return new Intl.ListFormat(idioma, { type: 'conjunction' }).format(nombres);
}
