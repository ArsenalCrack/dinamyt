'use client';

import { useId, useRef, useState } from 'react';
import { useArtes } from '@/lib/artes';
import { useI18n } from '@/lib/i18n';
import { MensajeVivo } from '@/components/MensajeVivo';

/**
 * «¿Qué artes enseña?», para los formularios que crean un club. De ahí salen
 * los cinturones de sus alumnos.
 *
 * Si el catálogo no contestó no se pregunta, y el club nace sin artes: se
 * añaden después en «Mi organización».
 */
export function usePreguntaArtes() {
  const { t } = useI18n();
  const id = useId();
  const artes = useArtes().filter((arte) => arte.id);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [falta, setFalta] = useState(false);
  const primera = useRef<HTMLInputElement>(null);

  /** Las elegidas. Si no hay ninguna, `null`: ya se dijo en la pantalla. */
  function responder(): string[] | null {
    const sinElegir = artes.length > 0 && elegidas.length === 0;
    setFalta(sinElegir);
    if (!sinElegir) return elegidas;
    primera.current?.focus();
    return null;
  }

  const pregunta = artes.length > 0 && (
    <fieldset className="text-sm sm:col-span-2" aria-describedby={`${id}-ayuda`}>
      <legend className="text-muted">{t('club.artes')}</legend>
      <div className="flex flex-wrap gap-x-5">
        {artes.map((arte, i) => (
          <label key={arte.id} className="flex min-h-11 items-center gap-2">
            <input
              ref={i === 0 ? primera : undefined}
              type="checkbox"
              name="artes"
              checked={elegidas.includes(arte.id!)}
              onChange={(e) => {
                setFalta(false);
                setElegidas(
                  e.target.checked
                    ? [...elegidas, arte.id!]
                    : elegidas.filter((elegida) => elegida !== arte.id),
                );
              }}
            />
            {arte.name}
          </label>
        ))}
      </div>
      <MensajeVivo tono="error" texto={falta && t('club.artesFalta')} className="text-xs" />
      <p id={`${id}-ayuda`} className="text-xs text-muted">
        {t('club.artesAyuda')}
      </p>
    </fieldset>
  );

  return { pregunta, responder };
}
