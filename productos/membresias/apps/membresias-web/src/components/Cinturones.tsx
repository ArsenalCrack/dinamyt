'use client';

import { fondoCinturon, useArtes, type Cinturon } from '@/lib/cinturones';

/**
 * Los cinturones de una persona: el punto de color y el nombre de cada uno.
 *
 * El punto es lo que se lee de un vistazo cuando el maestro recorre el roster
 * con la vista; el nombre está para quien no distingue dos verdes en una
 * pantalla pequeña. El arte solo se dice si el club enseña varias, y sin punto
 * que lo separe: en una columna estrecha baja de renglón y el punto se quedaría
 * colgado al final del de arriba.
 */
export function Cinturones({ belts }: { belts: Cinturon[] | undefined }) {
  const { arteSiHayVarias } = useArtes();
  const puestos = (belts ?? []).filter((b) => b.name);

  if (!puestos.length) {
    return (
      <span className="muted" style={{ fontSize: '0.8rem' }}>
        —
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '0.25rem' }}>
      {puestos.map((b) => (
        <span
          key={b.art}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          {b.color && (
            <span
              aria-hidden="true"
              style={{
                width: '0.85rem',
                height: '0.85rem',
                borderRadius: 999,
                flexShrink: 0,
                background: fondoCinturon(b),
                border: '1px solid var(--border-strong)',
              }}
            />
          )}
          <span style={{ fontSize: '0.85rem' }}>
            {b.name}
            {arteSiHayVarias(b.art) && (
              <span className="muted"> {arteSiHayVarias(b.art)}</span>
            )}
          </span>
        </span>
      ))}
    </span>
  );
}
