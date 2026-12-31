'use client';

import { useEffect, useState } from 'react';
import { useYo } from '@/components/PorteroAcademy';
import { extraerError, getArtesAPI, PORTAL_URL, type Arte } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

/** Las artes de quien entra, y cuál está viendo: la primera hasta que elija. */
export function useArtes() {
  const [artes, setArtes] = useState<Arte[] | null>(null);
  const [elegida, elegir] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    getArtesAPI().then(setArtes, (err) => setError(extraerError(err)));
  }, []);

  const arte = artes?.find((a) => a.id === elegida) ?? artes?.[0] ?? null;
  return { artes: artes ?? [], arte, elegir, error, sinArte: artes?.length === 0 };
}

/**
 * Las artes, y lo que una pantalla pide de la que se está viendo. Al cambiar de
 * arte empieza de cero, y lo que aún llegue de la anterior no se pinta. `pedir`
 * es una de `lib/api.ts` tal cual: una nueva en cada pintada pediría sin parar.
 */
export function useDelArte<T>(pedir: (martialArtId: string) => Promise<T>) {
  const { error: sinArtes, ...artes } = useArtes();
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState('');
  const arteId = artes.arte?.id;

  useEffect(() => {
    if (!arteId) return;
    let vigente = true;
    setDatos(null);
    setError('');
    pedir(arteId).then(
      (d) => {
        if (vigente) setDatos(d);
      },
      (err) => {
        if (vigente) setError(extraerError(err));
      },
    );
    return () => {
      vigente = false;
    };
  }, [arteId, pedir]);

  return { ...artes, datos, setDatos, error: error || sinArtes };
}

/** Con una sola arte no hay nada que elegir, y no se nombra. */
export function SelectorArte({
  artes,
  arte,
  elegir,
}: Pick<ReturnType<typeof useArtes>, 'artes' | 'arte' | 'elegir'>) {
  const { t } = useI18n();
  if (artes.length < 2) return null;
  return (
    <select
      aria-label={t('academy.disciplina')}
      value={arte?.id}
      onChange={(e) => elegir(e.target.value)}
      style={{ maxWidth: 240 }}
    >
      {artes.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}

/** Lo que se ve sin artes: a un alumno no se la han puesto, o el club no tiene. */
export function SinArte() {
  const { t } = useI18n();
  const { rol, puedeAscender } = useYo();
  const alumno = rol === 'student';
  return (
    <div className="card" style={{ padding: '1.25rem' }}>
      <p style={{ fontWeight: 600, marginBottom: '0.3rem' }}>
        {t(alumno ? 'sinArte.alumno' : 'sinArte.club')}
      </p>
      <p className="muted" style={{ fontSize: '0.9rem' }}>
        {t(alumno ? 'sinArte.alumnoTexto' : 'sinArte.clubTexto')}
      </p>
      {puedeAscender && (
        <a
          href={`${PORTAL_URL}/mi-organizacion`}
          className="btn btn-gold btn-sm"
          style={{ marginTop: '0.8rem' }}
        >
          {t('portal.miOrganizacion')}
        </a>
      )}
    </div>
  );
}
