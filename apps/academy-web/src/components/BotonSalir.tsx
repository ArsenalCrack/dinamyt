'use client';

import { useRouter } from 'next/navigation';
import { cerrarSesion } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

/**
 * Salir se distingue de lo demás en toda la casa: es lo único que cierra la
 * sesión, y equivocarse cuesta volver a escribir la contraseña.
 */
export function BotonSalir({ className = 'btn btn-danger' }: { className?: string }) {
  const { t } = useI18n();
  const router = useRouter();

  function salir() {
    // `void`: el pase local se borra dentro de `cerrarSesion` ANTES de salir a
    // la red, así que la pantalla puede cambiar ya. Esperar a que el ecosystem
    // conteste solo conseguiría que «salir» se quedara colgado cuando la API
    // está lenta.
    void cerrarSesion();
    router.replace('/login');
  }

  return (
    <button
      type="button"
      onClick={salir}
      className={className}
      title="Cerrar sesión"
      style={{ whiteSpace: 'nowrap' }}
    >
      <IconoSalir /> {t('menu.salir')}
    </button>
  );
}

/**
 * El símbolo de encendido de «Salir», dibujado en vez de escrito.
 *
 * Antes era el carácter ⏻ (U+23FB): no es un emoji, es un símbolo técnico que
 * casi ninguna fuente de Android trae, así que en el celular el botón salía
 * con el cuadrito de «glifo que no tengo» delante del texto. Un SVG se ve
 * igual en todos lados y hereda el color del botón. Es el mismo trazo que el
 * de Membresías y el del portal, a propósito.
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
