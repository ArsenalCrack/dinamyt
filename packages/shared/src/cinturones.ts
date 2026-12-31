/** Cómo se ve un cinturón: su color y, si tiene dos, cómo se reparten. */
export interface PinturaDeCinturon {
  color: string;
  secondaryColor: string | null;
  /** 'stripe' | 'tip' | 'bicolor' | 'bands'. Con un solo color no se mira. */
  pattern: string;
}

/**
 * El cinturón de una lista que es el de alguien: por su id, o por el nombre si no
 * está. Al copiar una lista, sus cinturones estrenan id.
 */
export function suCinturon<G extends { id: string; name: string }>(
  lista: readonly G[],
  id: string | null | undefined,
  nombre: string | null | undefined,
): G | undefined {
  return lista.find((g) => g.id === id) ?? lista.find((g) => g.name === nombre);
}

/** El fondo de un punto o una franja: uno solo, o los dos como en el cinturón. */
export function fondoCinturon({ color, secondaryColor, pattern }: PinturaDeCinturon): string {
  if (!secondaryColor) return color;
  const [a, b] = [color, secondaryColor];
  switch (pattern) {
    case 'stripe':
      return `linear-gradient(${a} 0 36%, ${b} 36% 64%, ${a} 64%)`;
    case 'tip':
      return `linear-gradient(90deg, ${a} 0 62%, ${b} 62%)`;
    case 'bands':
      return `linear-gradient(90deg, ${a} 0 18%, ${b} 18% 32%, ${a} 32% 43%, ${b} 43% 57%, ${a} 57% 68%, ${b} 68% 82%, ${a} 82%)`;
    default:
      return `linear-gradient(135deg, ${a} 0 50%, ${b} 50% 100%)`;
  }
}
