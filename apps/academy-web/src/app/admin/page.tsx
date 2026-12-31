'use client';

import { useCallback, useEffect, useState } from 'react';
import { SinArte, useArtes } from '@/components/Artes';
import { Avatar } from '@/components/Avatar';
import { Cinturon } from '@/components/Cinturones';
import {
  elegirArtesAPI,
  extraerError,
  getMaestrosAPI,
  getPersonasAPI,
  getReportesAPI,
  PORTAL_URL,
  suspenderAPI,
  type Arte,
  type Maestro,
  type PersonaDelClub,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { claveDelRol } from '@/lib/session';

type Tab = 'personas' | 'artes' | 'reportes';

/** Lo que aquí solo se mira, se cambia allí. */
function EnElPortal({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '0.9rem' }}>
      {children}{' '}
      <a href={`${PORTAL_URL}/mi-organizacion`} style={{ color: 'var(--gold)' }}>
        {t('portal.miOrganizacion')}
      </a>
    </p>
  );
}

// ── Pestaña: Personas (RF-ACA-26) ────────────────────────────────────────────
function TabPersonas() {
  const { t } = useI18n();
  const [personas, setPersonas] = useState<PersonaDelClub[]>([]);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setPersonas(await getPersonasAPI());
    } catch (err) {
      setError(extraerError(err));
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function suspender({ userId, suspended }: PersonaDelClub) {
    setError('');
    try {
      await suspenderAPI(userId, !suspended);
      await cargar();
    } catch (err) {
      setError(extraerError(err));
    }
  }

  return (
    <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
      <EnElPortal>{t('admin.personasTexto')}</EnElPortal>
      {error && <p className="msg-error" style={{ marginBottom: '0.6rem', fontSize: '0.85rem' }}>{error}</p>}
      <div className="tabla-scroll">
        <table>
          <thead>
            <tr>
              <th>{t('admin.persona')}</th>
              <th>{t('admin.papel')}</th>
              <th>{t('admin.entrena')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {personas.map((p) => (
              <tr key={p.userId}>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Avatar src={p.avatarUrl} nombre={p.fullName ?? p.email ?? '?'} size={30} />
                    <span>
                      {p.fullName ?? '—'}
                      <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>{p.email}</span>
                    </span>
                  </span>
                </td>
                <td>{t(claveDelRol(p.role))}</td>
                <td style={{ fontSize: '0.85rem' }}>{p.matriculas.join(', ') || '—'}</td>
                <td>
                  {/* A quien administra no se le suspende: no podría volver a
                      entrar para deshacerlo. */}
                  {p.role !== 'admin' && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {p.suspended && <span className="badge badge-danger">{t('admin.suspendida')}</span>}
                      <button
                        className={p.suspended ? 'btn btn-gold btn-sm' : 'btn btn-outline btn-sm'}
                        onClick={() => void suspender(p)}
                      >
                        {t(p.suspended ? 'admin.reactivar' : 'admin.suspender')}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Pestaña: Artes y maestros (RF-ACA-06/09) ─────────────────────────────────
function TabArtes() {
  const { t } = useI18n();
  const { artes, error, sinArte } = useArtes();

  if (sinArte) return <SinArte />;
  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
        <EnElPortal>{t('admin.artesTexto')}</EnElPortal>
        {error && <p className="msg-error" style={{ fontSize: '0.85rem' }}>{error}</p>}
        <div style={{ display: 'grid', gap: '1rem' }}>
          {artes.map((arte) => (
            <section key={arte.id}>
              <h3 style={{ fontWeight: 600, marginBottom: '0.4rem' }}>{arte.name}</h3>
              {arte.grados.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.85rem' }}>{t('admin.sinCinturones')}</p>
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    padding: 0,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.4rem 1rem',
                    fontSize: '0.85rem',
                  }}
                >
                  {arte.grados.map((g) => (
                    <li key={g.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Cinturon grado={g} /> {g.name}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
      {artes.length > 1 && <QueEnsena artes={artes} />}
    </div>
  );
}

/** Qué arte da cada maestro. Quien administra el club las da todas y no sale. */
function QueEnsena({ artes }: { artes: Arte[] }) {
  const { t } = useI18n();
  const [maestros, setMaestros] = useState<Maestro[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setMaestros(await getMaestrosAPI());
    } catch (err) {
      setError(extraerError(err));
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const suyas = (m: Maestro) => m.artes ?? artes.map((a) => a.id);

  async function alternar(maestro: Maestro, arteId: string) {
    // Se guarda la lista entera: con la de antes, la segunda casilla borraría
    // la primera.
    if (guardando) return;
    const antes = suyas(maestro);
    const ahora = antes.includes(arteId)
      ? antes.filter((id) => id !== arteId)
      : [...antes, arteId];
    setError('');
    setGuardando(true);
    try {
      // Todas es «todas», también la que el club añada mañana.
      await elegirArtesAPI(maestro.userId, ahora.length === artes.length ? null : ahora);
      await cargar();
    } catch (err) {
      setError(extraerError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
      <h3 className="eyebrow" style={{ marginBottom: '0.5rem' }}>{t('admin.queEnsena')}</h3>
      <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '0.8rem' }}>
        {t(maestros?.length === 0 ? 'admin.sinMaestros' : 'admin.queEnsenaTexto')}
      </p>
      {error && <p className="msg-error" style={{ marginBottom: '0.6rem', fontSize: '0.85rem' }}>{error}</p>}
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.8rem' }}>
        {maestros?.map((m) => {
          const nombre = m.fullName ?? m.email ?? '—';
          return (
            <li key={m.userId} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem 1rem', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', minWidth: 200 }}>
                <Avatar src={m.avatarUrl} nombre={nombre} size={28} /> {nombre}
              </span>
              <span role="group" aria-label={nombre} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem 1rem' }}>
                {artes.map((a) => (
                  <label key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={suyas(m).includes(a.id)}
                      aria-disabled={guardando}
                      onChange={() => void alternar(m, a.id)}
                    />
                    {a.name}
                  </label>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── Pestaña: Reportes (RF-ACA-28) ────────────────────────────────────────────
function TabReportes() {
  const [dias, setDias] = useState(30);
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof getReportesAPI>> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getReportesAPI(dias)
      .then(setDatos)
      .catch((err) => setError(extraerError(err)));
  }, [dias]);

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            className={dias === d ? 'btn btn-gold btn-sm' : 'btn btn-outline btn-sm'}
            onClick={() => setDias(d)}
          >
            {d} días
          </button>
        ))}
      </div>
      {error && <p className="msg-error" style={{ fontSize: '0.85rem' }}>{error}</p>}
      {datos && (
        <>
          <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
            {(
              [
                ['Usuarios', datos.totales.usuarios],
                ['Matrículas', datos.totales.matriculas],
                ['Contenidos', datos.totales.contenidos],
                ['Evaluaciones', datos.totales.evaluaciones],
                [`Completadas (${datos.periodoDias} d)`, datos.evaluacionesCompletadas],
                [`Avances de grado (${datos.periodoDias} d)`, datos.avancesDeGrado],
                ['Tasa de avance', `${datos.tasaAvance}%`],
              ] as [string, string | number][]
            ).map(([etiqueta, valor]) => (
              <div key={etiqueta} className="card" style={{ padding: '1rem', textAlign: 'center' }}>
                <p className="display mono" style={{ fontSize: '1.6rem' }}>{valor}</p>
                <p className="muted" style={{ fontSize: '0.75rem' }}>{etiqueta}</p>
              </div>
            ))}
          </div>
          {Object.keys(datos.usuariosPorArte).length > 1 && (
            <div className="card" style={{ padding: '1.1rem 1.25rem' }}>
              <h3 className="eyebrow" style={{ marginBottom: '0.6rem' }}>Matrículas por arte marcial</h3>
              <table>
                <thead>
                  <tr>
                    <th>Arte marcial</th>
                    <th>Estudiantes</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(datos.usuariosPorArte).map(([arte, n]) => (
                    <tr key={arte}>
                      <td>{arte}</td>
                      <td className="mono">{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function Admin() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('personas');

  return (
    <main style={{ maxWidth: 980, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
      <p className="eyebrow" style={{ marginBottom: '0.3rem' }}>{t('admin.tuClub')}</p>
      <h1 className="display" style={{ fontSize: '1.7rem', marginBottom: '1rem' }}>
        Administración de Academy
      </h1>

      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1.1rem' }}>
        {(
          [
            ['personas', t('admin.personas')],
            ['artes', t('admin.artes')],
            ['reportes', 'Reportes'],
          ] as [Tab, string][]
        ).map(([valor, etiqueta]) => (
          <button
            key={valor}
            className={tab === valor ? 'btn btn-gold btn-sm' : 'btn btn-outline btn-sm'}
            onClick={() => setTab(valor)}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {tab === 'personas' && <TabPersonas />}
      {tab === 'artes' && <TabArtes />}
      {tab === 'reportes' && <TabReportes />}
    </main>
  );
}
