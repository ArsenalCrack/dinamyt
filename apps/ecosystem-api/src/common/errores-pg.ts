/**
 * ¿PostgreSQL rechazó el borrado porque otra fila todavía apunta a esta?
 *
 * Es el código 23503. Drizzle envuelve el error de la base y deja el original
 * en `cause`.
 */
export function esReferenciaViva(error: unknown): boolean {
  const original = error instanceof Error && error.cause ? error.cause : error;
  return (
    typeof original === 'object' &&
    original !== null &&
    'code' in original &&
    original.code === '23503'
  );
}
