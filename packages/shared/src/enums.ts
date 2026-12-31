/**
 * Catálogos compartidos del ecosistema DINAMYT.
 *
 * Son la fuente de verdad para los valores que cruzan la frontera entre el
 * ecosystem (emisor del token) y las apps (consumidoras).
 */

/** Aplicaciones del ecosistema que una suscripción puede habilitar. */
export type AppScope = 'academy' | 'campeonatos' | 'membresias';

/**
 * Lo que es una persona en DINAMYT Academy, en un club:
 * - admin: lo administra — su gente, qué enseña cada maestro y los reportes.
 * - teacher: publica, crea evaluaciones y las califica en las artes que enseña.
 * - student: ve el material de su cinturón, rinde y sigue su progreso.
 *
 * Los cinturones no salen de aquí: los pone quien gestiona el club en el portal.
 */
export type AcademyRole = 'admin' | 'teacher' | 'student';

/**
 * Roles de un usuario dentro de DINAMYT Membresías:
 * - owner: maestro/dueño del club — gestiona alumnos, planes, pagos y configuración.
 * - staff: auxiliar/recepción — registra pagos y asistencia; sin borrar ni configurar.
 * - guardian: acudiente — ve el estado/historial de sus alumnos y recibe avisos.
 * - student: alumno — ve su propio estado, días faltantes e historial.
 */
export type MembresiasRole = 'owner' | 'staff' | 'guardian' | 'student';

/**
 * Roles de un usuario dentro de DINAMYT Campeonatos (§4.1):
 * - admin: crea/configura/dirige los campeonatos de su organización.
 * - maestro: maestro del club — inscribe e invita a SUS competidores.
 * - coach: TÍTULO informativo dentro del campeonato (acompaña/representa a
 *   competidores y seguridad lo identifica). NO gestiona ni inscribe.
 * - judge: puntúa en el tatami que le asignen.
 * - competitor: acepta invitaciones, compite y ve su historial.
 */
export type CampeonatosRole =
  | 'admin'
  | 'maestro'
  | 'coach'
  | 'competitor'
  | 'judge';

/** Tipos de organización del ecosistema. */
export type OrgType = 'FEDERATION' | 'LEAGUE' | 'CLUB' | 'ACADEMY';

/** Estado de una suscripción. */
export type SubscriptionStatus =
  | 'ACTIVE'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'PENDING_REVIEW';

/** Estado de pago de una suscripción. */
export type PaymentStatus = 'PAID' | 'PARTIAL' | 'PENDING';
