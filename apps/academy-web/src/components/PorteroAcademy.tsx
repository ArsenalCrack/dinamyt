'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AcademyCerrada } from '@/components/AcademyCerrada';
import { NavBar } from '@/components/NavBar';
import {
  EVENTO_CERRADA,
  getMeAPI,
  obtenerToken,
  type AvisoCerrada,
  type Me,
} from '@/lib/api';
import { fijarClub } from '@/lib/club';
import { useI18n } from '@/lib/i18n';
import { leToca } from '@/lib/session';

const Yo = createContext<Me | null>(null);

/** Quién es esta persona en el club abierto. */
export function useYo(): Me {
  const yo = useContext(Yo);
  if (!yo) throw new Error('useYo va dentro de <PorteroAcademy>.');
  return yo;
}

/** Las que se ven sin haber entrado. */
const PUBLICAS = ['/', '/login'];

/**
 * La puerta de Academy: nadie pasa sin sesión, y ninguna pantalla se pinta
 * hasta saber quién es la persona, en qué club está y si le toca verla.
 *
 * Lo vuelve a preguntar en cada pantalla, así que un papel que cambia en el
 * portal se nota al navegar, sin volver a entrar.
 */
export function PorteroAcademy({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const ruta = usePathname();
  const [yo, setYo] = useState<Me | null>(null);
  const [cerrada, setCerrada] = useState<AvisoCerrada | null>(null);
  const publica = PUBLICAS.includes(ruta);
  const pasa = yo !== null && leToca(ruta, yo.rol);

  useEffect(() => {
    const alCerrar = (e: Event) => setCerrada((e as CustomEvent<AvisoCerrada>).detail);
    window.addEventListener(EVENTO_CERRADA, alCerrar);
    return () => window.removeEventListener(EVENTO_CERRADA, alCerrar);
  }, []);

  useEffect(() => {
    if (publica) {
      // Quien entre después puede ser otra persona.
      setYo(null);
      setCerrada(null);
      return;
    }
    if (!obtenerToken()) {
      router.replace('/login');
      return;
    }
    let vigente = true;
    getMeAPI().then(
      (me) => {
        if (!vigente) return;
        fijarClub(me.club.id);
        setYo(me);
        setCerrada(null);
      },
      () => {
        // Sin pase es que la sesión se cerró, y ya va camino del login.
        if (vigente && obtenerToken())
          setCerrada((motivo) => motivo ?? { motivo: 'SIN_RESPUESTA' });
      },
    );
    return () => {
      vigente = false;
    };
  }, [ruta, publica, router]);

  useEffect(() => {
    if (yo && !pasa) router.replace('/tablero');
  }, [yo, pasa, router]);

  if (publica) return <>{children}</>;
  // Con la aplicación ya abierta, un tropiezo de la red no la quita de delante.
  if (cerrada && !(yo && cerrada.motivo === 'SIN_RESPUESTA'))
    return <AcademyCerrada {...cerrada} />;
  return (
    <>
      <NavBar yo={yo} />
      {pasa ? (
        <Yo.Provider value={yo}>{children}</Yo.Provider>
      ) : (
        <main style={{ maxWidth: 900, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
          <p className="muted">{t('comun.cargando')}</p>
        </main>
      )}
    </>
  );
}
