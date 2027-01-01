'use client';

import { useEffect, useState } from 'react';
import { aplicarTema, temaEfectivo } from '@/lib/tema';
import { IDIOMAS, useI18n } from '@/lib/i18n';

/**
 * El tema y el idioma, en el pie. Salen también con sesión: en las otras webs
 * van en el panel de la cuenta (DESIGN.md), y Academy todavía no lo tiene.
 *
 * La elección se queda en la cookie que comparten las webs de DINAMYT. En la
 * cuenta se guarda desde el portal.
 */
export function ControlesApariencia() {
  const { t, idioma, setIdioma } = useI18n();
  // El servidor no sabe cuál se ve: hasta montar no se marca ninguno.
  const [visto, setVisto] = useState<'claro' | 'oscuro' | null>(null);
  useEffect(() => setVisto(temaEfectivo()), []);

  function ponerTema(nuevo: 'claro' | 'oscuro') {
    aplicarTema(nuevo);
    setVisto(nuevo);
  }

  return (
    <div className="pie-apariencia">
      <div className="pie-opciones" role="group" aria-label={t('pie.tema')}>
        {(['oscuro', 'claro'] as const).map((tema) => (
          <button
            key={tema}
            type="button"
            className="pie-opcion"
            aria-pressed={visto === tema}
            onClick={() => ponerTema(tema)}
          >
            {t(`pie.${tema}`)}
          </button>
        ))}
      </div>
      <div className="pie-opciones" role="group" aria-label={t('pie.idioma')}>
        {IDIOMAS.map(({ codigo, etiqueta }) => (
          <button
            key={codigo}
            type="button"
            className="pie-opcion"
            lang={codigo}
            aria-pressed={idioma === codigo}
            onClick={() => setIdioma(codigo)}
          >
            {etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}
