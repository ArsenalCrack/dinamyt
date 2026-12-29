'use client';

import type { CSSProperties } from 'react';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

const PORTAL_URL = process.env.NEXT_PUBLIC_ECOSYSTEM_PORTAL_URL || '';

/**
 * El símbolo de encendido de «Salir», dibujado en vez de escrito.
 *
 * Antes era el carácter ⏻ (U+23FB). No es un emoji: es un símbolo técnico que
 * casi ninguna fuente de Android trae, así que en el Chrome del celular el
 * botón salía con un hueco —o con el cuadrito de «glifo que no tengo»— delante
 * del texto. Un SVG se ve igual en todos lados y hereda el color del botón,
 * que en este caso es el rojo de acción destructiva.
 */
function IconoSalir() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 2.8v9.4" />
      <path d="M6.3 6.3a8 8 0 1 0 11.4 0" />
    </svg>
  );
}

/**
 * «Salir», el mismo en el menú de la cuenta (`NavBar`) y en la pantalla de
 * pausa (`PorteroPlan`), que tapa la barra y tiene que ofrecer su propia salida.
 */
export function BotonSalir({ style }: { style?: CSSProperties }) {
  const { t } = useI18n();
  const { logout } = useAuth();

  /**
   * Salir de verdad, de una sola vez, y de las DOS sesiones.
   *
   * Se espera al logout antes de navegar: la cookie de sesión la borra el
   * servidor, y si se cambia de página antes el navegador puede cancelar la
   * petición y dejar la sesión viva en la API.
   *
   * ── Por qué hay que ir hasta el portal ──
   *
   * Quien entra por DINAMYT tiene DOS sesiones: la de aquí (cookie de este
   * dominio) y la del portal (su dominio, que ningún navegador deja tocar desde
   * fuera). Cerrando solo la de aquí, el portal seguía reconociendo a la
   * persona: al pulsar «entrar con DINAMYT» devolvía un pase nuevo al instante,
   * sin preguntar nada ni enseñar una sola pantalla. Salir y aparecer dentro
   * otra vez — que es exactamente como se ve un botón de salir roto, aunque el
   * de aquí hubiera hecho su trabajo.
   *
   * ── Por qué ya no se pregunta «¿viniste del portal?» ──
   *
   * **Ahí estaba el bug de las dos pulsaciones.** Esa pregunta se respondía con
   * una marca en el `localStorage` de esta app, y la marca se perdía sola: la
   * borraba cualquier 401, y no llegaba a existir si se había entrado con
   * contraseña aunque hubiera sesión del portal abierta en el mismo navegador.
   * Sin marca no se pasaba por el portal, la sesión de DINAMYT quedaba viva, y
   * el siguiente «entrar con DINAMYT» metía a la persona dentro sin enseñarle
   * nada. Solo a la SEGUNDA se salía del todo, porque esa reentrada sí había
   * dejado la marca puesta.
   *
   * Ahora no hay pregunta que fallar: si esta instalación está federada —lo
   * dice el servidor al cerrar, no una marca del navegador— se pasa por el
   * portal SIEMPRE. `/salir` allí no pide nada, no pregunta nada y funciona
   * igual si no había sesión que cerrar: cuesta una redirección y quita la
   * clase entera de fallos.
   *
   * ── Por qué se vuelve a `/login?salida=1` ──
   *
   * Porque `/login` a secas mete dentro a quien tenga sesión, y aterrizar ahí
   * después de salir es pedirle a la pantalla que deshaga lo que se acaba de
   * hacer. Con `?salida=1` esa puerta se cierra y, si algo quedó vivo, se
   * remata allí. Ver `app/login/page.tsx`.
   *
   * ── Por qué se sale con `location` y no con el router ──
   *
   * Salir es el único momento en que una recarga entera es exactamente lo que
   * se quiere: no queda ni un dato del anterior en memoria, ni una pantalla a
   * medio pintar, ni un estado de React con su nombre. Y de paso no depende de
   * que el router esté sano — que es justo lo que falló tres veces seguidas
   * aquí, siempre con el mismo disfraz: «pulso Salir y no pasa nada».
   */
  async function salir() {
    const salida = await logout();

    // `portal` viene del servidor. Si no contestó, se cae a lo único que se
    // sabe sin él: que este despliegue tiene portal configurado. Pasar de más
    // solo cuesta una redirección; pasar de menos deja media sesión abierta.
    const hayPortal = (salida.portal ?? true) && Boolean(PORTAL_URL);

    // El valor dice de CUÁNTAS sesiones se salió, y de eso depende la frase que
    // se lee al aterrizar: en el club que usa Membresías por su cuenta no hay
    // ningún DINAMYT del que salir, y prometérselo sería mentir. Viaja en la
    // dirección y no se consulta al llegar porque aquí ya se sabe, y preguntarlo
    // otra vez haría que la frase cambiara delante de quien la está leyendo.
    const vuelta = `${window.location.origin}/login?salida=${
      hayPortal ? 'portal' : 'sola'
    }`;

    window.location.href = hayPortal
      ? `${PORTAL_URL}/salir?redirect=${encodeURIComponent(vuelta)}`
      : '/login?salida=sola';
  }

  return (
    <button
      type="button"
      onClick={() => void salir()}
      className="btn btn-danger"
      style={style}
    >
      <IconoSalir />
      {t('menu.salir')}
    </button>
  );
}
