'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SinArte } from '@/components/Artes';
import { SuCinturon } from '@/components/Cinturones';
import { ClubBadge } from '@/components/ClubBadge';
import { getProgresoAPI, extraerError, type ProgresoArte } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

/** Panel de progreso del estudiante (RF-ACA-22/24): % de material visto,
 *  evaluaciones del grado actual e historial INMUTABLE de grados. */
export default function Progreso() {
  const { t } = useI18n();
  const [progreso, setProgreso] = useState<ProgresoArte[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getProgresoAPI().then(setProgreso, (err) => setError(extraerError(err)));
  }, []);

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
      <p className="eyebrow" style={{ marginBottom: '0.3rem' }}>Tu camino marcial</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <h1 className="display" style={{ fontSize: '1.7rem' }}>Mi progreso</h1>
        <ClubBadge />
      </div>

      {error && <p className="msg-error" style={{ marginBottom: '1rem' }}>{error}</p>}
      {!progreso && !error && <p className="muted">Cargando progreso…</p>}
      {progreso?.length === 0 && <SinArte />}

      {progreso?.map((p) => (
        <section key={p.matriculaId} className="card" style={{ padding: '1.25rem 1.4rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
            {progreso.length > 1 && (
              <h2 className="display" style={{ fontSize: '1.2rem' }}>{p.arte.name}</h2>
            )}
            <SuCinturon cinturon={p.cinturon} grado={p.grado} />
          </div>

          {/* Material del grado actual (RF-ACA-22) */}
          <p className="muted" style={{ fontSize: '0.8rem', marginBottom: '0.3rem' }}>
            Material de tu grado: {p.progresoContenido.vistos}/{p.progresoContenido.total} visto
            {p.progresoContenido.total === 1 ? '' : 's'} ({p.progresoContenido.pct}%)
          </p>
          <div
            role="progressbar"
            aria-valuenow={p.progresoContenido.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              height: 10,
              borderRadius: 999,
              background: 'var(--bg-input)',
              border: '1px solid var(--border)',
              overflow: 'hidden',
              marginBottom: '1.1rem',
            }}
          >
            <div
              style={{
                width: `${p.progresoContenido.pct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, var(--accion), var(--ok))',
                transition: 'width 0.4s ease',
              }}
            />
          </div>

          {/* Evaluaciones del grado actual */}
          <h3 className="eyebrow" style={{ marginBottom: '0.5rem' }}>Evaluaciones de tu grado</h3>
          {p.evaluaciones.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '1rem' }}>
              Sin evaluaciones publicadas todavía.
            </p>
          ) : (
            <div className="tabla-scroll" style={{ marginBottom: '1rem' }}>
              <table>
                <thead>
                  <tr>
                    <th>Evaluación</th>
                    <th>Intentos</th>
                    <th>Mejor nota</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {p.evaluaciones.map((e) => (
                    <tr key={e.id}>
                      <td>{e.title}</td>
                      <td className="mono">{e.intentosUsados}/{e.maxAttempts}</td>
                      <td className="mono">{e.mejorNota ?? '—'}</td>
                      <td>
                        {e.pendienteRevision ? (
                          <span className="badge">⏳ En revisión</span>
                        ) : e.mejorNota !== null ? (
                          <span className="badge badge-ok">Calificada</span>
                        ) : (
                          <span className="badge">Pendiente</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Historial inmutable (RF-ACA-24): muestra lo que eras al momento. */}
          <h3 className="eyebrow" style={{ marginBottom: '0.5rem' }}>Historial de grados</h3>
          {p.historial.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.85rem' }}>
              {t('progreso.sinAscensos')}
            </p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.4rem' }}>
              {p.historial.map((h) => (
                <li key={h.id} style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', flexWrap: 'wrap', fontSize: '0.9rem' }}>
                  <span className="mono muted" style={{ fontSize: '0.78rem' }}>{fecha(h.advancedAt)}</span>
                  <span>
                    {h.fromGradeName ?? '—'} → <strong style={{ color: 'var(--gold)' }}>{h.toGradeName}</strong>
                  </span>
                  {h.approvedByName && (
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      certificado por {h.approvedByName}
                    </span>
                  )}
                  {h.notes && <span className="muted" style={{ fontSize: '0.8rem' }}>· {h.notes}</span>}
                  <Link href={`/certificados/${h.id}`} className="btn btn-outline btn-sm">🎓 Certificado</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </main>
  );
}
