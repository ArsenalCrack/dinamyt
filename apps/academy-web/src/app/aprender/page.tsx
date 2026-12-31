'use client';

import { useState } from 'react';
import { SelectorArte, SinArte, useDelArte } from '@/components/Artes';
import { Cinturon, SuCinturon } from '@/components/Cinturones';
import { useYo } from '@/components/PorteroAcademy';
import {
  getContenidosAPI,
  marcarVistoAPI,
  urlEmbed,
  esArchivoLocal,
  resolverArchivo,
  type Contenido,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const ETIQUETA_TIPO: Record<Contenido['type'], string> = {
  documento: '📄 Documento',
  video: '🎬 Video',
  imagen: '🖼️ Imagen',
  texto: '📖 Lectura',
};

/** Visor de una unidad de contenido según su tipo (RF-ACA-10/12). */
function Visor({ unidad }: { unidad: Contenido }) {
  if (unidad.type === 'texto') {
    return (
      <p style={{ whiteSpace: 'pre-wrap', fontSize: '0.95rem', lineHeight: 1.6 }}>
        {unidad.body}
      </p>
    );
  }
  if (unidad.type === 'imagen' && unidad.url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={resolverArchivo(unidad.url)!} alt={unidad.title} style={{ maxWidth: '100%', borderRadius: '0.5rem' }} />;
  }
  if (unidad.type === 'video' && unidad.url) {
    // Video SUBIDO al almacén: reproductor nativo (sirve desde /files).
    if (esArchivoLocal(unidad.url)) {
      return (
        <video
          controls
          preload="metadata"
          src={resolverArchivo(unidad.url)!}
          style={{ width: '100%', borderRadius: '0.5rem' }}
        />
      );
    }
    const embed = urlEmbed(unidad.url);
    if (embed) {
      return (
        <div style={{ position: 'relative', paddingTop: '56.25%' }}>
          <iframe
            src={embed}
            title={unidad.title}
            allowFullScreen
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              border: 0,
              borderRadius: '0.5rem',
            }}
          />
        </div>
      );
    }
  }
  return (
    <a className="btn btn-gold" href={resolverArchivo(unidad.url) ?? '#'} target="_blank" rel="noreferrer">
      Abrir {unidad.type === 'documento' ? 'documento (PDF)' : 'recurso'} ↗
    </a>
  );
}

/** Las unidades de un cinturón, plegadas. */
function Unidades({
  unidades,
  abierta,
  abrir,
}: {
  unidades: Contenido[];
  abierta: string | null;
  abrir: (unidad: Contenido) => Promise<void>;
}) {
  return (
    <div style={{ display: 'grid', gap: '0.6rem' }}>
      {unidades.map((u) => (
        <div key={u.id} className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <button
            onClick={() => void abrir(u)}
            aria-expanded={abierta === u.id}
            style={{
              all: 'unset',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              width: '100%',
              flexWrap: 'wrap',
            }}
          >
            <span className="badge">{ETIQUETA_TIPO[u.type]}</span>
            <span style={{ fontWeight: 600 }}>{u.title}</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              {u.visto && <span className="badge badge-ok">✓ Visto</span>}
              <span className="muted">{abierta === u.id ? '▲' : '▼'}</span>
            </span>
          </button>
          {abierta === u.id && (
            <div style={{ marginTop: '0.9rem' }}>
              {u.description && (
                <p className="muted" style={{ fontSize: '0.9rem', marginBottom: '0.75rem' }}>
                  {u.description}
                </p>
              )}
              <Visor unidad={u} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function Aprender() {
  const { t } = useI18n();
  const { rol } = useYo();
  const { artes, arte, elegir, sinArte, datos, setDatos, error } = useDelArte(getContenidosAPI);
  const [abierta, setAbierta] = useState<string | null>(null);

  async function abrir(unidad: Contenido) {
    setAbierta(abierta === unidad.id ? null : unidad.id);
    // RF-ACA-15: la primera consulta del estudiante marca la unidad como vista.
    if (rol === 'student' && !unidad.visto) {
      try {
        await marcarVistoAPI(unidad.id);
        setDatos(
          (d) =>
            d && {
              ...d,
              contenidos: d.contenidos.map((c) =>
                c.id === unidad.id ? { ...c, visto: true } : c,
              ),
            },
        );
      } catch {
        /* la vista es best-effort */
      }
    }
  }

  const grados = arte?.grados ?? [];
  const paraTodos = datos?.contenidos.filter((c) => c.gradeId === null) ?? [];

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
      <p className="eyebrow" style={{ marginBottom: '0.3rem' }}>Material por grado</p>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap',
          marginBottom: '0.5rem',
        }}
      >
        <h1 className="display" style={{ fontSize: '1.7rem' }}>Aprender</h1>
        <SelectorArte {...{ artes, arte, elegir }} />
      </div>
      {datos?.gradosAccesibles && (grados.length > 0 || datos.cinturon) && (
        <p style={{ fontSize: '0.9rem', marginBottom: '1.25rem' }}>
          <span className="muted">{t('aprender.tuCinturon')} </span>
          <SuCinturon cinturon={datos.cinturon ?? null} grado={datos.gradoActual ?? null} />
          {datos.cinturon && !datos.gradoActual && grados.length > 0 && (
            <span className="muted" style={{ display: 'block', marginTop: '0.3rem' }}>
              {t('aprender.cinturonFuera')}
            </span>
          )}
        </p>
      )}

      {sinArte && <SinArte />}
      {error && <p className="msg-error">{error}</p>}
      {!datos && !error && !sinArte && <p className="muted">Cargando material…</p>}

      {datos && (paraTodos.length > 0 || grados.length === 0) && (
        <section style={{ marginBottom: '1.25rem' }}>
          {grados.length > 0 && (
            <h2 className="display" style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
              {t('cinturon.todos')}
            </h2>
          )}
          {paraTodos.length > 0 ? (
            <Unidades unidades={paraTodos} abierta={abierta} abrir={abrir} />
          ) : (
            <p className="muted" style={{ fontSize: '0.85rem' }}>{t('aprender.vacio')}</p>
          )}
        </section>
      )}

      {datos &&
        grados.map((g) => {
          // Estudiante: los grados superiores se muestran BLOQUEADOS (RF-ACA-14).
          const bloqueado =
            datos.gradosAccesibles !== undefined &&
            !datos.gradosAccesibles.some((a) => a.id === g.id);
          const unidades = datos.contenidos.filter((c) => c.gradeId === g.id);
          return (
            <section key={g.id} style={{ marginBottom: '1.25rem', opacity: bloqueado ? 0.55 : 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
                <Cinturon grado={g} />
                <h2 className="display" style={{ fontSize: '1.05rem' }}>
                  {g.name}
                </h2>
                {bloqueado && <span className="badge">🔒 Bloqueado</span>}
                {g.id === datos.gradoActual?.id && (
                  <span className="badge badge-gold">Tu grado</span>
                )}
              </div>

              {bloqueado ? (
                <p className="muted" style={{ fontSize: '0.85rem', paddingLeft: '2.3rem' }}>
                  Se desbloquea cuando tu maestro certifique tu avance a este grado.
                </p>
              ) : unidades.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.85rem', paddingLeft: '2.3rem' }}>
                  Aún no hay material publicado para este grado.
                </p>
              ) : (
                <Unidades unidades={unidades} abierta={abierta} abrir={abrir} />
              )}
            </section>
          );
        })}
    </main>
  );
}
