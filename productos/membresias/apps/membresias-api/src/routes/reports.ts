import type { FastifyInstance } from 'fastify';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  memberships,
  payments,
  plans,
  attendances,
  users,
} from '@dinamyt/membresias-db';
import { orgDelRequest, requireRole } from '../plugins/auth';
import { artesDe } from '../lib/artes';
import { cinturonesDe, type Cinturon } from '../lib/cinturones';
import { deEsteClub } from '../lib/filtros';
import { limitarPorIp } from '../lib/auth/rate-limit';
import { columnaImagenLigera, direccionFoto } from '../lib/imagenes';
import { estado, iniciosDePeriodo, todayStr, type PlanType } from '../lib/billing';
import { anosQueCumple, nacimientosQueSeCelebran } from '../lib/cumpleanos';

/** Cuántos alumnos llevan un cinturón, con lo que hace falta para pintarlo. */
type Cuenta = Pick<Cinturon, 'art' | 'name' | 'color' | 'secondaryColor' | 'pattern'> & {
  alumnos: number;
};

/**
 * Reparte un pago entre los meses a los que de verdad corresponde.
 *
 * Dos meses pagados de golpe en julio son 160 000 en la CAJA de julio, pero
 * 80 000 de julio y 80 000 de agosto en lo DEVENGADO. Sin esta distinción, el
 * panel decía que el club recaudó el doble de lo esperado en julio y la mitad
 * en agosto, y no había forma de explicarle eso a nadie.
 *
 * Los pagos anteriores a esta función —y los de clase, paquete y matrícula, que
 * no compran tiempo— cuentan enteros en el mes en que se recibieron.
 */
function porMesDevengado(pago: {
  amount: string;
  paidAt: Date | null;
  periodos: number;
  periodoDesde: string | null;
  type: string;
  durationDays: number | null;
}): { mes: string; monto: number }[] {
  const total = parseFloat(pago.amount);
  const mesCaja = (pago.paidAt ?? new Date()).toISOString().slice(0, 7);

  const porTiempo = pago.type === 'mensual' || pago.type === 'semanal';
  if (!porTiempo || !pago.periodoDesde) return [{ mes: mesCaja, monto: total }];

  const inicios = iniciosDePeriodo({
    desde: pago.periodoDesde,
    planType: pago.type as PlanType,
    durationDays: pago.durationDays,
    periodos: pago.periodos,
  });
  const porPeriodo = total / inicios.length;
  return inicios.map((i) => ({ mes: i.slice(0, 7), monto: porPeriodo }));
}

/** Rango [primer día, último día] de un mes 'YYYY-MM'. */
function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { start, end };
}

/** El mes 'YYYY-MM' que queda `n` meses antes de `mes`. */
function mesesAtras(mes: string, n: number): string {
  const [y, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
}

/** Los `n` últimos meses en 'YYYY-MM', del más antiguo al actual. */
function ultimosMeses(n: number, hasta: string): string[] {
  const [y, m] = hasta.split('-').map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

/** Resta días a una fecha 'YYYY-MM-DD'. */
function menosDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/** Reportes para el maestro: recaudo, cartera vencida y asistencia. */
export async function reportsRoutes(app: FastifyInstance) {
  // ── GET /reports/revenue?month=YYYY-MM — esperado vs recaudado ────────────
  app.get(
    '/reports/revenue',
    { preHandler: [limitarPorIp('reports', 60, 60), requireRole(['owner', 'staff'])] },
    async (req, reply) => {
      const orgId = orgDelRequest(req);
      if (!orgId) return reply.code(400).send({ error: 'Sin club seleccionado.' });
      const month = (req.query as { month?: string }).month ?? todayStr().slice(0, 7);
      const { start, end } = monthRange(month);
      const db = req.db;

      // La CAJA del mes: los pagos recibidos entre el 1 y el último día.
      const pagos = await db
        .select({ amount: payments.amount, planId: payments.planId })
        .from(payments)
        .innerJoin(memberships, eq(payments.membershipId, memberships.id))
        .where(
          and(
            eq(memberships.orgId, orgId),
            gte(payments.paidAt, new Date(`${start}T00:00:00.000Z`)),
            lte(payments.paidAt, new Date(`${end}T23:59:59.999Z`)),
          ),
        );
      const recaudado = pagos.reduce((s, p) => s + parseFloat(p.amount), 0);

      // Lo DEVENGADO: lo que le corresponde a este mes aunque se haya cobrado
      // en otro. Hay que mirar un año hacia atrás, no solo este mes: quien pagó
      // el semestre en enero sigue cubriendo junio (ver `porMesDevengado`).
      const alrededor = await db
        .select({
          amount: payments.amount,
          paidAt: payments.paidAt,
          periodos: payments.periodos,
          periodoDesde: payments.periodoDesde,
          type: plans.type,
          durationDays: plans.durationDays,
        })
        .from(payments)
        .innerJoin(memberships, eq(payments.membershipId, memberships.id))
        .innerJoin(plans, eq(payments.planId, plans.id))
        .where(
          and(
            eq(memberships.orgId, orgId),
            gte(payments.paidAt, new Date(`${mesesAtras(month, 12)}-01T00:00:00.000Z`)),
            lte(payments.paidAt, new Date(`${end}T23:59:59.999Z`)),
          ),
        );
      const devengado = alrededor
        .flatMap(porMesDevengado)
        .filter((x) => x.mes === month)
        .reduce((s, x) => s + x.monto, 0);

      // Esperado mensual: suma del precio del plan vigente de los activos (mensual).
      //
      // `plans.isActive` NO es un detalle: borrar un plan es desactivarlo (ver
      // `DELETE /plans/:id`), y la membresía se queda apuntando al plan muerto.
      // Sin este filtro, un club que borró su única tarifa seguía viendo «60 000
      // de lo esperado este mes» con la pantalla entera en blanco: se esperaba
      // el dinero de un plan que ya no se le puede cobrar a nadie.
      const activos = await db
        .select({ price: plans.price, type: plans.type })
        .from(memberships)
        .innerJoin(plans, eq(memberships.currentPlanId, plans.id))
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.status, 'activo'),
            eq(plans.isActive, true),
          ),
        );
      const esperadoMensual = activos
        .filter((a) => a.type === 'mensual')
        .reduce((s, a) => s + parseFloat(a.price), 0);

      return { month, recaudado, devengado, numPagos: pagos.length, esperadoMensual };
    },
  );

  // ── GET /reports/overdue — cartera vencida (morosos) ──────────────────────
  app.get(
    '/reports/overdue',
    { preHandler: [limitarPorIp('reports', 60, 60), requireRole(['owner', 'staff'])] },
    async (req, reply) => {
      const orgId = orgDelRequest(req);
      if (!orgId) return reply.code(400).send({ error: 'Sin club seleccionado.' });
      const today = todayStr();
      /**
       * ── Esto cuenta PERSONAS A LAS QUE HAY QUE COBRAR, no filas vencidas ──
       *
       * Se reportó así: «el panel dice 3 vencidos y en mi lista de alumnos solo
       * hay 2». Las dos cifras eran ciertas y contaban cosas distintas, porque
       * esta consulta miraba SOLO `memberships` y el roster mira `users`.
       *
       * Las dos diferencias, las dos reales:
       *
       *   · **El maestro tiene su propia membresía.** El roster excluye a los
       *     `owner` a propósito —la pantalla se llama «Alumnos» y verse a uno
       *     mismo entre su gente desconcierta, ver `GET /users`—, pero aquí
       *     entraba como uno más. Un club de dos alumnos con el maestro
       *     vencido decía 3, y ese tercero no estaba en ninguna lista.
       *   · **Quien tiene el acceso cortado.** El roster enseña por defecto
       *     solo a los activos. A alguien a quien YA le cortaste el acceso no
       *     lo estás persiguiendo para que pague: precisamente por eso se lo
       *     cortaste. Dejarlo en el contador es una alarma roja que no se puede
       *     bajar haciendo nada — y eso es lo que hacía que ni recargando
       *     cambiara el número.
       *
       * Con el `innerJoin` las dos pantallas contestan la misma pregunta. Y se
       * devuelve el NOMBRE, que es lo que faltaba para poder comprobar un
       * número que no cuadra sin abrir la base de datos.
       *
       * ── Y «vencido» lo decide `estado()`, como en todas las demás ──
       *
       * Esto miraba solo `vence_el < hoy`, filtraba `role != 'owner'` y
       * descartaba la membresía `retirado`. Tres diferencias con el roster, el
       * panel de estadísticas y la campana, y las tres se veían:
       *
       *   · el **auxiliar** con membresía entraba en la cuenta —no es alumno, y
       *     `role = 'student'` es el filtro de las otras tres pantallas—;
       *   · el alumno de **paquete o clase suelta que se quedó sin clases** no
       *     entraba: su plan no vence por fecha, así que `vence_el` es nulo o
       *     futuro, pero el filtro «vencido» del roster sí lo enseña;
       *   · `retirado` no lo excluye nadie más: a quien sale del club se le
       *     corta el acceso (`is_active`), y ese filtro ya está.
       */
      const rows = await req.db
        .select({
          userId: memberships.userId,
          fullName: users.fullName,
          venceEl: memberships.venceEl,
          clasesRestantes: memberships.clasesRestantes,
          currentPlanId: memberships.currentPlanId,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.orgId, orgId),
            // Los mismos dos filtros del roster (`GET /memberships`), de
            // `/reports/estadisticas` y de `generarAvisos`. Si allí cambian,
            // aquí también.
            eq(users.role, 'student'),
            eq(users.isActive, true),
          ),
        );

      return rows
        .filter((r) => estado(r, today) === 'vencido')
        .map((r) => ({
          userId: r.userId,
          fullName: r.fullName,
          venceEl: r.venceEl,
          currentPlanId: r.currentPlanId,
          // Quien se quedó sin clases con la fecha aún por delante (o sin
          // fecha) no lleva días vencido: lleva 0, y va al final de la lista.
          diasVencido:
            r.venceEl != null && r.venceEl < today
              ? Math.round((Date.parse(today) - Date.parse(r.venceEl)) / 86_400_000)
              : 0,
        }))
        .sort((a, b) => b.diasVencido - a.diasVencido);
    },
  );

  // ── GET /reports/estadisticas — el club de un vistazo ─────────────────────
  //
  // Una sola llamada con TODO lo que el maestro necesita para saber cómo va su
  // club: cuánto entra cada mes, en qué estado está su gente, quién viene a
  // clase y con qué planes y cinturones se queda. Va junto y no en cinco rutas
  // porque son cinco tarjetas de la misma pantalla, y pedirlas por separado
  // multiplicaría por cinco los viajes de un panel que se abre a diario.
  //
  // Las cuentas se hacen aquí, en memoria, y no con GROUP BY: el roster de un
  // club son decenas de personas, no millones de filas, y el código se lee.
  app.get(
    '/reports/estadisticas',
    { preHandler: [limitarPorIp('reports', 60, 60), requireRole(['owner', 'staff'])] },
    async (req, reply) => {
      const orgId = orgDelRequest(req);
      if (!orgId) return reply.code(400).send({ error: 'Sin club seleccionado.' });
      const db = req.db;

      const today = todayStr();
      const mes = today.slice(0, 7);
      const meses = ultimosMeses(6, mes);
      const desdeMeses = `${meses[0]}-01`;
      const desde30 = menosDias(today, 29);

      const [gente, locales, tarifas, pagos, checkins] = await Promise.all([
        db.select().from(users).where(deEsteClub(orgId)),
        db.select().from(memberships).where(eq(memberships.orgId, orgId)),
        db.select().from(plans).where(eq(plans.orgId, orgId)),
        // Un año hacia atrás, aunque el gráfico enseñe seis meses: un pago
        // viejo de varios meses puede seguir cubriendo uno de los que se ven.
        db
          .select({
            amount: payments.amount,
            paidAt: payments.paidAt,
            periodos: payments.periodos,
            periodoDesde: payments.periodoDesde,
            type: plans.type,
            durationDays: plans.durationDays,
          })
          .from(payments)
          .innerJoin(memberships, eq(payments.membershipId, memberships.id))
          .innerJoin(plans, eq(payments.planId, plans.id))
          .where(
            and(
              eq(memberships.orgId, orgId),
              gte(
                payments.paidAt,
                new Date(`${mesesAtras(mes, 12)}-01T00:00:00.000Z`),
              ),
            ),
          ),
        db
          .select({
            checkinDate: attendances.checkinDate,
            userId: memberships.userId,
          })
          .from(attendances)
          .innerJoin(memberships, eq(attendances.membershipId, memberships.id))
          .where(and(eq(memberships.orgId, orgId), gte(attendances.checkinDate, desde30))),
      ]);

      const alumnos = gente.filter((u) => u.role === 'student');
      const activos = alumnos.filter((u) => u.isActive);
      const memPorUsuario = new Map(locales.map((m) => [m.userId, m]));

      // ── Estado de la gente ──────────────────────────────────────────────
      const porEstado = { al_dia: 0, por_vencer: 0, vencido: 0, sin_plan: 0 };
      for (const a of activos) {
        const m = memPorUsuario.get(a.id);
        porEstado[
          estado(
            { venceEl: m?.venceEl ?? null, clasesRestantes: m?.clasesRestantes ?? null },
            today,
          )
        ]++;
      }

      // ── Dinero: seis meses, en caja y en devengado ──────────────────────
      // `total` es lo que ENTRÓ ese mes; `devengado`, lo que le CORRESPONDE.
      // Se separan porque quien paga tres meses de golpe no recauda el triple
      // ese mes: adelanta los dos siguientes.
      const recaudoPorMes = new Map(
        meses.map((m) => [m, { total: 0, devengado: 0, pagos: 0 }]),
      );
      for (const p of pagos) {
        const mesCaja = (p.paidAt ?? new Date()).toISOString().slice(0, 7);
        const caja = recaudoPorMes.get(mesCaja);
        if (caja) {
          caja.total += parseFloat(p.amount);
          caja.pagos++;
        }
        for (const trozo of porMesDevengado(p)) {
          const acc = recaudoPorMes.get(trozo.mes);
          if (acc) acc.devengado += trozo.monto;
        }
      }
      // Lo que DEBERÍA entrar cada mes. Cuenta solo a quien está al corriente de
      // pertenecer al club (membresía `activo`) y con un plan que siga vivo:
      // borrar un plan es desactivarlo, y la membresía sigue apuntando al plan
      // muerto. Sin las dos condiciones, un club recién vaciado seguía
      // esperando el dinero de una tarifa que ya no existe.
      const precioPlan = new Map(tarifas.map((p) => [p.id, p]));
      const esperadoMensual = activos.reduce((suma, a) => {
        const mem = memPorUsuario.get(a.id);
        if (mem?.status !== 'activo') return suma;
        const plan = precioPlan.get(mem.currentPlanId ?? '');
        if (!plan?.isActive || plan.type !== 'mensual') return suma;
        return suma + parseFloat(plan.price);
      }, 0);

      // ── Asistencia de los últimos 30 días ───────────────────────────────
      /**
       * ── La asistencia que se ENSEÑA es la de quien sigue en el club ──────
       *
       * Nada se borra: las filas de `attendances` siguen enteras, y la ficha de
       * cada persona sigue teniendo su historial completo. Lo que cambia es qué
       * se cuenta en esta pantalla, que es la que el maestro mira para saber
       * cómo va su club HOY.
       *
       * Un alumno que entrenó veintitrés veces y se fue en julio encabezaba el
       * podio en septiembre, tapando a los que sí vienen — y el maestro leía ese
       * nombre arriba del todo y creía que seguía apareciendo por el salón. Lo
       * mismo, más callado, con el promedio por día: la media salía inflada por
       * gente que ya no va a volver, así que «venimos a menos» no se notaba.
       *
       * El filtro es por persona ACTIVA y no por alumno activo: el maestro y sus
       * auxiliares también pasan lista de sí mismos, y sacarlos del recuento
       * sería otro cambio distinto que nadie pidió. Lo único que sale de aquí es
       * quien ya no está.
       */
      const enElClub = new Set(
        gente.filter((u) => u.isActive).map((u) => u.id),
      );
      const asistenciasVigentes = checkins.filter((c) => enElClub.has(c.userId));

      const porDia = new Map<string, number>();
      const porAlumno = new Map<string, number>();
      for (const c of asistenciasVigentes) {
        const d = c.checkinDate as string;
        porDia.set(d, (porDia.get(d) ?? 0) + 1);
        porAlumno.set(c.userId, (porAlumno.get(c.userId) ?? 0) + 1);
      }
      const diasConClase = porDia.size;
      const nombrePorId = new Map(gente.map((u) => [u.id, u.fullName]));

      // ── Planes y cinturones ─────────────────────────────────────────────
      const porPlan = new Map<string, number>();
      for (const a of activos) {
        const id = memPorUsuario.get(a.id)?.currentPlanId;
        if (id) porPlan.set(id, (porPlan.get(id) ?? 0) + 1);
      }
      const suyos = await cinturonesDe(
        db,
        await artesDe(db, orgId),
        activos.map((a) => a.id),
      );
      // Por arte y nombre: el «1.º dan» de judo no es el de taekwondo.
      const porCinturon = new Map<string, Cuenta>();
      for (const { art, name, color, secondaryColor, pattern } of [...suyos.values()].flat()) {
        if (!name) continue;
        const clave = `${art} ${name}`;
        const cuenta = porCinturon.get(clave);
        if (cuenta) cuenta.alumnos++;
        else porCinturon.set(clave, { art, name, color, secondaryColor, pattern, alumnos: 1 });
      }

      return {
        mes,
        alumnos: {
          total: alumnos.length,
          activos: activos.length,
          inactivos: alumnos.length - activos.length,
          nuevosEsteMes: alumnos.filter(
            (a) => (a.createdAt?.toISOString().slice(0, 7) ?? '') === mes,
          ).length,
          ...porEstado,
        },
        dinero: {
          recaudadoMes: recaudoPorMes.get(mes)?.total ?? 0,
          devengadoMes: Math.round(recaudoPorMes.get(mes)?.devengado ?? 0),
          pagosMes: recaudoPorMes.get(mes)?.pagos ?? 0,
          esperadoMensual,
          porMes: meses.map((m) => ({
            month: m,
            total: recaudoPorMes.get(m)?.total ?? 0,
            devengado: Math.round(recaudoPorMes.get(m)?.devengado ?? 0),
            pagos: recaudoPorMes.get(m)?.pagos ?? 0,
          })),
        },
        asistencia: {
          hoy: porDia.get(today) ?? 0,
          // `asistenciasVigentes` y no `checkins`: si el total contara a los
          // que ya no están y la curva de al lado no, las dos cifras de la
          // misma tarjeta se contradirían — y de ahí sale la sospecha de que
          // ninguna de las dos vale.
          total30: asistenciasVigentes.length,
          diasConClase,
          // Promedio POR DÍA CON CLASE, no por día del mes: dividir entre 30
          // castigaría a un club que abre tres veces por semana.
          promedioPorDia: diasConClase
            ? Math.round((asistenciasVigentes.length / diasConClase) * 10) / 10
            : 0,
          porDia: [...porDia.entries()]
            .map(([date, count]) => ({ date, count }))
            .sort((a, b) => (a.date < b.date ? -1 : 1)),
          masConstantes: [...porAlumno.entries()]
            .map(([userId, asistencias]) => ({
              userId,
              fullName: nombrePorId.get(userId) ?? '—',
              asistencias,
            }))
            .sort((a, b) => b.asistencias - a.asistencias)
            .slice(0, 5),
        },
        planes: tarifas
          .filter((p) => p.isActive)
          .map((p) => ({
            planId: p.id,
            name: p.name,
            type: p.type,
            price: p.price,
            alumnos: porPlan.get(p.id) ?? 0,
          }))
          .sort((a, b) => b.alumnos - a.alumnos),
        cinturones: [...porCinturon.values()].sort((a, b) => b.alumnos - a.alumnos),
      };
    },
  );

  // ── GET /reports/attendance?from&to — asistencia por día ──────────────────
  app.get(
    '/reports/attendance',
    { preHandler: [limitarPorIp('reports', 60, 60), requireRole(['owner', 'staff'])] },
    async (req, reply) => {
      const orgId = orgDelRequest(req);
      if (!orgId) return reply.code(400).send({ error: 'Sin club seleccionado.' });
      const q = req.query as { from?: string; to?: string };
      const today = todayStr();
      const from = q.from ?? `${today.slice(0, 7)}-01`;
      const to = q.to ?? today;

      /**
       * Solo la asistencia de quien sigue en el club, igual que en
       * `/reports/estadisticas`.
       *
       * No es un adorno de consistencia: esta ruta es la que llena la tarjeta
       * «presentes hoy» del panel, y la otra la misma cifra de la pantalla de
       * estadísticas. Con el filtro en una sola de las dos, el panel diría
       * nueve y las estadísticas ocho a un metro de distancia, y de ahí sale la
       * sospecha de que ninguna de las dos cuenta bien.
       *
       * Aquí el filtro va en la consulta y no en memoria porque el rango puede
       * ser de meses: no hay motivo para traerse filas que no se van a contar.
       */
      const rows = await req.db
        .select({ checkinDate: attendances.checkinDate })
        .from(attendances)
        .innerJoin(memberships, eq(attendances.membershipId, memberships.id))
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(users.isActive, true),
            gte(attendances.checkinDate, from),
            lte(attendances.checkinDate, to),
          ),
        );

      const porDia = new Map<string, number>();
      for (const r of rows) {
        const d = r.checkinDate as string;
        porDia.set(d, (porDia.get(d) ?? 0) + 1);
      }
      return {
        from,
        to,
        total: rows.length,
        hoy: porDia.get(today) ?? 0,
        porDia: [...porDia.entries()]
          .map(([date, count]) => ({ date, count }))
          .sort((a, b) => (a.date < b.date ? -1 : 1)),
      };
    },
  );

  // ── GET /reports/birthdays — quién cumple años HOY ────────────────────────
  //
  // Existe para que el maestro no tenga que acordarse. Es una pregunta que solo
  // tiene sentido contestada el día que toca, así que se resuelve en vivo.
  //
  // Desde la migración 0021 el cumpleaños TAMBIÉN avisa (`generarAvisos`): push
  // al maestro y felicitación al alumno. Pero sigue sin ser una tarea: ese
  // aviso solo es verdad el día que toca y al siguiente se va solo (`vigentes`).
  // Esta ruta cuenta a TODO el club activo —el auxiliar también cumple años—;
  // el aviso, solo a los alumnos, que son quienes tienen campana de club.
  //
  // La comparación va por MES Y DÍA, nunca por la fecha entera —esa solo
  // coincide el día que alguien nace—, y la hace PostgreSQL: traerse el club
  // entero para filtrarlo aquí sería descargar doscientas filas para quedarse
  // con ninguna casi todos los días.
  app.get(
    '/reports/birthdays',
    { preHandler: [limitarPorIp('reports', 60, 60), requireRole(['owner', 'staff'])] },
    async (req, reply) => {
      const orgId = orgDelRequest(req);
      if (!orgId) return reply.code(400).send({ error: 'Sin club seleccionado.' });
      const today = todayStr();
      // Con el 29 de febrero incluido los años no bisiestos: ver el módulo.
      const diasQueCuentan = nacimientosQueSeCelebran(today);

      const filas = await req.db
        .select({
          id: users.id,
          fullName: users.fullName,
          avatarUrl: columnaImagenLigera(users.avatarUrl),
          updatedAt: users.updatedAt,
          birthDate: users.birthDate,
        })
        .from(users)
        .where(
          and(
            eq(users.orgId, orgId),
            eq(users.isActive, true),
            inArray(sql`to_char(${users.birthDate}, 'MM-DD')`, diasQueCuentan),
          ),
        )
        .orderBy(asc(users.fullName));

      return filas.map((u) => ({
        userId: u.id,
        fullName: u.fullName,
        avatarUrl: direccionFoto(u),
        birthDate: u.birthDate,
        /** Los años que cumple HOY, que es el número que se dice en voz alta. */
        cumple: u.birthDate ? anosQueCumple(u.birthDate, Number(today.slice(0, 4))) : null,
      }));
    },
  );
}
