/** Las dos menciones de artes en la portada leen el mismo catálogo público. */
export interface ArtePortada {
  id: string;
  name: string;
  competitionEnabled: boolean;
}

export async function obtenerArtes(signal: AbortSignal): Promise<ArtePortada[]> {
  const origen = process.env.NEXT_PUBLIC_ECOSYSTEM_API_URL || 'http://localhost:3001';
  // Sin sesión: una visita pública no necesita renovar ni mandar su pase.
  const respuesta = await fetch(`${origen}/catalog/arts`, { signal });
  if (!respuesta.ok) throw new Error('No se pudo leer el catálogo de artes.');
  const datos: unknown = await respuesta.json();
  if (!Array.isArray(datos)) throw new Error('El catálogo de artes no tiene el formato esperado.');
  return datos.filter((arte): arte is ArtePortada =>
    !!arte && typeof arte === 'object' && typeof arte.id === 'string' &&
    typeof arte.name === 'string' && typeof arte.competitionEnabled === 'boolean',
  );
}

/** «hapkido», «hapkido y taekwondo», «hapkido, taekwondo y karate»… */
export function enLista(nombres: string[], idioma: string): string {
  return new Intl.ListFormat(idioma, { type: 'conjunction' }).format(nombres);
}
