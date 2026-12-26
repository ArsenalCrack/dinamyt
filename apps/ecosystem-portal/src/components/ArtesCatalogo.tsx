'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { obtenerArtes, type ArtePortada } from '@/lib/artes';

const ArtesContext = createContext<ArtePortada[]>([]);

/** Una consulta por visita, compartida por las insignias y la nota del torneo. */
export function ArtesCatalogo({ children }: { children: ReactNode }) {
  const [artes, setArtes] = useState<ArtePortada[]>([]);
  useEffect(() => {
    const peticion = new AbortController();
    obtenerArtes(peticion.signal).then(setArtes).catch(() => {
      // El resto de la portada sigue disponible si la API está caída. No se
      // anuncia un reglamento deportivo a partir de una lista local obsoleta.
    });
    return () => peticion.abort();
  }, []);
  return <ArtesContext.Provider value={artes}>{children}</ArtesContext.Provider>;
}

export const useArtesCatalogo = () => useContext(ArtesContext);
