'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, mensajeError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useArtes, type Arte } from '@/lib/cinturones';
import { useI18n } from '@/lib/i18n';
import { avisoError, avisoOk } from '@/lib/toast';

const PORTAL_URL = process.env.NEXT_PUBLIC_ECOSYSTEM_PORTAL_URL || '';

/**
 * Qué artes enseña el club y en cuáles usa cinturones.
 *
 * Un club de DINAMYT lo dice en su ficha del portal, así que esta tarjeta solo
 * lo lleva hasta allí. El que usa Membresías por su cuenta lo elige aquí.
 */
export function ElegirArtes({ alGuardar }: { alGuardar: () => void }) {
  const { t } = useI18n();
  const { club, refrescar } = useAuth();
  const { artes } = useArtes();
  const enElPortal = Boolean(club?.enElEcosistema);

  const [plantillas, setPlantillas] = useState<Arte[]>([]);
  /** Las elegidas, y si en cada una usa cinturones. */
  const [elegidas, setElegidas] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(artes.map((a) => [a.slug, a.grades !== null])),
  );
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (enElPortal) return;
    api
      .get<Arte[]>('/artes')
      .then((r) => setPlantillas(r.data))
      .catch((e: unknown) => avisoError(mensajeError(e, t('comun.ninguno'))));
  }, [enElPortal, t]);

  function alternar(slug: string) {
    const { [slug]: estaba, ...resto } = elegidas;
    setElegidas(estaba === undefined ? { ...resto, [slug]: true } : resto);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      await api.put('/mi-club/artes', {
        arts: Object.entries(elegidas).map(([slug, belts]) => ({ slug, belts })),
      });
      await refrescar();
      avisoOk(t('artes.guardadas'));
      alGuardar();
    } catch (err) {
      avisoError(mensajeError(err, t('artes.titulo')));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      onSubmit={guardar}
      className="card"
      style={{ padding: '1rem', marginBottom: '1rem' }}
    >
      <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.3rem' }}>
        {t('artes.titulo')}
      </h2>
      <p className="muted" style={{ fontSize: '0.78rem', marginBottom: '0.9rem' }}>
        {t(enElPortal ? 'artes.enElPortal' : 'artes.ayuda')}
      </p>
      {enElPortal ? (
        PORTAL_URL && (
          <a
            className="btn btn-gold btn-sm"
            href={`${PORTAL_URL}/mi-organizacion`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('artes.elegirEnPortal')} ↗
          </a>
        )
      ) : (
        <>
          {plantillas.map(({ slug, name }) => (
            <div
              key={slug}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '0.35rem 1.25rem',
                minHeight: '2.5rem',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  checked={slug in elegidas}
                  onChange={() => alternar(slug)}
                />
                {name}
              </label>
              {slug in elegidas && (
                <label
                  className="muted"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  <input
                    type="checkbox"
                    checked={elegidas[slug]}
                    onChange={(e) => setElegidas({ ...elegidas, [slug]: e.target.checked })}
                  />
                  {t('artes.conCinturones')}
                </label>
              )}
            </div>
          ))}
          <button
            type="submit"
            className="btn btn-gold btn-sm"
            style={{ marginTop: '0.9rem' }}
            disabled={guardando || Object.keys(elegidas).length === 0}
          >
            {guardando ? t('comun.guardando') : t('comun.guardar')}
          </button>
        </>
      )}
    </form>
  );
}
