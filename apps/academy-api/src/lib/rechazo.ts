import type { MotivoDeCierre } from '@dinamyt/shared';

/** Un «no» para quien pidió: la API lo devuelve como `{ error }` (`app.ts`). */
export class Rechazo extends Error {
  constructor(
    readonly status: number,
    mensaje: string,
    /** Cuando es la puerta la que no abre: la web enseña una pantalla distinta. */
    readonly cierre?: { code: MotivoDeCierre; club?: string },
  ) {
    super(mensaje);
  }
}
