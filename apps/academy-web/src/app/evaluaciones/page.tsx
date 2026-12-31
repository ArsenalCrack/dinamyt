'use client';

import Link from 'next/link';
import { SelectorArte, SinArte, useDelArte } from '@/components/Artes';
import { ParaQuien } from '@/components/Cinturones';
import { useYo } from '@/components/PorteroAcademy';
import { getEvaluacionesAPI } from '@/lib/api';

/** Lista de evaluaciones del estudiante (RF-ACA-19): disponibles para su grado
 *  y los anteriores, con intentos usados y mejor nota. */
export default function Evaluaciones() {
  const { rol } = useYo();
  const { artes, arte, elegir, sinArte, datos: lista, error } = useDelArte(getEvaluacionesAPI);

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
      <p className="eyebrow" style={{ marginBottom: '0.3rem' }}>Exámenes por grado</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <h1 className="display" style={{ fontSize: '1.7rem' }}>Evaluaciones</h1>
        <SelectorArte {...{ artes, arte, elegir }} />
      </div>

      {(rol === 'teacher' || rol === 'admin') && (
        <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '1rem' }}>
          Estás viendo como {rol === 'admin' ? 'administrador' : 'maestro'}: crea y
          revisa evaluaciones desde el{' '}
          <Link href="/maestro" style={{ color: 'var(--gold)' }}>panel del maestro</Link>.
        </p>
      )}

      {sinArte && <SinArte />}
      {error && (
        <div className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
          <p className="msg-error">{error}</p>
        </div>
      )}
      {!lista && !error && !sinArte && <p className="muted">Cargando evaluaciones…</p>}
      {lista?.length === 0 && (
        <p className="muted">Aún no hay evaluaciones disponibles para tu grado.</p>
      )}

      <div style={{ display: 'grid', gap: '0.75rem' }}>
        {lista?.map((e) => (
          <div key={e.id} className="card" style={{ padding: '1rem 1.2rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {arte && <ParaQuien arte={arte} de={e} />}
              <span className="badge">
                {e.kind === 'tarea' ? '📤 Tarea' : e.kind === 'actividad' ? '🧩 Actividad' : '📝 Cuestionario'}
              </span>
              <span style={{ fontWeight: 600 }}>{e.title}</span>
              {e.dueAt && !e.vencida && (
                <span className="badge badge-danger mono">
                  ⏰ vence {new Date(e.dueAt).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                </span>
              )}
              {e.vencida && <span className="badge">Vencida</span>}
              <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {e.mejorNota !== null && e.mejorNota !== undefined && (
                  <span className="badge badge-ok mono">Mejor nota: {e.mejorNota}</span>
                )}
                {e.pendienteRevision && (
                  <span className="badge">⏳ Evidencias en revisión</span>
                )}
                {rol === 'student' &&
                  (e.puedeIntentar ? (
                    <Link href={`/evaluaciones/${e.id}`} className="btn btn-gold btn-sm">
                      Rendir ({(e.intentosUsados ?? 0) + 1}/{e.maxAttempts})
                    </Link>
                  ) : (
                    <span className="badge">
                      {e.disponible === false
                        ? 'Aún no disponible'
                        : `Intentos usados (${e.intentosUsados}/${e.maxAttempts})`}
                    </span>
                  ))}
              </span>
            </div>
            {e.description && (
              <p className="muted" style={{ fontSize: '0.85rem', marginTop: '0.4rem' }}>
                {e.description}
              </p>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
