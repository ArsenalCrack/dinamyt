/** Lo que una organización eligió para un arte, y de quién es esa lista. */
interface Eleccion {
  orgId: string;
  selectionMode: string;
  gradeListId: string | null;
  /** `null`: es una plantilla de DINAMYT, que vale para cualquiera. */
  ownerOrgId: string | null;
}

/**
 * Qué lista de cinturones usa una organización en un arte.
 *
 * Manda la más cercana que haya elegido, empezando por ella misma, y «sin
 * cinturones» también cuenta como elegir. Si nadie eligió, rige la plantilla.
 *
 * La lista de una organización que ya no está por encima se salta: el club
 * cambió de federación, y la de antes ya no le habla.
 *
 * @param cadena La organización y las que tiene por encima, ella primero.
 */
export function listaQueRige(
  cadena: readonly string[],
  elecciones: readonly Eleccion[],
  plantilla: string | null,
): string | null {
  for (const [nivel, orgId] of cadena.entries()) {
    const eleccion = elecciones.find((e) => e.orgId === orgId);
    if (eleccion?.selectionMode === 'none') return null;
    if (eleccion?.selectionMode !== 'list') continue;
    const { ownerOrgId, gradeListId } = eleccion;
    if (ownerOrgId === null || cadena.slice(nivel).includes(ownerOrgId)) {
      return gradeListId;
    }
  }
  return plantilla;
}
