import {
  organizations,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema';
import type { TipoAvisoOrg } from '../../common/avisos-org';
import {
  comoFecha,
  diasFaltantes,
  estadoSuscripcion,
  hoyStr,
} from '../../common/ciclo';

/** Qué se le avisa a un club de su plan. Es lo que guarda `last_reminder_kind`. */
export type ClaseDeAviso = 'POR_VENCER' | 'VENCIDA' | 'SUSPENDIDA';

/** Con qué aviso de la campana sale cada una. */
export const AVISO_DE_CAMPANA: Record<ClaseDeAviso, TipoAvisoOrg> = {
  POR_VENCER: 'plan_por_vencer',
  VENCIDA: 'plan_vencido',
  SUSPENDIDA: 'plan_suspendido',
};

/** Una suscripción de la que todavía no se ha avisado nada en este ciclo. */
export const SIN_AVISOS = { lastReminderAt: null, lastReminderKind: null };

const DIAS_ENTRE_REPETICIONES = 7;

/**
 * ¿Ya se le dijo?
 *
 * Que venció y que se la suspendieron son la misma noticia para el club —la
 * aplicación está cerrada—, así que dicha una, la otra no se suma.
 */
export function yaSeLeDijo(
  clase: ClaseDeAviso,
  ultimo: { lastReminderAt: Date | null; lastReminderKind: string | null },
  ahora: Date,
): boolean {
  if (clase !== 'POR_VENCER') {
    return (
      ultimo.lastReminderKind === 'VENCIDA' ||
      ultimo.lastReminderKind === 'SUSPENDIDA'
    );
  }
  if (ultimo.lastReminderKind !== clase || !ultimo.lastReminderAt) return false;
  const dias = (ahora.getTime() - ultimo.lastReminderAt.getTime()) / 86_400_000;
  return dias < DIAS_ENTRE_REPETICIONES;
}

/**
 * ¿Con este estado y esta fecha el plan está en pie?
 *
 * Como el cierre se avisa una sola vez, hay que olvidar lo avisado en cuanto
 * deja de ser verdad: si no, el próximo cierre pasaría callado.
 */
export function enPie(status: string | null, endsAt: Date): boolean {
  if (status === 'SUSPENDED' || status === 'EXPIRED') return false;
  return (comoFecha(endsAt) ?? '') >= hoyStr();
}

/** Lo que se lee de una suscripción para saber si toca avisar de ella. */
export const COLUMNAS_DEL_AVISO = {
  id: subscriptions.id,
  status: subscriptions.status,
  endsAt: subscriptions.endsAt,
  totalAmount: subscriptions.totalAmount,
  paidAmount: subscriptions.paidAmount,
  paymentStatus: subscriptions.paymentStatus,
  renewalMonths: subscriptions.renewalMonths,
  lastReminderAt: subscriptions.lastReminderAt,
  lastReminderKind: subscriptions.lastReminderKind,
  orgId: organizations.id,
  orgName: organizations.name,
  orgType: organizations.type,
  orgEmail: organizations.email,
  orgPhone: organizations.phone,
  orgTimezone: organizations.timezone,
  planId: subscriptionPlans.id,
  planName: subscriptionPlans.name,
  priceMonthly: subscriptionPlans.priceMonthly,
};

/**
 * La fila con su plazo: qué día vence, cuántos días faltan y cómo está.
 *
 * «Hoy» es el de la zona DEL CLUB, no el del servidor. Con el reloj del VPS
 * (`TZ=America/Bogota`), un club en España recibía el aviso con un día de
 * desfase: para él ya había vencido y para el servidor todavía no.
 */
export function conPlazo<
  T extends { endsAt: Date | null; orgTimezone: string | null },
>(fila: T, ventanaDias = 7) {
  const venceEl = comoFecha(fila.endsAt);
  const hoy = hoyStr(fila.orgTimezone);
  return {
    ...fila,
    venceEl,
    dias: diasFaltantes(venceEl, hoy),
    estado: estadoSuscripcion(venceEl, hoy, ventanaDias),
  };
}
