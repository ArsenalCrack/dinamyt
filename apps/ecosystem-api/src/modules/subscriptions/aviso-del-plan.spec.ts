/**
 * Cuántas veces se le dice a un club que su plan está por vencer, venció o se
 * lo suspendieron, y qué más le suena mientras tanto, contra PostgreSQL de
 * verdad: lo que se juzga es qué filas elige la consulta y qué marca queda, y
 * eso una base simulada no lo ve.
 *
 * El reloj se dispara cada mañana, así que cada prueba lo llama varios días
 * seguidos moviendo la marca hacia atrás, que es lo que haría el calendario.
 */
jest.mock('../../db', () => ({ db: {} }));
jest.mock('../../common/push', () => ({ enviarPushA: jest.fn() }));

import { eq } from 'drizzle-orm';
import { db } from '../../db';
import * as schema from '../../db/schema';
import { textoDelAviso, type TipoAvisoOrg } from '../../common/avisos-org';
import { enviarPushA } from '../../common/push';
import { baseDePrueba, type BaseDePrueba } from '../../../test/base-de-prueba';
import { MailerService } from '../auth/mailer.service';
import { OrgNotificationsService } from '../organizations/org-notifications.service';
import { SubscriptionsService } from './subscriptions.service';

jest.setTimeout(60000);

const id = (n: number) =>
  `e1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const maestro = id(1),
  federacion = id(10),
  club = id(11),
  planMembresias = id(20),
  suscripcion = id(30),
  deLaFederacion = id(31);

const DIA = 86_400_000;
const enDias = (n: number) => new Date(Date.now() + n * DIA);

describe('El aviso del plan · cuántas veces se dice', () => {
  let base: BaseDePrueba;
  let service: SubscriptionsService;
  const avisos = new OrgNotificationsService();
  const correo = jest.fn().mockResolvedValue(true);
  const celular = jest.mocked(enviarPushA);

  beforeAll(async () => {
    base = await baseDePrueba();
    // Los servicios usan el `db` del módulo: aquí hereda de la base en memoria.
    Object.setPrototypeOf(db, base.database);
    service = new SubscriptionsService(
      {
        habilitado: () => true,
        avisarVencimientoSuscripcion: correo,
      } as unknown as MailerService,
      avisos,
    );
  });
  afterAll(async () => {
    await base?.pg.close();
  });

  beforeEach(async () => {
    correo.mockClear();
    celular.mockClear();
    const { pg, database } = base;
    await pg.exec(
      'TRUNCATE ecosystem.users, ecosystem.organizations, ecosystem.subscription_plans CASCADE',
    );
    await database.insert(schema.users).values({
      id: maestro,
      email: 'maestro@example.invalid',
      fullName: 'Persona de prueba',
    });
    await database.insert(schema.organizations).values([
      { id: federacion, name: 'Federación de prueba', type: 'FEDERATION' },
      { id: club, name: 'Club de prueba', type: 'CLUB', parentId: federacion },
    ]);
    await database
      .insert(schema.orgMembers)
      .values({ userId: maestro, orgId: club, role: 'owner' });
    await database.insert(schema.subscriptionPlans).values({
      id: planMembresias,
      name: 'Plan de prueba',
      appsIncluded: ['membresias'],
    });
  });

  const suscribir = (
    datos: Partial<typeof schema.subscriptions.$inferInsert> = {},
  ) =>
    base.database.insert(schema.subscriptions).values({
      id: suscripcion,
      orgId: club,
      planId: planMembresias,
      status: 'ACTIVE',
      startsAt: enDias(-60),
      endsAt: enDias(-5),
      ...datos,
    });

  const fila = async (cual = suscripcion) =>
    (
      await base.database
        .select()
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.id, cual))
    )[0];

  /** Lo que el maestro ve hoy en su campana. */
  const campana = async () =>
    (await base.database.select().from(schema.orgNotifications))
      .filter((a) => !a.resolvedAt)
      .map((a) => a.kind);

  /** Corren las mañanas: la marca envejece un día y el reloj vuelve a sonar. */
  async function mananas(cuantas: number) {
    const avisadas: number[] = [];
    for (let i = 0; i < cuantas; i++) {
      const { lastReminderAt } = await fila();
      if (lastReminderAt) {
        await base.database
          .update(schema.subscriptions)
          .set({ lastReminderAt: new Date(lastReminderAt.getTime() - DIA) })
          .where(eq(schema.subscriptions.id, suscripcion));
      }
      avisadas.push((await service.avisarVencimientos()).avisadas);
    }
    return avisadas;
  }

  it('vencida: un aviso, y ninguno más aunque pase un mes', async () => {
    await suscribir();
    const avisadas = await mananas(30);
    expect(avisadas[0]).toBe(1);
    expect(avisadas.slice(1).every((n) => n === 0)).toBe(true);
    expect(correo).toHaveBeenCalledTimes(1);
    expect(await campana()).toEqual(['plan_vencido']);
  });

  it('antes de vencer sigue como estaba: una vez por semana', async () => {
    await suscribir({ endsAt: enDias(6) });
    expect(await mananas(8)).toEqual([1, 0, 0, 0, 0, 0, 0, 1]);
    // Cada uno sustituye al anterior: en la campana hay uno, no dos.
    expect(await campana()).toEqual(['plan_por_vencer']);
  });

  it('avisa que venció aunque ayer dijera que estaba por vencer', async () => {
    await suscribir({
      lastReminderAt: enDias(-1),
      lastReminderKind: 'POR_VENCER',
    });
    expect((await service.avisarVencimientos()).avisadas).toBe(1);
    expect((await fila()).lastReminderKind).toBe('VENCIDA');
  });

  it('suspendida: se le dice una vez, con su nombre y no como vencida', async () => {
    // Con la fecha por delante: hasta hoy se saltaba y el club se enteraba al
    // encontrar la puerta cerrada.
    await suscribir({ status: 'SUSPENDED', endsAt: enDias(20) });
    expect(await mananas(10)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(correo).toHaveBeenCalledWith(
      expect.objectContaining({ clase: 'SUSPENDIDA' }),
    );
    expect(await campana()).toEqual(['plan_suspendido']);
  });

  it('avisada como vencida y luego suspendida: es la misma noticia', async () => {
    await suscribir();
    await service.avisarVencimientos();
    await service.updateStatus(suscripcion, 'SUSPENDED');
    expect(await mananas(10)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('suspendida porque su federación paga por ella: no se le dice nada', async () => {
    await suscribir({ status: 'SUSPENDED' });
    await suscribir({
      id: deLaFederacion,
      orgId: federacion,
      endsAt: enDias(200),
    });
    expect((await service.avisarVencimientos()).revisadas).toBe(0);
    expect(await campana()).toEqual([]);
  });

  it('la que se dio por terminada a mano sigue callada', async () => {
    await suscribir({ status: 'EXPIRED' });
    expect((await service.avisarVencimientos()).revisadas).toBe(0);
  });

  it('el superadmin sí puede repetírselo a uno', async () => {
    await suscribir();
    await service.avisarVencimientos();
    const otra = await service.avisarVencimientos({
      soloId: suscripcion,
      forzar: true,
    });
    expect(otra.avisadas).toBe(1);
  });

  it('al reactivarla se apaga el aviso, y otra suspensión se vuelve a decir', async () => {
    await suscribir({ status: 'SUSPENDED', endsAt: enDias(20) });
    await service.avisarVencimientos();
    await service.updateStatus(suscripcion, 'ACTIVE');
    expect(await campana()).toEqual([]);
    expect((await fila()).lastReminderKind).toBeNull();

    await service.updateStatus(suscripcion, 'SUSPENDED');
    expect((await service.avisarVencimientos()).avisadas).toBe(1);
  });

  it('reactivar una que ya venció no reabre nada: no se repite el aviso', async () => {
    await suscribir({ status: 'SUSPENDED' });
    await service.avisarVencimientos();
    await service.updateStatus(suscripcion, 'ACTIVE');
    expect(await mananas(10)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('correr el vencimiento empieza de cero; corregir solo el monto, no', async () => {
    await suscribir();
    await service.avisarVencimientos();

    const { endsAt } = await fila();
    await service.update(suscripcion, {
      endsAt: endsAt.toISOString().slice(0, 10),
      totalAmount: '50000',
    });
    expect((await fila()).lastReminderKind).toBe('VENCIDA');

    await service.update(suscripcion, {
      endsAt: enDias(30).toISOString().slice(0, 10),
    });
    expect((await fila()).lastReminderKind).toBeNull();
    expect(await campana()).toEqual([]);
  });

  it('la lista de vencimientos del panel no enseña las suspendidas', async () => {
    await suscribir({ status: 'SUSPENDED' });
    expect(await service.vencimientos()).toEqual([]);
  });

  describe('lo demás del portal, en el celular', () => {
    const pasa = (kind: TipoAvisoOrg) => avisos.avisar({ orgId: club, kind });
    const vencida = { endsAt: enDias(-5) };
    const suspendida = { status: 'SUSPENDED', endsAt: enDias(20) } as const;

    it.each([
      ['vencido', vencida],
      ['suspendido', suspendida],
    ])('con el plan %s espera en la campana', async (_, datos) => {
      await suscribir(datos);
      await pasa('solicitud_entrada');
      await pasa('campeonato_invitacion');
      expect((await campana()).sort()).toEqual([
        'campeonato_invitacion',
        'solicitud_entrada',
      ]);
      expect(celular).not.toHaveBeenCalled();
    });

    it('lo de su plan suena igual', async () => {
      await suscribir();
      await service.avisarVencimientos();
      await pasa('plan_pagado');
      expect(celular).toHaveBeenCalledTimes(2);
    });

    it('al renovar vuelve a sonar', async () => {
      await suscribir();
      await service.update(suscripcion, {
        endsAt: enDias(30).toISOString().slice(0, 10),
      });
      await pasa('solicitud_entrada');
      expect(celular).toHaveBeenCalledTimes(1);
    });

    it('a quien nunca contrató le suena, y con la suscripción en revisión también', async () => {
      await pasa('solicitud_entrada');
      await suscribir({ status: 'PENDING_REVIEW', endsAt: enDias(30) });
      await pasa('solicitud_entrada');
      expect(celular).toHaveBeenCalledTimes(2);
    });

    it('cuenta el plan de su federación, para sonar y para callar', async () => {
      await suscribir();
      await suscribir({
        id: deLaFederacion,
        orgId: federacion,
        endsAt: enDias(200),
      });
      await pasa('solicitud_entrada');
      expect(celular).toHaveBeenCalledTimes(1);

      await base.database.delete(schema.subscriptions);
      await suscribir({ orgId: federacion });
      await pasa('solicitud_entrada');
      expect(celular).toHaveBeenCalledTimes(1);
    });
  });
});

describe('El aviso del plan · lo que dice', () => {
  const enviado = jest
    .fn<Promise<object>, [{ subject: string; html: string; text: string }]>()
    .mockResolvedValue({});

  /** El correo de verdad, con un cartero que solo apunta lo que le dan. */
  function cartero() {
    const mailer = new MailerService();
    Object.assign(mailer, { transporter: { sendMail: enviado } });
    return mailer;
  }

  const datos = {
    to: 'maestro@example.invalid',
    nombre: 'Persona de prueba',
    club: 'Club de prueba',
    plan: 'Plan de prueba',
    venceEl: '2027-01-15',
    dias: 20,
  };

  beforeEach(() => enviado.mockClear());

  it.each([
    ['POR_VENCER', 'vence el', 'renovarla'],
    ['VENCIDA', 'venció', 'renovarla'],
    ['SUSPENDIDA', 'está suspendida', 'reactivarla'],
  ] as const)('el correo de %s', async (clase, quePaso, verbo) => {
    await cartero().avisarVencimientoSuscripcion({ ...datos, clase });
    const { subject, html, text } = enviado.mock.calls[0][0];
    expect(subject).toContain(quePaso);
    expect(text).toContain(verbo);
    expect(html).toContain(quePaso);
  });

  it('a la suspendida no le habla de una fecha que todavía no llega', async () => {
    await cartero().avisarVencimientoSuscripcion({
      ...datos,
      clase: 'SUSPENDIDA',
    });
    const { subject, html, text } = enviado.mock.calls[0][0];
    // El mes y no el año: el pie del correo lleva el año en curso.
    for (const parte of [subject, html, text]) {
      expect(parte).not.toMatch(/vence|enero/i);
    }
  });

  it('en el celular, los dos cierres dicen a quién escribirle', () => {
    for (const tipo of ['plan_vencido', 'plan_suspendido'] as const) {
      expect(textoDelAviso(tipo, { club: 'Club de prueba' }).body).toMatch(
        /Escribe a \S+@\S+/,
      );
    }
  });
});
