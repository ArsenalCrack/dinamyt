import type { CSSProperties } from 'react';
import type { GradoCatalogo } from '@/lib/catalogo';
import styles from './CatalogoGrados.module.css';

/** El dibujo de un cinturón. Va siempre junto a su nombre: por sí solo no dice cuál es. */
export function Cinturon({
  grado,
}: {
  grado: Pick<GradoCatalogo, 'color' | 'secondaryColor' | 'pattern'>;
}) {
  const colores = {
    '--cinturon-color': grado.color,
    '--cinturon-secundario': grado.secondaryColor ?? 'transparent',
  } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      className={styles.cinturon}
      data-patron={grado.pattern}
      style={colores}
    />
  );
}
