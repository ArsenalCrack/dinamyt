'use client';

import { fondoCinturon, type PinturaDeCinturon } from '@dinamyt/shared';
import type { Arte, Grado, ParaUnCinturon } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

/** Un cinturón, con los colores que tiene en el portal. Al lado va su nombre. */
export function Cinturon({ grado }: { grado: PinturaDeCinturon }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        flexShrink: 0,
        width: 26,
        height: 10,
        borderRadius: 3,
        background: fondoCinturon(grado),
        border: '1px solid var(--border-strong)',
      }}
    />
  );
}

/** El de una persona en un arte. */
export function SuCinturon({
  cinturon,
  grado,
}: {
  cinturon: string | null;
  grado: Grado | null;
}) {
  const { t } = useI18n();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
      {grado && <Cinturon grado={grado} />}
      {cinturon ?? <span className="muted">{t('cinturon.sin')}</span>}
    </span>
  );
}

/** Para qué cinturón es algo publicado. Si el arte no usa, no se dice. */
export function ParaQuien({ arte, de }: { arte: Arte; de: ParaUnCinturon }) {
  const { t } = useI18n();
  if (!de.gradoNombre && arte.grados.length === 0) return null;
  return <span className="badge badge-gold">{de.gradoNombre ?? t('cinturon.todos')}</span>;
}

/** Elegir un cinturón del arte. `''` son todos. Si el arte no usa, no pregunta. */
export function SelectorCinturon({
  arte,
  valor,
  elegir,
  style,
}: {
  arte: Arte;
  valor: string;
  elegir: (gradeId: string) => void;
  style?: React.CSSProperties;
}) {
  const { t } = useI18n();
  if (arte.grados.length === 0) return null;
  return (
    <select
      aria-label={t('academy.cinturon')}
      value={valor}
      onChange={(e) => elegir(e.target.value)}
      style={style}
    >
      <option value="">{t('cinturon.todos')}</option>
      {arte.grados.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
    </select>
  );
}

/**
 * Lo que se publicó para un cinturón que la lista del club ya no trae. Los
 * alumnos no lo ven hasta que alguien diga de cuál es ahora. Casi siempre no
 * hay nada, y entonces no se ve.
 */
export function PorUbicar({
  arte,
  cosas,
  mover,
}: {
  arte: Arte;
  cosas: (ParaUnCinturon & { id: string; nombre: string })[];
  mover: (id: string, gradeId: string | null) => Promise<void>;
}) {
  const { t } = useI18n();
  const sueltas = cosas.filter(
    (c) => c.gradeId !== null && !arte.grados.some((g) => g.id === c.gradeId),
  );
  if (sueltas.length === 0) return null;
  return (
    <section
      className="card"
      style={{ padding: '1.1rem 1.25rem', borderColor: 'var(--gold-dim)' }}
    >
      <h3 className="eyebrow" style={{ marginBottom: '0.4rem' }}>
        {t('ubicar.titulo')} ({sueltas.length})
      </h3>
      <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '0.7rem' }}>
        {t('ubicar.texto')}
      </p>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.5rem' }}>
        {sueltas.map((c) => (
          <li
            key={c.id}
            style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}
          >
            <span style={{ fontWeight: 600 }}>{c.nombre}</span>
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              {t('ubicar.estaba').replace('{cinturon}', c.gradoNombre ?? '')}
            </span>
            <select
              aria-label={`${t('ubicar.elegir')}: ${c.nombre}`}
              value=""
              onChange={(e) => void mover(c.id, e.target.value === TODOS ? null : e.target.value)}
              style={{ width: 'auto', maxWidth: 220, marginLeft: 'auto' }}
            >
              <option value="" disabled>
                {t('ubicar.elegir')}
              </option>
              {arte.grados.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              <option value={TODOS}>{t('cinturon.todos')}</option>
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}
const TODOS = 'todos';
