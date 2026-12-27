/**
 * A dónde escribe un club: para renovar su plan o cuando algo no le funciona.
 *
 * Es el mismo buzón que recibe las respuestas de los correos. No hay pasarela de
 * pago, así que «cómo renuevo» se contesta con esta dirección en todas partes.
 */
export const correoDeSoporte = (): string =>
  process.env.MAIL_REPLY_TO ?? 'soporte@dinamyt.org';
