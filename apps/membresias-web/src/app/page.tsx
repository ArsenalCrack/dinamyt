'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, mensajeError } from '@/lib/api';
import { rutaInicio, useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { claseEstado, claveEstado, fmtFecha, fmtMoneda } from '@/lib/formato';
import { useArtes, useFiltrosDeCinturon, type Cinturon } from '@/lib/cinturones';
import { useFiltros } from '@/lib/preferencias';
import { Avatar } from '@/components/Avatar';
import { CampoImagen } from '@/components/CampoImagen';
import { Cinturones } from '@/components/Cinturones';
import { ElegirArtes } from '@/components/ElegirArtes';
import { Filtros, type GrupoFiltro } from '@/components/Filtros';
import { LogoClub } from '@/components/LogoClub';
import { POR_PAGINA, Paginacion } from '@/components/Paginacion';
import { avisoError, avisoInfo, avisoOk } from '@/lib/toast';
import { Cargando } from '@/components/Cargando';

interface RosterItem {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  belts: Cinturon[];
  qr: string;
  status: string | null;
  venceEl: string | null;
  clasesRestantes: number | null;
  diasFaltantes: number | null;
  estado: string;
  /** En qué clase entrena. `null` = sin repartir, o club sin dividir. */
  groupId: string | null;
  groupName: string | null;
}
/** Una clase del club, para el filtro de arriba del roster. */
interface Clase {
  id: string;
  name: string;
}
/** Quien cumple años HOY. Ver `GET /reports/birthdays`. */
interface Cumple {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  cumple: number | null;
}
interface Revenue {
  /** Lo que ENTRÓ este mes, sin importar qué meses cubra. */
  recaudado: number;
  /** Lo que le CORRESPONDE a este mes, aunque se cobrara en otro. */
  devengado: number;
  esperadoMensual: number;
  numPagos: number;
  month: string;
}
interface Overdue {
  userId: string;
  /** Quién es. Viene para poder comprobar la cifra sin abrir la base. */
  fullName: string | null;
  venceEl: string;
  diasVencido: number;
}
interface Attendance {
  hoy: number;
  total: number;
}

/**
 * Cómo se mira el roster cuando nadie ha tocado nada: el club entero, por
 * nombre. Es también a lo que vuelve «Quitar todos».
 */
const FILTROS_INICIALES = {
  clase: '',
  estado: '',
  arte: '',
  cinturon: '',
  orden: 'nombre',
};

/** Los órdenes que entiende `GET /memberships` (ver `lib/filtros.ts` en la API). */
const ORDENES = [
  'nombre',
  'nombre_desc',
  'vence',
  'cinturon',
  'cinturon_desc',
  'reciente',
  'antiguo',
];
const ESTADOS = ['al_dia', 'por_vencer', 'vencido', 'sin_plan'];

/**
 * Lo guardado, puesto en su sitio.
 *
 * Viene de `localStorage`, o sea de una versión anterior de esta pantalla y de
 * un texto que cualquiera puede editar a mano. Un orden que ya no existe no
 * puede dejar el desplegable en blanco ni la lista vacía: se vuelve a lo de
 * siempre y no se le dice nada a nadie, porque no ha pasado nada.
 *
 * La CLASE no se comprueba aquí: cuáles existen se sabe cuando llegan las del
 * club, y de eso se encarga un efecto más abajo. Del arte y del cinturón, que
 * también son del club, se encarga `useFiltrosDeCinturon`.
 */
function normalizar(f: typeof FILTROS_INICIALES): typeof FILTROS_INICIALES {
  return {
    ...f,
    estado: ESTADOS.includes(f.estado) ? f.estado : '',
    orden: ORDENES.includes(f.orden) ? f.orden : 'nombre',
  };
}

export default function Panel() {
  const router = useRouter();
  const { t, idioma } = useI18n();
  const { user, club, cargando: cargandoSesion, esStaff, refrescar } = useAuth();
  const esMaestro = user?.role === 'owner' || user?.isSuperAdmin;
  const { artes } = useArtes();
  /** Un club recién nacido todavía no ha dicho qué enseña. */
  const faltanArtes = Boolean(esMaestro && club && artes.length === 0);

  /** Lo del club que se cambia aquí, cuando no hay portal: el escudo o las artes. */
  const [ajuste, setAjuste] = useState<'logo' | 'artes' | null>(null);
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [totalRoster, setTotalRoster] = useState(0);
  const [offset, setOffset] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  /** Lo que de verdad viajó a la API. Ver el temporizador de más abajo. */
  const [buscado, setBuscado] = useState('');
  const [revenue, setRevenue] = useState<Revenue | null>(null);
  const [overdue, setOverdue] = useState<Overdue[]>([]);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [cumples, setCumples] = useState<Cumple[]>([]);
  const [clases, setClases] = useState<Clase[]>([]);
  /**
   * Con qué se está mirando el roster: clase, estado de cobro, cinturón y
   * orden. Se recuerda de una visita a la siguiente, por persona y por
   * pantalla (ver `lib/preferencias.ts`); `listo` avisa de cuándo se acabó de
   * leer lo guardado, para no pedirle a la API una lista con los filtros de
   * nadie y otra medio segundo después con los de verdad.
   */
  const { filtros, cambiar, limpiar, listo } = useFiltros(
    'panel',
    FILTROS_INICIALES,
    user?.id,
    normalizar,
  );
  const { art, grade, usaCinturones, ...deCinturon } = useFiltrosDeCinturon(filtros, cambiar);
  /** Solo para fallos al CARGAR el panel; lo demás va por la nube flotante. */
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    try {
      const [r, rev, ov, at, cum] = await Promise.all([
        // Todo lo que se elige arriba viaja: el listado va por páginas, así
        // que filtrar u ordenar aquí acomodaría veinticinco alumnos de
        // doscientos. Ver `lib/filtros.ts` en la API.
        api.get<{ items: RosterItem[]; total: number }>('/memberships', {
          params: {
            limit: POR_PAGINA,
            offset,
            ...(buscado ? { q: buscado } : {}),
            ...(filtros.clase ? { groupId: filtros.clase } : {}),
            ...(filtros.estado ? { estado: filtros.estado } : {}),
            art,
            grade,
            orden: filtros.orden,
          },
        }),
        api.get<Revenue>('/reports/revenue'),
        api.get<Overdue[]>('/reports/overdue'),
        api.get<Attendance>('/reports/attendance'),
        api.get<Cumple[]>('/reports/birthdays'),
      ]);
      setRoster(r.data.items);
      setTotalRoster(r.data.total);
      setRevenue(rev.data);
      setOverdue(ov.data);
      setAttendance(at.data);
      setCumples(cum.data);
    } catch (e) {
      setError(mensajeError(e, t('comun.ninguno')));
    } finally {
      setCargando(false);
    }
  }, [offset, buscado, filtros, art, grade, t]);

  useEffect(() => {
    setOffset(0); // buscar o cambiar un filtro empieza por el principio
  }, [buscado, filtros]);

  /**
   * La clase guardada que ya no existe.
   *
   * El maestro puede borrar una clase, y el filtro se quedaría apuntando a
   * ella: un roster vacío sin nada que explique por qué. Se quita en cuanto se
   * sabe cuáles hay de verdad.
   */
  useEffect(() => {
    if (!filtros.clase || filtros.clase === 'ninguna' || clases.length === 0) return;
    if (!clases.some((c) => c.id === filtros.clase)) cambiar({ clase: '' });
  }, [clases, filtros.clase, cambiar]);

  useEffect(() => {
    const id = setTimeout(() => setBuscado(busqueda.trim()), 300);
    return () => clearTimeout(id);
  }, [busqueda]);

  useEffect(() => {
    if (cargandoSesion) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    // El panel del club es del staff; el alumno tiene su propia vista.
    if (!esStaff) {
      router.replace(rutaInicio(user));
      return;
    }
    // Sin los filtros guardados todavía leídos no se pide nada: la primera
    // lista sería la de nadie, y se vería cambiar sola un instante después.
    if (!listo) return;
    void cargar();
    // Las clases del club van aparte: no cambian entre búsquedas ni entre
    // páginas, así que no tienen por qué viajar con cada recarga del roster.
    void api
      .get<{ grupos: Clase[] }>('/schedule')
      .then((r) => setClases(r.data.grupos ?? []))
      .catch(() => setClases([]));
  }, [cargandoSesion, user, esStaff, router, cargar, listo]);

  /**
   * El escudo del club. Se refresca la sesión y no la pantalla: el club viaja
   * dentro de `/auth/me`, así que al recargarlo el logo cambia a la vez en la
   * barra, en el panel del alumno y en el carnet.
   */
  async function guardarLogo(logoUrl: string | null) {
    await api.patch('/mi-club', { logoUrl });
    await refrescar();
    setAjuste(null);
    avisoOk(t('logo.guardado'));
  }

  /**
   * Adelanta a mano el repaso diario de mensualidades: la API mira quién está
   * por vencer o vencido, le crea el aviso que verá en la campana y —a quien
   * haya dado permiso en su navegador— se lo manda al celular. No cobra nada ni
   * cambia ninguna fecha, y no repite el aviso que ya se dio hoy.
   *
   * El resultado se cuenta con palabras y no con dos números sueltos: «0 · 0»
   * no dejaba claro si el botón había fallado o si sencillamente no había a
   * quién avisar, que es lo normal a mitad de mes.
   */
  async function enviarAvisos() {
    try {
      const r = await api.post<{ creados: number; pushEnviados: number }>(
        '/notifications/run',
        {},
      );
      // «Ninguno» no es un éxito que celebrar ni un fallo: es información, y
      // por eso va en el tono neutro y no en verde.
      if (r.data.creados === 0) {
        avisoInfo(t('panel.avisosNinguno'));
      } else {
        avisoOk(
          `${t('panel.avisosCreados')}: ${r.data.creados} · ` +
            `${r.data.pushEnviados} ${t('panel.avisosPush')}`,
        );
      }
    } catch (e) {
      avisoError(mensajeError(e, t('panel.avisos')));
    }
  }

  if (cargandoSesion || cargando) {
    return (
      <main style={{ padding: '2rem' }}>
        <Cargando />
      </main>
    );
  }

  /** Para marcar la fila con el 🎂 sin recorrer la lista en cada alumno. */
  const cumpleHoy = new Set(cumples.map((c) => c.userId));

  /**
   * Lo que ofrece la barra de arriba.
   *
   * El estado de cobro va como fichas y no como desplegable a propósito: es el
   * filtro que se usa todos los días —«¿quién debe?»— y verlo abierto ahorra
   * dos toques cada vez. Los cinturones son once o veinte y las clases pueden
   * ser cuatro: esos sí van plegados.
   */
  const grupos: GrupoFiltro[] = [
    {
      clave: 'estado',
      etiqueta: t('filtros.pago'),
      valor: filtros.estado,
      onChange: (v) => cambiar({ estado: v }),
      tipo: 'chips',
      ancho: true,
      opciones: [
        { valor: '', etiqueta: t('filtros.todos') },
        { valor: 'al_dia', etiqueta: t('estado.al_dia') },
        { valor: 'por_vencer', etiqueta: t('estado.por_vencer') },
        { valor: 'vencido', etiqueta: t('estado.vencido') },
        { valor: 'sin_plan', etiqueta: t('estado.sin_plan') },
      ],
    },
    // El filtro por clase solo se dibuja si hay clases: en un club sin dividir
    // sería un desplegable con una sola opción.
    ...(clases.length > 0
      ? [
          {
            clave: 'clase',
            etiqueta: t('grupos.asignar'),
            valor: filtros.clase,
            onChange: (v: string) => cambiar({ clase: v }),
            tipo: 'menu' as const,
            opciones: [
              { valor: '', etiqueta: t('grupos.todas') },
              ...clases.map((c) => ({ valor: c.id, etiqueta: c.name })),
              { valor: 'ninguna', etiqueta: t('grupos.sinAsignar') },
            ],
          },
        ]
      : []),
    ...deCinturon.grupos,
    {
      clave: 'orden',
      etiqueta: t('filtros.orden'),
      valor: filtros.orden,
      onChange: (v) => cambiar({ orden: v }),
      tipo: 'menu',
      neutro: 'nombre',
      opciones: [
        { valor: 'nombre', etiqueta: t('orden.nombre') },
        { valor: 'nombre_desc', etiqueta: t('orden.nombre_desc') },
        { valor: 'vence', etiqueta: t('orden.vence') },
        ...deCinturon.ordenes,
        { valor: 'reciente', etiqueta: t('orden.reciente') },
      ],
    },
  ];

  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', padding: '1.5rem' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.25rem',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        {/* El escudo del club preside su propio panel. Es también donde se
            pone: el maestro lo ve en su pantalla de todos los días y no tiene
            que buscar una pantalla de ajustes que esta app no tiene. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
          <LogoClub src={club?.logoUrl} nombre={club?.name ?? 'DINAMYT'} size={46} />
          <div style={{ minWidth: 0 }}>
            <h1 className="display" style={{ fontSize: '1.5rem' }}>
              {club?.name ?? t('panel.titulo')}
            </h1>
            <p className="muted" style={{ fontSize: '0.75rem' }}>
              {t('panel.titulo')}
              {club?.city ? ` · ${club.city}` : ''}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* ── El escudo ──
              Aquí ya no se cambia si el club es del ecosistema: se pone UNA vez
              en la ficha del club del portal, que es de donde lo leen también
              Campeonatos y Academy. Con un botón a cada lado, el mismo club
              acababa con dos escudos distintos según por qué puerta se entrara.
              El club que usa Membresías por su cuenta lo sigue teniendo aquí, y
              con las artes que enseña pasa lo mismo. */}
          {esMaestro && club && !club.enElEcosistema && (
            <>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setAjuste(ajuste === 'logo' ? null : 'logo')}
                aria-expanded={ajuste === 'logo'}
              >
                {club.logoUrl ? t('logo.cambiar') : t('logo.poner')}
              </button>
              {!faltanArtes && (
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => setAjuste(ajuste === 'artes' ? null : 'artes')}
                  aria-expanded={ajuste === 'artes'}
                >
                  {t('artes.boton')}
                </button>
              )}
            </>
          )}
          <Link href="/estadisticas" className="btn btn-outline btn-sm">
            📊 {t('menu.estadisticas')}
          </Link>
          <button
            className="btn btn-outline btn-sm"
            onClick={enviarAvisos}
            title={t('panel.avisosAyuda')}
          >
            🔔 {t('panel.avisos')}
          </button>
        </div>
      </header>

      {ajuste === 'logo' && (
        <div className="card" style={{ padding: '1rem', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.7rem' }}>
            {t('logo.titulo')}
          </h2>
          <CampoImagen
            variante="logo"
            src={club?.logoUrl}
            nombre={club?.name ?? 'DINAMYT'}
            onCambiar={guardarLogo}
          />
        </div>
      )}
      {(ajuste === 'artes' || faltanArtes) && (
        <ElegirArtes alGuardar={() => setAjuste(null)} />
      )}

      {/* Solo un fallo al CARGAR el panel se queda escrito aquí; el resultado
          de una acción va por la nube flotante (ver lib/toast.ts). */}
      {error && (
        <p className="msg-error" style={{ marginBottom: '1rem' }}>
          {error}
        </p>
      )}

      {/* ── Quién cumple años hoy ──
          Aparece SOLO el día que hay alguno. Una tarjeta que dijera «hoy nadie
          cumple años» estaría en pantalla trescientos sesenta días al año para
          no decir nada, y acabaría siendo un trozo de panel que nadie mira —que
          es justo lo que le pasaría al aviso el día que sí importa—. */}
      {cumples.length > 0 && (
        <div
          className="card"
          style={{
            padding: '0.9rem 1rem',
            marginBottom: '1.25rem',
            borderColor: 'var(--gold)',
          }}
        >
          <div
            className="eyebrow"
            style={{ marginBottom: '0.6rem', color: 'var(--gold)' }}
          >
            🎂 {cumples.length === 1 ? t('panel.cumpleHoy') : t('panel.cumpleHoyVarios')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
            {cumples.map((c) => (
              <Link
                key={c.userId}
                href={`/alumnos/${c.userId}`}
                style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}
              >
                <Avatar src={c.avatarUrl} nombre={c.fullName} size={36} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: 'var(--gold)' }}>{c.fullName}</div>
                  {c.cumple != null && (
                    <div className="muted" style={{ fontSize: '0.72rem' }}>
                      {c.cumple} {t('panel.cumpleAnos')}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* El reparto vive en `globals.css` (`.panel-cifras`) y no aquí en línea:
          son tres anchos distintos con dos medias-consultas, y eso no cabe en
          un `style`. Ahí está contado por qué «en caja» se lleva la fila entera
          cuando solo caben dos columnas. */}
      <div className="panel-cifras">
        {/* ── Tres cifras, y cada una dice lo que es ──
            Antes la segunda línea era «$880.000 / $1.280.000 de lo esperado
            este mes» debajo de un número grande que decía $800.000, sin decir
            qué era ninguno de los tres: quien lo leía intentaba cuadrar los
            880.000 con los 800.000 de arriba y no podía, porque no salen el
            uno del otro. Son la CAJA del mes, lo que le CORRESPONDE al mes, y
            lo que DEBERÍA entrar — tres preguntas distintas. */}
        <div className="card" style={{ padding: '0.9rem' }} title={t('panel.cajaAyuda')}>
          <div className="muted" style={{ fontSize: '0.75rem' }}>
            {revenue?.month} · {t('panel.enCaja')}
          </div>
          <div
            className="mono"
            style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--gold)' }}
          >
            {fmtMoneda(revenue?.recaudado ?? 0)}
          </div>
          <div className="muted" style={{ fontSize: '0.72rem', marginTop: '0.25rem' }}>
            {t('panel.leToca')}:{' '}
            <span className="mono" style={{ color: 'var(--text)' }}>
              {fmtMoneda(revenue?.devengado ?? 0)}
            </span>{' '}
            {t('panel.deEsperados')}{' '}
            <span className="mono">{fmtMoneda(revenue?.esperadoMensual ?? 0)}</span>{' '}
            {t('panel.esperados')}
          </div>
        </div>
        {/* ── El número, y de quién ────────────────────────────────────────
            Un contador rojo que no cuadra con la lista de alumnos no se puede
            comprobar: hay que creérselo o abrir la base. Los nombres van en el
            `title`, así que basta dejar el cursor encima. Lo que se contaba de
            más eran el propio maestro y la gente con el acceso cortado; ver
            `GET /reports/overdue`. */}
        <div
          className="card"
          style={{ padding: '0.9rem' }}
          title={
            overdue.length
              ? overdue
                  .map((o) => `${o.fullName ?? o.userId} · ${o.diasVencido} d`)
                  .join('\n')
              : undefined
          }
        >
          <div className="muted" style={{ fontSize: '0.75rem' }}>
            {t('panel.vencidos')}
          </div>
          <div
            className="mono"
            style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--danger)' }}
          >
            {overdue.length}
          </div>
        </div>
        <Link href="/asistencia" className="card" style={{ padding: '0.9rem' }}>
          <div className="muted" style={{ fontSize: '0.75rem' }}>
            {t('asistencia.presentes')}
          </div>
          <div
            className="mono"
            style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--ok)' }}
          >
            {attendance?.hoy ?? 0}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--gold)' }}>
            {t('asistencia.titulo')} →
          </div>
        </Link>
      </div>

      {/* El roster va por páginas, así que necesita buscador SÍ o SÍ: sin él,
          el alumno de la página tres no aparece por ningún lado. Todo lo de
          esta barra lo resuelve la API, no el navegador. */}
      <Filtros
        busqueda={busqueda}
        onBuscar={setBusqueda}
        placeholder={t('pag.buscarAlumno')}
        grupos={grupos}
        total={totalRoster}
        plegarCon={offset}
        onLimpiar={limpiar}
      />

      {/* Arriba también, y no por simetría: al final de la lista solo lo
          encuentra quien ya bajó los quince, que es el trabajo que este
          control venía a ahorrar. Y el rótulo del medio —«16–30 de 213»— se
          lee antes de empezar, así se entra sabiendo cuánta gente hay. */}
      <Paginacion
        arriba
        offset={offset}
        limit={POR_PAGINA}
        total={totalRoster}
        onIr={setOffset}
      />

      {/* En el celular esta tabla deja de ser tabla: cada alumno pasa a ser
          una ficha que se lee hacia abajo, con la etiqueta de cada columna al
          lado del dato (ver `.tabla-apilable` en globals.css). Arrastrar de
          lado para enterarse de si alguien debe no es leer una lista. */}
      <div className="card tabla-scroll tabla-apilable-caja">
        <table className="tabla-apilable">
          <thead>
            <tr>
              <th>{t('panel.alumnos')}</th>
              {usaCinturones && <th>{t('comun.cinturon')}</th>}
              <th>{t('comun.estado')}</th>
              <th>
                {t('panel.vence')} / {t('panel.clases')}
              </th>
              <th>{t('panel.registrarPago')}</th>
            </tr>
          </thead>
          <tbody>
            {roster.length === 0 && (
              <tr data-vacio>
                <td colSpan={usaCinturones ? 5 : 4} className="muted" style={{ padding: '1rem' }}>
                  {buscado ? t('pag.sinResultados') : t('panel.sinAlumnos')}
                </td>
              </tr>
            )}
            {roster.map((a) => (
              <tr key={a.userId}>
                <td data-cabecera>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <Avatar src={a.avatarUrl} nombre={a.fullName} size={36} ampliable />
                    <div style={{ minWidth: 0 }}>
                      <Link
                        href={`/alumnos/${a.userId}`}
                        style={{ fontWeight: 600, color: 'var(--gold)' }}
                      >
                        {a.fullName}
                        {/* El mismo dato que la tarjeta de arriba, pegado a la
                            fila: el maestro que está cobrando ve ahí mismo que
                            hoy es el cumpleaños de quien tiene delante. */}
                        {cumpleHoy.has(a.userId) && (
                          <span title={t('panel.cumpleTitulo')}> 🎂</span>
                        )}
                      </Link>
                      <div className="muted" style={{ fontSize: '0.72rem' }}>
                        {a.email}
                        {a.groupName ? ` · ${a.groupName}` : ''}
                      </div>
                    </div>
                  </div>
                </td>
                {usaCinturones && (
                  <td data-etq={t('comun.cinturon')}>
                    <Cinturones belts={a.belts} />
                  </td>
                )}
                <td data-etq={t('comun.estado')}>
                  <span className={claseEstado(a.estado)}>{t(claveEstado(a.estado))}</span>
                </td>
                <td className="muted" data-etq={`${t('panel.vence')} / ${t('panel.clases')}`}>
                  {a.venceEl
                    ? `${fmtFecha(a.venceEl, idioma)}${
                        a.diasFaltantes != null ? ` (${a.diasFaltantes} d)` : ''
                      }`
                    : a.clasesRestantes != null
                      ? `${a.clasesRestantes} · ${t('panel.clases')}`
                      : '—'}
                </td>
                <td data-acciones>
                  {/* Cobrar es una acción con consecuencias —mueve fechas y
                      dinero—, así que vive en la ficha del alumno y en ningún
                      otro sitio. Tenerla también aquí era lo que hacía tan
                      fácil registrar el mismo pago dos y tres veces yendo y
                      viniendo entre pantallas. */}
                  <Link
                    href={`/alumnos/${a.userId}#cobrar`}
                    className="btn btn-gold btn-sm"
                  >
                    {t('panel.cobrar')} →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Paginacion offset={offset} limit={POR_PAGINA} total={totalRoster} onIr={setOffset} />
    </main>
  );
}
