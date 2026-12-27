'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  obtenerToken,
  sesionActual,
  misOrganizacionesAPI,
  crearClubHijoAPI,
  setOrgActivaAPI,
  eliminarOrgAPI,
  listMiembrosAPI,
  cambiarRolMiembroAPI,
  fijarRolesCampeonatosAPI,
  quitarMiembroAPI,
  bajasOrgAPI,
  readmitirMiembroAPI,
  olvidarBajaAPI,
  actualizarOrgInfoAPI,
  listarClubesAPI,
  invitarClubAPI,
  invitacionesClubEnviadasAPI,
  misInvitacionesClubAPI,
  responderInvitacionClubAPI,
  extraerError,
  urlImagen,
  type MiOrganizacion,
  type Miembro,
  type BajaOrg,
  type ClubBusqueda,
  type InvitacionClub,
} from '@/lib/api';
import { soloTelefono, comprimirAvatar, PROPS_CORREO,
  LIM,
} from '@/lib/validacion';
import {
  NOMBRE_PAPEL_CAMPEONATOS,
  ROLES_CLUB,
  ROLES_ORG,
  mandaEnLaOrg,
  nombreRol,
  papelesCampeonatosQueDa,
} from '@/lib/roles';
import { Avatar } from '@/components/Avatar';
import { useConfirmar, type PeticionConfirmar } from '@/components/Confirmar';
import { Aviso, type Mensaje } from '@/components/Aviso';
import { FilaMiembro } from '@/components/FilaMiembro';
import { CodigoYSolicitudes } from '@/components/CodigoYSolicitudes';
import { PaisCiudad } from '@/components/PaisCiudad';
import { usePreguntaArtes } from '@/components/PreguntaArtes';
import { Paginacion, usePorPagina } from '@/components/Paginacion';
import { Ampliable } from '@/components/VisorImagen';
import { useI18n } from '@/lib/i18n';
import { Cargando } from '@/components/Cargando';
import { Icono } from '@/components/Icono';
import { CatalogoGrados } from '@/components/CatalogoGrados';

const TIPO: Record<string, string> = {
  FEDERATION: 'Federación',
  LEAGUE: 'Liga',
  CLUB: 'Club',
  ACADEMY: 'Academia',
};

function esOrgGrande(type: string) {
  return type === 'FEDERATION' || type === 'LEAGUE';
}

/**
 * Panel del GESTOR (admin de organización o maestro de club).
 * - La organización (federación/liga) gestiona sus clubes: los crea o los
 *   INVITA (el maestro acepta o rechaza); agrega administradores y jueces.
 * - El club gestiona a su gente (maestros, coaches, competidores) y llena su
 *   ficha (sede, horarios, contacto) que ven todos sus miembros en «Mi club».
 */
export default function MiOrganizacionPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [orgs, setOrgs] = useState<MiOrganizacion[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  // Búsqueda y página de la lista de gente. El filtro lo hace el SERVIDOR:
  // buscar solo en lo ya descargado no encontraría a nadie de la página 4.
  const [totalMiembros, setTotalMiembros] = useState(0);
  const [busquedaGente, setBusquedaGente] = useState('');
  const [offsetGente, setOffsetGente] = useState(0);
  /** Ver también a quien perdió el acceso a Membresías. Apagado por defecto. */
  const [verSinAcceso, setVerSinAcceso] = useState(false);
  const [sinAcceso, setSinAcceso] = useState(0);
  /**
   * Quién salió del club, y si la bandeja está desplegada.
   *
   * Empieza plegada a propósito: la lista de gente es lo que se viene a mirar,
   * y una segunda lista abierta debajo con los que ya no están la duplica. El
   * botón lleva el número, que es lo único que hace falta ver para decidir si
   * abrirla.
   */
  const [bajas, setBajas] = useState<BajaOrg[]>([]);
  const [verBajas, setVerBajas] = useState(false);
  /** Sube tras cada acción sobre un miembro y hace que la lista se recargue. */
  const [recargaGente, setRecargaGente] = useState(0);
  const [msg, setMsg] = useState<Mensaje | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const { confirmar, dialogo } = useConfirmar();
  // Quién está mirando. Su propia fila no lleva ✕ ni desplegable de rol: el
  // servidor no le dejaría quitarse el mando y una pantalla que ofrece lo que
  // luego rechaza es peor que una que no lo ofrece.
  const yo = sesionActual()?.sub ?? null;
  /**
   * Cuánta gente por página. Veinte en monitor y quince en el teléfono: la
   * lista va a dos columnas a partir de `lg`, y quince dejaban una con ocho,
   * otra con siete y un hueco debajo. Ver `usePorPagina`.
   */
  const porPagina = usePorPagina();

  const [nuevoClub, setNuevoClub] = useState({ name: '', city: '', country: '' });
  const artes = usePreguntaArtes();

  // Ficha del club/organización seleccionada.
  const [ficha, setFicha] = useState({
    description: '',
    address: '',
    schedule: '',
    phone: '',
    email: '',
    city: '',
    country: '',
    logoUrl: '',
    red1: '',
    red2: '',
    /** Si el club sale en el directorio público de dinamyt.org. */
    isPublic: false,
  });

  // Invitaciones organización ↔ club.
  const [busquedaClub, setBusquedaClub] = useState('');
  const [clubesEncontrados, setClubesEncontrados] = useState<ClubBusqueda[]>([]);
  const [enviadas, setEnviadas] = useState<InvitacionClub[]>([]);
  const [recibidas, setRecibidas] = useState<InvitacionClub[]>([]);

  const cargar = useCallback(async () => {
    try {
      const [data, invs] = await Promise.all([
        misOrganizacionesAPI(),
        misInvitacionesClubAPI().catch(() => [] as InvitacionClub[]),
      ]);
      setOrgs(data);
      setRecibidas(invs);
      if (data.length > 0) setSel((cur) => cur ?? data[0].id);
    } catch (e) {
      setMsg({ tipo: 'error', texto: extraerError(e, 'No se pudieron cargar tus organizaciones.') });
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!obtenerToken()) {
      router.replace('/login');
      return;
    }
    void cargar();
  }, [router, cargar]);

  // La org seleccionada puede ser mía o una hija de una mía.
  const todas = orgs.flatMap((o) => [o, ...o.hijas.map((h) => ({ ...h, hijas: [] }) as unknown as MiOrganizacion)]);
  /**
   * ¿Hay algo que elegir en «Estructura»?
   *
   * Una sola organización y sin clubes debajo significa que no: la lista sería
   * un botón que selecciona lo que ya está seleccionado.
   */
  const nadaQueElegir = orgs.length === 1 && orgs[0].hijas.length === 0;

  const orgSel = todas.find((o) => o.id === sel) ?? null;
  const rolesPermitidos = orgSel
    ? esOrgGrande(orgSel.type)
      ? ROLES_ORG
      : ROLES_CLUB
    : ROLES_CLUB;

  useEffect(() => {
    if (!sel) return;
    const o = todas.find((x) => x.id === sel);
    setFicha({
      description: o?.description ?? '',
      address: o?.address ?? '',
      schedule: o?.schedule ?? '',
      phone: o?.phone ?? '',
      email: o?.email ?? '',
      city: o?.city ?? '',
      logoUrl: o?.logoUrl ?? '',
      country: o?.country ?? '',
      red1: o?.socialLinks?.[0] ?? '',
      red2: o?.socialLinks?.[1] ?? '',
      isPublic: o?.isPublic ?? false,
    });
    if (o && esOrgGrande(o.type)) {
      invitacionesClubEnviadasAPI(sel)
        .then(setEnviadas)
        .catch(() => setEnviadas([]));
    } else {
      setEnviadas([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, orgs]);

  /**
   * La lista de gente, en su propio efecto y con un respiro antes de
   * consultar.
   *
   * Lo de la espera no es cosmético: sin ella, escribir «Rodríguez» dispara
   * NUEVE consultas, y como cada una tarda lo suyo pueden volver desordenadas
   * — la de «Rodrí» llegando después que la de «Rodríguez» y pisando el
   * resultado bueno. Con 250 ms sale una sola cuando la persona deja de
   * teclear.
   */
  useEffect(() => {
    if (!sel) {
      setMiembros([]);
      setTotalMiembros(0);
      return;
    }
    const t = setTimeout(() => {
      listMiembrosAPI(sel, {
        search: busquedaGente,
        limit: porPagina,
        offset: offsetGente,
        incluirSinAcceso: verSinAcceso,
      })
        .then((p) => {
          setMiembros(p.items);
          setTotalMiembros(p.total);
          setSinAcceso(p.sinAcceso ?? 0);
        })
        .catch(() => {
          setMiembros([]);
          setTotalMiembros(0);
          setSinAcceso(0);
        });
    }, 250);
    return () => clearTimeout(t);
    // `porPagina` entra en la lista: girar el teléfono o partir la ventana
    // cambia cuántos caben, y sin recargar la lista se quedaría con los quince
    // de antes en una pantalla donde caben veinte.
  }, [sel, busquedaGente, offsetGente, recargaGente, verSinAcceso, porPagina]);

  /**
   * Al cambiar cuántos caben, se vuelve a la primera página.
   *
   * El desplazamiento es un número de FILAS (30 = «desde la treinta y uno»), y
   * ese número lo calculó el tamaño anterior. Con quince, la página 3 empieza
   * en la 30; con veinte, en la 30 no empieza ninguna. Quedarse ahí deja a
   * alguien en mitad de una página que el contador de abajo dice que no existe.
   */
  useEffect(() => {
    setOffsetGente(0);
  }, [porPagina]);

  /**
   * Las bajas del club. Aparte de la lista de gente porque no se pagina ni se
   * busca: son pocas y se leen enteras.
   *
   * Se recarga con `recargaGente` —el mismo contador que dispara `accion`—,
   * así que dar de baja a alguien lo hace aparecer aquí sin recargar la
   * página, y readmitirlo lo devuelve arriba.
   */
  useEffect(() => {
    if (!sel) {
      setBajas([]);
      return;
    }
    bajasOrgAPI(sel)
      .then(setBajas)
      .catch(() => setBajas([]));
  }, [sel, recargaGente]);

  /**
   * Elegir un club **vuelve a la página 1**.
   *
   * Sin esto: en un club con más gente de la que cabe en una página se pasa a
   * la 2, se cambia a otro club con cinco miembros, y ese sale VACÍO — porque
   * se le está pidiendo una página que no tiene. El mismo fallo que tenía el
   * panel de administración.
   */
  function elegirClub(id: string) {
    setSel(id);
    setOffsetGente(0);
    setBusquedaGente('');
    setVerSinAcceso(false);
    setVerBajas(false);
  }

  async function accion(fn: () => Promise<unknown>, ok: string, fallback: string) {
    setMsg(null);
    setOcupado(true);
    try {
      await fn();
      await cargar();
      if (sel) setRecargaGente((n) => n + 1);
      setMsg({ tipo: 'ok', texto: ok });
    } catch (e) {
      setMsg({ tipo: 'error', texto: extraerError(e, fallback) });
    } finally {
      setOcupado(false);
    }
  }

  /**
   * Lo mismo que `accion`, pero preguntando primero.
   *
   * Se pregunta por todo lo que le cambia a OTRA persona lo que puede hacer
   * —quitarla del club, cambiarle el rol— y por lo que apaga un club entero.
   * Lo que solo toca la ficha del propio club (guardarla, subir el escudo) se
   * queda sin pregunta: es un formulario con su botón, se ve lo que se cambió
   * y se vuelve a cambiar. Ver `components/Confirmar.tsx`.
   */
  async function confirmarYHacer(
    peticion: PeticionConfirmar,
    fn: () => Promise<unknown>,
    ok: string,
    fallback: string,
  ) {
    if (!(await confirmar(peticion))) return;
    await accion(fn, ok, fallback);
  }

  async function buscarClubes() {
    try {
      // Solo los que no cuelgan de nadie: a un club ya afiliado no se le
      // puede mandar una invitación, y el servidor la rechaza.
      const res = await listarClubesAPI(busquedaClub.trim() || undefined, true);
      // Solo clubes sin organización (los afiliados no se pueden invitar).
      setClubesEncontrados(res.filter((c) => !c.parentId && c.id !== sel));
    } catch {
      setClubesEncontrados([]);
    }
  }

  if (cargando) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6">
        <Cargando mensaje={t('org.cargando')} />
      </main>
    );
  }

  if (orgs.length === 0) {
    return (
      <main className="mx-auto min-h-screen max-w-2xl px-6 py-10">
        <Link href="/dashboard" className="btn btn-outline">
          {t('perfil.misApps')}
        </Link>
        <div className="card mt-4 p-8 text-center text-muted">
          <p className="mb-2 font-bold">{t('org.sinOrganizacion')}</p>
          <p className="mb-4 text-sm">
            ¿Eres maestro? Funda tu propio club y adminístralo desde aquí.
            ¿Diriges una federación? Pide al super administrador que te agregue
            como <strong>admin</strong>.
          </p>
          <Link href="/mi-club" className="btn btn-gold inline-block">
            Fundar mi club
          </Link>
        </div>
      </main>
    );
  }

  /**
   * Las federaciones y ligas que gestiono.
   *
   * El filtro era `myRole === 'admin'`, y era MÁS ESTRICTO QUE EL SERVIDOR:
   * `exigirAdminDe` acepta a cualquier gestor (`admin`, `owner`, `maestro`).
   * Quien fundó su liga y quedó como `owner` tenía permiso para invitar clubes
   * y ninguna pantalla desde donde hacerlo.
   */
  const federaciones = orgs.filter(
    (o) => esOrgGrande(o.type) && mandaEnLaOrg(o.myRole),
  );

  /**
   * Sobre QUÉ organización actúan «crear club» e «invitar club»: la
   * seleccionada arriba, no `federaciones[0]`.
   *
   * Con una sola federación daba igual. Con dos, los botones decían el nombre
   * de la primera y afiliaban a la primera aunque estuvieras mirando la
   * segunda — un club afiliado a la federación equivocada, sin ningún aviso, y
   * deshacerlo es sacarlo a mano.
   */
  const federacionActiva =
    orgSel && esOrgGrande(orgSel.type) && mandaEnLaOrg(orgSel.myRole)
      ? orgSel
      : null;
  // Un maestro que solo gestiona su club no "administra una organización":
  // su panel se llama por lo que es.
  const soloClubes = orgs.every((o) => !esOrgGrande(o.type));

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6">
      {/* ── Por qué aquí ya no hay campana ───────────────────────────────────
          Porque ahora vive en la BARRA, que sale en todas las pantallas — que
          era justo lo que esta copia venía a resolver cuando la barra no
          existía. Con las dos puestas salían dos campanas a la vez en esta
          pantalla, una encima de la otra. Ver `BarraPortal`. */}
      {/* La misma cabecera que el resto del portal (auditoría 003, nº 2): era
          un título dorado en minúscula, otra gramática para el mismo nivel. */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow mb-1">
            {t(soloClubes ? 'org.gestionClub' : 'org.gestionOrganizacion')}
          </p>
          <h1 className="display text-3xl">{t(soloClubes ? 'menu.miClub' : 'menu.miOrganizacion')}</h1>
          <p className="mt-2 text-sm text-muted">
            {soloClubes
              ? 'Tu club agrega a sus maestros, coaches y alumnos, y llena su ficha. Los jueces los asigna la organización o federación.'
              : 'La organización afilia clubes y agrega administradores y jueces; cada club agrega a sus maestros, coaches y alumnos.'}
          </p>
        </div>
        <Link href="/dashboard" className="btn btn-outline shrink-0">
          {t('perfil.misApps')}
        </Link>
      </header>

      {/* Flotante, y no un párrafo aquí arriba. La lista de gente está dos
          pantallas más abajo, y desde ahí este renglón no se veía nunca: se
          pulsaba la ✕, se confirmaba, y la pantalla parecía no hacer nada —
          con el motivo escrito fuera de la vista. Ver `Aviso`. */}
      <Aviso msg={msg} onCerrar={() => setMsg(null)} />

      {/* ── Invitaciones RECIBIDAS por mis clubes (aceptar / rechazar) ────── */}
      {recibidas.length > 0 && (
        <section className="card mb-5 p-5 border-gold">
          <h2 className="mb-2 text-lg font-semibold">Invitaciones para tu club</h2>
          <ul className="flex flex-col gap-2">
            {recibidas.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm border-line"
              >
                <span>
                  <strong>{inv.orgName}</strong>{' '}
                  <span className="badge ml-1">{TIPO[inv.orgType ?? ''] ?? inv.orgType}</span>{' '}
                  <span className="text-muted">
                    invita a tu club a afiliarse.
                  </span>
                </span>
                <span className="flex gap-2">
                  <button
                    onClick={() =>
                      void confirmarYHacer(
                        {
                          titulo: `¿Afiliar tu club a ${inv.orgName}?`,
                          detalle:
                            'Sus administradores podrán ver a tu gente y gestionar tu club junto contigo.',
                          textoOk: 'Aceptar la afiliación',
                        },
                        () => responderInvitacionClubAPI(inv.id, true),
                        'Invitación aceptada: tu club ya hace parte de la organización.',
                        'No se pudo aceptar.',
                      )
                    }
                    disabled={ocupado}
                    className="btn btn-gold"
                  >
                    Aceptar
                  </button>
                  <button
                    onClick={() =>
                      void confirmarYHacer(
                        {
                          titulo: `¿Rechazar la invitación de ${inv.orgName}?`,
                          detalle:
                            'La invitación desaparece. Si cambias de idea, tendrán que volver a invitarte.',
                          textoOk: 'Rechazar',
                          tono: 'peligro',
                        },
                        () => responderInvitacionClubAPI(inv.id, false),
                        'Invitación rechazada.',
                        'No se pudo rechazar.',
                      )
                    }
                    disabled={ocupado}
                    className="btn btn-outline"
                  >
                    Rechazar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Estructura: mis orgs y sus clubes ───────────────────────────
          ── Por qué ya no es una rejilla de dos columnas ──

          Porque tenía UNA sola tarjeta dentro. `lg:grid-cols-2` le daba media
          pantalla y dejaba la otra media en blanco, así que en un monitor esta
          sección se comía una franja entera para enseñar, casi siempre, un
          botón: el del club en el que ya estás. Ahora ocupa el ancho que
          necesita y nada más.

          ── Y por qué a veces no está ──

          Porque un selector con una sola opción no es un selector. El maestro
          de un club —que es el caso normal— tenía aquí una lista de un
          elemento, ya marcado, cuyo nombre estaba además en el título de la
          página dos líneas más arriba. Con algo que elegir (varias
          organizaciones, o clubes debajo) vuelve tal cual. */}
      {(!nadaQueElegir || federaciones.length > 0) && (
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-semibold">Estructura</h2>
          {!nadaQueElegir && (
          <ul className="flex flex-col gap-2">
            {orgs.map((o) => (
              <li key={o.id}>
                <button
                  onClick={() => elegirClub(o.id)}
                  className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm"
                  style={{ borderColor: sel === o.id ? 'var(--gold)' : 'var(--border)' }}
                >
                  {/* Envuelve en vez de empujar: un nombre de club largo
                      sacaba las insignias fuera del botón. */}
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <strong className="min-w-0 truncate">{o.name}</strong>
                    <span className="badge">{TIPO[o.type] ?? o.type}</span>
                    <span className="badge">{nombreRol(o.myRole)}</span>
                    {o.isActive === false && <span className="badge">Desactivada</span>}
                  </span>
                </button>
                {/* Clubes hijos */}
                {o.hijas.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-1.5 pl-5">
                    {o.hijas.map((h) => (
                      <li key={h.id} className="flex items-center gap-1.5">
                        <button
                          onClick={() => elegirClub(h.id)}
                          className="flex min-w-0 flex-1 items-center justify-between rounded-lg border px-3 py-1.5 text-left text-sm"
                          style={{ borderColor: sel === h.id ? 'var(--gold)' : 'var(--border)', opacity: h.isActive === false ? 0.6 : 1 }}
                        >
                          <span className="truncate">
                            ↳ {h.name}
                            {h.isActive === false && <span className="badge ml-2">Desactivado</span>}
                          </span>
                        </button>
                        <button
                          onClick={() =>
                            // Activar no se pregunta: devuelve el acceso, y
                            // equivocarse ahí no le quita nada a nadie.
                            h.isActive === false
                              ? void accion(
                                  () => setOrgActivaAPI(h.id, true),
                                  'Club activado.',
                                  'No se pudo cambiar.',
                                )
                              : void confirmarYHacer(
                                  {
                                    titulo: `¿Desactivar ${h.name}?`,
                                    detalle:
                                      'Su gente deja de entrar a las aplicaciones del club hasta que lo vuelvas a activar. Nadie pierde su ficha ni su historial.',
                                    textoOk: 'Desactivar',
                                    tono: 'peligro',
                                  },
                                  () => setOrgActivaAPI(h.id, false),
                                  'Club desactivado.',
                                  'No se pudo cambiar.',
                                )
                          }
                          disabled={ocupado}
                          className="btn btn-outline"
                        >
                          {h.isActive === false ? t('org.activar') : t('org.desactivar')}
                        </button>
                        <button
                          onClick={() =>
                            void confirmarYHacer(
                              {
                                titulo: `¿Eliminar ${h.name}?`,
                                detalle:
                                  'Desaparece del ecosistema y no se puede deshacer. Solo se puede si ya está vacío, sin miembros ni suscripciones. Si todavía tiene gente, desactívalo en su lugar.',
                                textoOk: 'Eliminar el club',
                                tono: 'peligro',
                              },
                              () => eliminarOrgAPI(h.id),
                              'Club eliminado.',
                              'No se pudo eliminar (debe estar vacío).',
                            )
                          }
                          disabled={ocupado}
                          className="btn btn-outline"
                          style={{ color: 'var(--danger)' }}
                          title={t('org.eliminarClub')}
                          aria-label={t('org.eliminarClub')}
                        >
                          <Icono nombre="cerrar" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          )}

          {/* Federación/liga: crear club propio o invitar uno existente */}
          {/* Se gestionan los clubes de la federación SELECCIONADA. Si hay
              varias y estás mirando un club, se dice cómo llegar en vez de
              esconder la sección: un botón que no está no se echa de menos,
              pero tampoco se encuentra. */}
          {federaciones.length > 0 && !federacionActiva && (
            <p
              className="mt-5 border-t pt-4 text-sm border-line text-muted"
            >
              Para crear o afiliar clubes, elige arriba tu{' '}
              {federaciones.length === 1
                ? `${TIPO[federaciones[0].type]?.toLowerCase() ?? 'organización'}: ${federaciones[0].name}`
                : 'federación o liga'}
              .
            </p>
          )}

          {federacionActiva && (
            <div className="mt-5 border-t pt-4 border-line">
              <h3 className="mb-2 text-sm font-semibold text-muted">
                Nuevo club de {federacionActiva.name}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-sm sm:col-span-2">
                  <span className="text-muted">Nombre del club *</span>
                  <input
                    name="club"
                    autoComplete="off"
                    className="mt-1"
                    maxLength={200}
                    value={nuevoClub.name}
                    onChange={(e) => setNuevoClub({ ...nuevoClub, name: e.target.value })}
                  />
                </label>
                {/* Del catálogo, igual que en la ficha: el club nace con su
                    país y su ciudad bien escritos y no hay que volver a
                    pasar por aquí a corregirlos. */}
                <PaisCiudad
                  pais={nuevoClub.country}
                  ciudad={nuevoClub.city}
                  onChange={(country, city) => setNuevoClub({ ...nuevoClub, country, city })}
                />
                {artes.pregunta}
              </div>
              <button
                onClick={() => {
                  const artIds = artes.responder();
                  if (!artIds) return;
                  void accion(
                    () =>
                      crearClubHijoAPI(federacionActiva.id, {
                        name: nuevoClub.name.trim(),
                        type: 'CLUB',
                        city: nuevoClub.city.trim() || undefined,
                        country: nuevoClub.country || undefined,
                        artIds,
                      }),
                    'Club creado.',
                    'No se pudo crear el club.',
                  );
                }}
                disabled={ocupado || !nuevoClub.name.trim()}
                className="btn btn-gold mt-3"
              >
                + Crear club
              </button>

              {/* Invitar un club existente (el maestro acepta o rechaza) */}
              <h3 className="mb-2 mt-5 text-sm font-semibold text-muted">
                {t('org.invitarClub')}
              </h3>
              {/* Un `<form role="search">`: Enter busca (antes solo el botón)
                  y el teclado del celular muestra «Buscar». */}
              <form
                role="search"
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void buscarClubes();
                }}
              >
                <input
                  enterKeyHint="search"
                  name="club"
                  autoComplete="off"
                  aria-label={t('org.buscarClub')}
                  placeholder={`${t('org.buscarClub')}…`}
                  maxLength={LIM.busqueda}
                  value={busquedaClub}
                  onChange={(e) => setBusquedaClub(e.target.value)}
                  className="min-w-0 flex-1"
                />
                <button type="submit" className="btn btn-outline">
                  Buscar
                </button>
              </form>
              {clubesEncontrados.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {clubesEncontrados.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm border-line"
                    >
                      <span className="min-w-0 truncate">
                        <strong>{c.name}</strong>
                        {c.city && (
                          <span className="text-muted"> · {c.city}</span>
                        )}
                      </span>
                      <button
                        onClick={() =>
                          void confirmarYHacer(
                            {
                              titulo: `¿Invitar a ${c.name} a afiliarse?`,
                              detalle:
                                'Le llega la invitación a su maestro, que la acepta o la rechaza. Nada cambia hasta que responda.',
                              textoOk: 'Enviar la invitación',
                            },
                            () => invitarClubAPI(federacionActiva.id, c.id),
                            'Invitación enviada al club: su maestro debe aceptarla.',
                            'No se pudo invitar.',
                          )
                        }
                        disabled={ocupado}
                        className="btn btn-gold"
                      >
                        Invitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {enviadas.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 text-xs text-muted">
                  {enviadas.map((inv) => (
                    <li key={inv.id}>
                      {inv.clubName}:{' '}
                      <span
                        className="badge"
                        style={
                          inv.status === 'ACEPTADA'
                            ? { borderColor: '#3ecf8e', color: '#3ecf8e' }
                            : inv.status === 'RECHAZADA'
                              ? { borderColor: 'var(--danger)', color: 'var(--danger)' }
                              : undefined
                        }
                      >
                        {inv.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {federacionActiva && (
        <CatalogoGrados
          key={federacionActiva.id}
          orgId={federacionActiva.id}
          ambito="federacion"
        />
      )}

      {/* ── Entrada al club: el código y las invitaciones ──────────────────
          Va ANTES de la lista de gente y no al final: quien está esperando
          entrar —o esperando que le respondan— es lo primero que hay que
          atender, y una bandeja escondida debajo de doscientos alumnos es una
          bandeja que nadie abre.

          Y va a lo ANCHO, fuera de la rejilla de dos columnas: son dos puertas
          con su lista de espera y un formulario de cuatro campos. En media
          pantalla los campos salían uno debajo de otro en una columna de
          cuatro dedos, con la mitad derecha del monitor en blanco — el mismo
          motivo por el que la ficha del club tiene su propia sección. */}
      {orgSel && (
        <div className="mt-5">
          <CodigoYSolicitudes key={orgSel.id} orgId={orgSel.id} />
        </div>
      )}

      {/* ── Miembros de la org seleccionada ───────────────────────────── */}
      <section className="card mt-5 p-5">
        <h2 className="mb-1 text-lg font-semibold">
          {orgSel ? `Gente de ${orgSel.name}` : 'Miembros'}
        </h2>
        {orgSel && (
          <p className="mb-3 text-xs text-muted">
            {esOrgGrande(orgSel.type)
              ? 'Quien ya está dentro. Aquí cambias su rol y editas su ficha; para sumar a alguien, invítalo desde «Entrada al club».'
              : 'Quien ya está dentro. Aquí cambias su rol y editas su ficha; para sumar a alguien, usa «Entrada al club»: tu código o una invitación.'}
          </p>
        )}
        {/* Al escribir se vuelve a la página 1: buscar desde la 4 diría «sin
            miembros» con los resultados esperando en la 1. */}
        <input
          name="buscar"
          autoComplete="off"
          value={busquedaGente}
          maxLength={LIM.busqueda}
          onChange={(e) => {
            setBusquedaGente(e.target.value);
            setOffsetGente(0);
          }}
          placeholder={t('org.buscarPh')}
          aria-label={t('org.buscarGente')}
          className="mb-3"
        />
        {/* El paso de páginas también ARRIBA. Al final solo lo encontraba
            quien ya había bajado la lista entera, que es el trabajo que este
            control venía a ahorrar; y el contador se lee antes de empezar,
            así se entra sabiendo cuánta gente hay. */}
        <Paginacion
          arriba
          offset={offsetGente}
          limit={porPagina}
          total={totalMiembros}
          onIr={setOffsetGente}
        />
        {/* Dos columnas en pantalla ancha. Con la lista paginada, una sola
          columna era una tira de dos pantallas de alto con la mitad derecha
          del monitor vacía; en el celular sigue siendo una. */}
      <ul className="mb-4 grid gap-2 lg:grid-cols-2">
          {miembros.map((m) => (
            <FilaMiembro
              key={m.memberId}
              miembro={m}
              asignables={rolesPermitidos}
              ocupado={ocupado}
              esUnoMismo={m.userId === yo}
              campeonatos={
                orgSel
                  ? {
                      disponibles: papelesCampeonatosQueDa(orgSel.type),
                      onGuardar: (roles) =>
                        void confirmarYHacer(
                          {
                            titulo: `¿Cambiar lo que ${m.fullName} es en Campeonatos?`,
                            detalle: (
                              <>
                                {roles.length
                                  ? `Pasa a ser ${roles
                                      .map((r) => NOMBRE_PAPEL_CAMPEONATOS[r] ?? r)
                                      .join(' + ')}. `
                                  : 'Vuelve a valer lo que dice su rol general. '}
                                Le llega la próxima vez que entre a Campeonatos.{' '}
                                <strong>
                                  Mientras Campeonatos no se actualice, allí solo
                                  cuenta el de más rango.
                                </strong>
                              </>
                            ),
                            textoOk: 'Guardar',
                          },
                          () => fijarRolesCampeonatosAPI(sel!, m.userId, roles),
                          'Papeles en Campeonatos guardados.',
                          'No se pudieron guardar los papeles en Campeonatos.',
                        ),
                    }
                  : undefined
              }
              onCambiarRol={(rol) =>
                void confirmarYHacer(
                  {
                    titulo: `¿Cambiar a ${m.fullName} a «${nombreRol(rol)}»?`,
                    detalle: (
                      <>
                        {mandaEnLaOrg(m.role) && !mandaEnLaOrg(rol)
                          ? `Dejará de administrar ${orgSel?.name ?? 'el club'}: no podrá editar la ficha, repartir el código de entrada ni ver a su gente. `
                          : `Cambia lo que puede hacer dentro de ${orgSel?.name ?? 'el club'} y en las aplicaciones. `}
                        <strong>
                          Y le reemplaza los roles de app que tuviera, que pasan a
                          salir de este.
                        </strong>
                      </>
                    ),
                    textoOk: 'Cambiar el rol',
                  },
                  () => cambiarRolMiembroAPI(sel!, m.userId, rol),
                  'Rol actualizado.',
                  'No se pudo cambiar el rol.',
                )
              }
              acciones={
                <>
                  {/* El gestor edita el perfil del miembro (nombre,
                      nacimiento, cinturón, tipo de sangre…) */}
                  {/* `shrink-0` en los tres: lo que cede el ancho es el
                      desplegable de rol, no los botones. Sin esto, en un
                      teléfono el «✎ Perfil» se estrujaba hasta partir su
                      etiqueta en dos líneas y la fila crecía a lo alto. */}
                  {/* ── La fila de uno mismo lleva a «Mi perfil» ───────────
                      Los datos de una persona se editan en UN sitio. Este
                      editor es el del maestro sobre SU gente; para uno mismo,
                      la puerta es `/perfil`, que además desbloquea los campos
                      de gestor a quien gestiona un club. Antes las dos puertas
                      salían aquí, una al lado de la otra, y llevaban a
                      formularios distintos sobre los mismos campos. Ver la
                      cabecera de `app/perfil/page.tsx`. */}
                  <Link
                    href={
                      m.userId === yo
                        ? '/perfil'
                        : `/mi-organizacion/miembro/${m.userId}`
                    }
                    className="btn btn-outline shrink-0 whitespace-nowrap"
                    style={{ padding: '0.4rem 0.7rem', fontSize: '0.85rem' }}
                    title={
                      m.userId === yo
                        ? 'Editar tus propios datos en Mi perfil'
                        : `Editar el perfil de ${m.fullName}`
                    }
                  >
                    {/* En pantalla estrecha solo el icono: «Perfil» son 44 px
                        que le hacen falta al nombre de al lado, y el `title` y
                        el `aria-label` siguen diciendo qué es. */}
                    <Icono nombre="lapiz" />
                    <span className="ml-1 hidden @xs:inline">
                      {m.userId === yo ? 'Mi perfil' : 'Perfil'}
                    </span>
                    <span className="sr-only">
                      {m.userId === yo ? 'Editar mi perfil' : 'Editar perfil'}
                    </span>
                  </Link>
                  {/* Tu fila no lleva ✕: el motivo lo dice la propia fila,
                      debajo del correo (`FilaMiembro`). */}
                  {m.userId === yo ? null : (
                  <button
                    onClick={() =>
                      void confirmarYHacer(
                        {
                          titulo: `¿Quitar a ${m.fullName} de ${orgSel?.name ?? 'el club'}?`,
                          // Ya no hace falta asustar con «habría que
                          // invitarla otra vez»: la baja queda guardada y se
                          // deshace desde «Dados de baja», con los mismos
                          // roles que tenía. Decir lo contrario haría que
                          // nadie se atreviera a usar el botón.
                          detalle: mandaEnLaOrg(m.role)
                            ? 'Es de quienes administran el club: al quitarla pierde su panel y deja de administrarlo. Queda en «Dados de baja», y desde ahí puedes devolvérselo con el mismo rol.'
                            : 'Sale de la lista y pierde el acceso a las aplicaciones del club. Su cuenta, su perfil y su historial siguen enteros, y queda en «Dados de baja» por si hay que devolverla.',
                          textoOk: 'Quitar del club',
                          tono: 'peligro',
                        },
                        () => quitarMiembroAPI(sel!, m.userId),
                        'Miembro quitado.',
                        'No se pudo quitar.',
                      )
                    }
                    disabled={ocupado}
                    className="btn btn-outline shrink-0"
                    style={{
                      color: 'var(--danger)',
                      padding: '0.4rem 0.7rem',
                      fontSize: '0.85rem',
                    }}
                    title={`Quitar a ${m.fullName} del club`}
                  >
                    <Icono nombre="cerrar" />
                    <span className="sr-only">{t('org.quitarDelClub')}</span>
                  </button>
                  )}
                </>
              }
            />
          ))}
          {miembros.length === 0 && (
            <li className="text-sm text-muted">
              {busquedaGente
                ? `Nadie coincide con «${busquedaGente}».`
                : 'Sin miembros todavía.'}
            </li>
          )}
        </ul>

        {/* La paginación cierra la lista, y ya no tiene debajo un formulario
            pegado a ella. Aquí vivía el «+ Añadir»: un correo, un rol y un
            botón que metía a la persona en el club en el acto, sin
            preguntarle. Se mudó a «Entrada al club» —que es donde está su
            pareja, el código— y ahora es una invitación de verdad: la persona
            la acepta o la rechaza. Ver `CodigoYSolicitudes.tsx`. */}
        <Paginacion
          offset={offsetGente}
          limit={porPagina}
          total={totalMiembros}
          onIr={setOffsetGente}
        />

        {/* Quien perdió el acceso a Membresías no entra en el número de arriba
            —ya no entrena, y contarlo infla «cuánta gente tiene mi club»—,
            pero tiene que poder alcanzarse: darlo de baja del club se hace
            desde esta misma lista. Solo sale cuando hay alguien. */}
        {(sinAcceso > 0 || verSinAcceso) && (
          <button
            type="button"
            className="mt-2 text-xs underline text-muted"
            onClick={() => {
              setVerSinAcceso((v) => !v);
              setOffsetGente(0);
            }}
          >
            {verSinAcceso
              ? 'Ocultar a quien no tiene acceso a Membresías'
              : `Ver también ${sinAcceso} sin acceso a Membresías`}
          </button>
        )}

        {/* ── Dados de baja ──────────────────────────────────────────────
            Antes esto no existía: quitar a alguien borraba su fila y la
            persona desaparecía de la pantalla sin fecha y sin rastro. No
            había forma de saber a quién le había pasado, ni cuándo, ni quién
            lo hizo, ni de deshacerlo — y el botón que lo provoca está a un
            dedo del que cambia el rol.

            Va plegada y con el número puesto: la lista de gente es lo que se
            viene a mirar, y una segunda lista abierta debajo con los que ya
            no están la duplicaría. */}
        {bajas.length > 0 && (
          <div className="mt-4 border-t pt-3 border-line">
            <button
              type="button"
              className="text-xs underline text-muted"
              onClick={() => setVerBajas((v) => !v)}
            >
              {verBajas
                ? 'Ocultar quién salió del club'
                : `Ver ${bajas.length} ${bajas.length === 1 ? 'persona que salió' : 'personas que salieron'} del club`}
            </button>

            {verBajas && (
              <ul className="mt-3 flex flex-col gap-2">
                {bajas.map((b) => (
                  <li
                    key={b.userId}
                    className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between border-line"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Avatar src={b.avatarUrl} nombre={b.fullName} size={34} ampliable />
                      <div className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
                        <p className="font-semibold">{b.fullName}</p>
                        <p className="text-xs text-muted">
                          {b.email}
                        </p>
                        {/* La fecha y el autor son la mitad del valor de esta
                            lista: «¿y éste por qué no está?» se contesta con
                            quién lo sacó y cuándo, no con un nombre suelto. */}
                        <p className="text-xs text-muted">
                          Era {nombreRol(b.role)} · salió el{' '}
                          {new Date(b.removedAt).toLocaleDateString()}
                          {b.removedByName ? ` · lo hizo ${b.removedByName}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        onClick={() =>
                          void confirmarYHacer(
                            {
                              titulo: `¿Devolver a ${b.fullName} a ${orgSel?.name ?? 'el club'}?`,
                              detalle: `Vuelve como ${nombreRol(b.role)}, con los mismos roles de aplicación que tenía y sin perder su antigüedad.`,
                              textoOk: 'Devolverle el club',
                            },
                            () => readmitirMiembroAPI(sel!, b.userId),
                            `${b.fullName} vuelve a estar en el club.`,
                            'No se pudo readmitir.',
                          )
                        }
                        disabled={ocupado}
                        className="btn btn-gold btn-sm"
                      >
                        Volver a agregar
                      </button>
                      {/* Olvidar no saca a nadie de ningún sitio: la persona ya
                          está fuera. Lo que borra es el recuerdo, y existe
                          porque una bandeja con las bajas de hace dos años
                          dentro deja de leerse. */}
                      <button
                        onClick={() =>
                          void confirmarYHacer(
                            {
                              titulo: `¿Quitar a ${b.fullName} de esta lista?`,
                              detalle:
                                'Solo se borra el recuerdo de la baja. La persona sigue fuera del club igual que ahora, y para devolvérselo habría que invitarla de nuevo.',
                              textoOk: 'Quitar de la lista',
                              tono: 'peligro',
                            },
                            () => olvidarBajaAPI(sel!, b.userId),
                            'Baja archivada.',
                            'No se pudo quitar de la lista.',
                          )
                        }
                        disabled={ocupado}
                        className="btn btn-outline btn-sm"
                        title={t('org.quitarBaja')}
                        aria-label={t('org.quitarBaja')}
                      >
                        <Icono nombre="cerrar" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Qué enseña y con qué cinturones. En una federación va arriba, con lo
          de sus clubes; en un club es parte de su ficha. */}
      {orgSel && !federacionActiva && (
        <CatalogoGrados
          key={orgSel.id}
          orgId={orgSel.id}
          ambito={esOrgGrande(orgSel.type) ? 'federacion' : 'club'}
        />
      )}

      {/* ── Ficha del club (la ven los miembros en «Mi club») ──────────────
          Sección propia y a lo ancho, no un apéndice colgado del final de la
          lista de gente. Son once campos: metidos en media pantalla salían uno
          debajo de otro en una columna de cuatro dedos de ancho, con la mitad
          derecha del monitor en blanco. */}
      {orgSel && (
        <section className="card mt-5 p-5">
          <h2 className="mb-1 text-lg font-semibold">Ficha de {orgSel.name}</h2>
          <p className="mb-4 text-xs text-muted">
            Esta información la ven todos los miembros en «Mi club»: escudo,
            sede, horarios, contacto y redes.
          </p>

          {/* ── El escudo del club ──
              Se pone AQUÍ y en ningún otro sitio. Membresías tenía su propio
              botón para cambiarlo y ya no: dos sitios donde poner la misma
              imagen son dos escudos distintos para el mismo club, según por
              qué puerta se entre. */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {ficha.logoUrl ? (
              <Ampliable src={ficha.logoUrl} alt={`Escudo de ${orgSel.name}`} logo>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urlImagen(ficha.logoUrl) ?? undefined}
                  alt={t('org.escudo')}
                  className="h-16 w-16 rounded-xl object-cover"
                  style={{ border: '2px solid var(--gold-dim)' }}
                />
              </Ampliable>
            ) : (
              <div
                className="flex h-16 w-16 items-center justify-center rounded-xl text-muted"
                style={{ background: 'var(--bg-elevated)', border: '2px dashed var(--border)' }}
              >
                <Icono nombre="escudo" tamano={28} />
              </div>
            )}
            <label className="btn btn-outline btn-sm cursor-pointer">
              {ficha.logoUrl ? 'Cambiar escudo' : 'Subir escudo'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void comprimirAvatar(f, 256).then((data) =>
                    setFicha((cur) => ({ ...cur, logoUrl: data })),
                  );
                }}
              />
            </label>
            {ficha.logoUrl && (
              <button
                type="button"
                onClick={() => setFicha((cur) => ({ ...cur, logoUrl: '' }))}
                className="btn btn-outline btn-sm"
              >
                Quitar escudo
              </button>
            )}
          </div>

          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="text-muted">{t('org.direccion')}</span>
              <input
                name="direccion"
                autoComplete="off"
                className="mt-1"
                value={ficha.address}
                maxLength={LIM.direccion}
                onChange={(e) => setFicha({ ...ficha, address: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">{t('org.telefonoDigitos')}</span>
              <input
                name="telefono"
                autoComplete="off"
                className="mt-1"
                type="tel"
                inputMode="tel"
                value={ficha.phone}
                maxLength={LIM.telefono}
                onChange={(e) => setFicha({ ...ficha, phone: soloTelefono(e.target.value) })}
              />
            </label>
            {/* País y ciudad, los dos del catálogo. Ver `components/PaisCiudad`:
                escritos a mano acababan en cuatro grafías de la misma ciudad, y
                Campeonatos agrupa comparando ese texto por valor exacto. */}
            <PaisCiudad
              pais={ficha.country}
              ciudad={ficha.city}
              onChange={(country, city) => setFicha({ ...ficha, country, city })}
            />
            <label className="block text-sm">
              <span className="text-muted">{t('org.correoContacto')}</span>
              <input
                name="correo"
                autoComplete="off"
                className="mt-1"
                {...PROPS_CORREO}
                value={ficha.email}
                onChange={(e) => setFicha({ ...ficha, email: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Red social (enlace)</span>
              <input
                name="red1"
                autoComplete="off"
                className="mt-1"
                type="url"
                value={ficha.red1}
                maxLength={LIM.url}
                onChange={(e) => setFicha({ ...ficha, red1: e.target.value })}
                placeholder="https://instagram.com/tuclub"
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Otra red social (enlace)</span>
              <input
                name="red2"
                autoComplete="off"
                className="mt-1"
                type="url"
                value={ficha.red2}
                maxLength={LIM.url}
                onChange={(e) => setFicha({ ...ficha, red2: e.target.value })}
                placeholder="https://facebook.com/tuclub"
              />
            </label>
          </div>

          <div className="mt-3 grid gap-x-6 gap-y-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="text-muted">Horarios de clase</span>
              <textarea
                name="horarios"
                autoComplete="off"
                className="mt-1"
                rows={3}
                value={ficha.schedule}
                maxLength={LIM.descripcion}
                onChange={(e) => setFicha({ ...ficha, schedule: e.target.value })}
                placeholder={'Lun-Mié-Vie 6-8pm (infantil)\nMar-Jue 8-10pm (adultos)'}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Descripción</span>
              <textarea
                name="descripcion"
                autoComplete="off"
                className="mt-1"
                rows={3}
                value={ficha.description}
                maxLength={LIM.descripcion}
                onChange={(e) => setFicha({ ...ficha, description: e.target.value })}
                placeholder="Qué se entrena, para quién, desde cuándo…"
              />
            </label>
          </div>

          {/* ── Directorio público ──
              Apagado por defecto y con la advertencia delante: la ficha lleva
              teléfono y dirección, y publicarlos tiene que ser un acto
              deliberado del maestro, no el efecto secundario de haber
              rellenado un formulario. Lo que se publica es la ficha de
              contacto del club — nunca su gente. */}
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              style={{ width: 'auto' }}
              checked={ficha.isPublic}
              onChange={(e) => setFicha({ ...ficha, isPublic: e.target.checked })}
            />
            <span>
              {t('org.enDirectorio')}
              <span className="block text-xs text-muted">
                Se publican el nombre, la ciudad, el contacto y el escudo. Tus
                alumnos no aparecen nunca.
              </span>
            </span>
          </label>

          <button
            onClick={() =>
              accion(
                () =>
                  actualizarOrgInfoAPI(sel!, {
                    description: ficha.description || null,
                    address: ficha.address || null,
                    schedule: ficha.schedule || null,
                    phone: ficha.phone || null,
                    email: ficha.email || null,
                    city: ficha.city || null,
                    country: ficha.country || null,
                    isPublic: ficha.isPublic,
                    logoUrl: ficha.logoUrl || null,
                    socialLinks: [ficha.red1.trim(), ficha.red2.trim()].filter(Boolean),
                  }),
                'Ficha guardada: tus miembros ya la ven en «Mi club».',
                'No se pudo guardar la ficha.',
              )
            }
            disabled={ocupado}
            className="btn btn-gold mt-4"
          >
            Guardar ficha
          </button>
        </section>
      )}

      {/* La pregunta de «¿seguro?». Una sola por pantalla: la dispara quien la
          necesite y se dibuja encima de todo. Ver `components/Confirmar.tsx`. */}
      {dialogo}
    </main>
  );
}
