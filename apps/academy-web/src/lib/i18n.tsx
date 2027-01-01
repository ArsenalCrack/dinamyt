'use client';

/**
 * Idiomas de la interfaz de Academy (i18n ligero, sin librerías externas).
 *
 * Mismo mecanismo y misma forma de clave que el portal y que Membresías: el
 * español es la fuente de verdad, TypeScript exige la versión inglesa de cada
 * clave, y la elección vive en `users.locale` —en el servidor— porque
 * `localStorage` no cruza subdominios. El diccionario sí es propio: las
 * pantallas de Academy hablan de cinturones, tareas y evaluaciones, y eso no
 * lo comparte con nadie.
 *
 * En un componente:  `const { t } = useI18n(); … t('menu.aprender')`
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

export type Idioma = 'es' | 'en';

export const IDIOMAS: { codigo: Idioma; etiqueta: string }[] = [
  { codigo: 'es', etiqueta: 'Español' },
  { codigo: 'en', etiqueta: 'English' },
];

const STORAGE_KEY = 'dinamyt_lang';

/**
 * ── LA COOKIE DEL IDIOMA, que cruza las cuatro webs ──────────────────────────
 *
 * El mismo problema que el tema, y la misma solucion: `localStorage` es POR
 * ORIGEN y las apps viven en subdominios distintos, asi que elegir ingles aqui
 * no se notaba en las otras tres. La copia en `users.locale` solo llega cuando
 * hay sesion y cuando contesta el servidor.
 *
 * Una cookie en el dominio padre (`.dinamyt.org`) la leen las cuatro, y viaja
 * en el acto. Ver el bloque equivalente en el modulo del tema.
 */
const COOKIE_IDIOMA = 'dinamyt_idioma';

function dominioDeLaCookie(): string {
  if (typeof location === 'undefined') return '';
  const host = location.hostname;
  if (host === 'localhost' || /^[\d.]+$/.test(host)) return '';
  const partes = host.split('.');
  // ⚠️ `>= 2` y no `> 2`. Aquí estaba el fallo de «el tema y el idioma no se
  // sincronizan»: el portal vive en `dinamyt.org` —DOS etiquetas—, así que era
  // la única de las cuatro webs que escribía esta cookie SIN dominio, y una
  // cookie sin dominio es de ese host y de nadie más. Elegir el modo claro o el
  // inglés EN EL PORTAL —que es justo donde está Configuración, o sea donde se
  // elige de verdad— no llegaba a Membresías ni a Campeonatos. Al revés sí
  // funcionaba, porque los subdominios tienen tres etiquetas: de ahí el «unas
  // veces cruza y otras no».
  return partes.length >= 2 ? `; domain=.${partes.slice(-2).join('.')}` : '';
}

/** Lo que eligio esta persona en CUALQUIERA de las cuatro webs, o `null`. */
/**
 * La firma de la cookie: `en~<id>`. Es el mismo mecanismo que el del tema, y
 * está por lo mismo — la cookie es del NAVEGADOR y no de la cuenta, así que sin
 * firma quien salía de una cuenta y entraba en otra se encontraba el idioma de
 * la anterior. Ver el bloque «DE QUIÉN ES LA ELECCIÓN» en el módulo del tema.
 */
const ANON = 'anon';

/** Quién está dentro AHORA. Lo fija `AplicarApariencia` al montar. */
let cuentaActual: string | null = null;

export function fijarCuentaIdioma(id: string | null): void {
  cuentaActual = id || null;
}

function brutoIdioma(): string | null {
  if (typeof document === 'undefined') return null;
  const m = new RegExp(`(?:^|; )${COOKIE_IDIOMA}=([^;]*)`).exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : null;
}

function partesIdioma(bruto: string | null): { valor: string; de: string } {
  if (!bruto) return { valor: '', de: '' };
  const i = bruto.indexOf('~');
  return i === -1
    ? { valor: bruto, de: ANON }
    : { valor: bruto.slice(0, i), de: bruto.slice(i + 1) || ANON };
}

export function idiomaDeLaCookie(): Idioma | null {
  // Sin la firma: para PINTAR da igual de quién sea.
  const { valor } = partesIdioma(brutoIdioma());
  return valor === 'es' || valor === 'en' ? valor : null;
}

/**
 * Borra el idioma guardado EN ESTE NAVEGADOR. La usa la salida de sesión, por
 * lo mismo que su gemela del tema: la siguiente persona que entre aquí no debe
 * heredar el idioma de la anterior. `users.locale` no se toca.
 */
export function olvidarIdiomaDeEsteNavegador(): void {
  if (typeof document === 'undefined') return;
  const dominio = dominioDeLaCookie();
  if (dominio) document.cookie = `${COOKIE_IDIOMA}=; path=/; max-age=0`;
  document.cookie = `${COOKIE_IDIOMA}=; path=/; max-age=0${dominio}`;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* modo incógnito: no había copia que borrar */
  }
}

function guardarIdiomaEnCookie(i: Idioma) {
  if (typeof document === 'undefined') return;
  const dominio = dominioDeLaCookie();
  // Y antes de escribir, se borra la copia SIN dominio que dejó la versión
  // anterior en `dinamyt.org`. Si no, quedan DOS cookies con este nombre —la
  // de host y la de dominio— y `document.cookie` devuelve las dos: el portal
  // seguiría leyendo la vieja para siempre, que es el fallo de arriba con otro
  // disfraz. Borrar sin dominio solo afecta a la de host: la identidad de una
  // cookie es (nombre, dominio, ruta).
  if (dominio) document.cookie = `${COOKIE_IDIOMA}=; path=/; max-age=0`;
  // Firmada con quien está dentro, como la del tema.
  document.cookie = `${COOKIE_IDIOMA}=${i}~${cuentaActual ?? ANON}; path=/; max-age=31536000; samesite=lax${dominio}`;
}

/**
 * `true` si esta persona ya eligio idioma EN ESTE navegador.
 *
 * Lo mira `AplicarApariencia` antes de imponer el de la cuenta: sin esto, la
 * respuesta del servidor —que puede ser mas vieja que el clic que se acaba de
 * dar— revertia la eleccion. En Campeonatos eso se veia clavado: se elegia
 * ingles y la pantalla volvia a espaniol sola, porque el idioma ni siquiera se
 * estaba guardando en la cuenta y el servidor contestaba `es-CO` cada vez.
 */
export function hayIdiomaElegido(): boolean {
  const { valor, de } = partesIdioma(brutoIdioma());
  if (valor !== 'es' && valor !== 'en') return false;
  // De OTRA cuenta no cuenta: que exista una elección en este navegador no
  // significa que sea de quien está dentro ahora.
  return de === ANON || !cuentaActual || de === cuentaActual;
}

/** `es-CO` → `es`. La columna guarda el locale entero; aquí basta el idioma. */
export function idiomaDeLocale(locale: string | null | undefined): Idioma {
  return (locale ?? '').toLowerCase().startsWith('en') ? 'en' : 'es';
}

// ─── Diccionario base (español) ──────────────────────────────────────────────
const es = {
  'app.nombre': 'DINAMYT Academy',

  // ── Navegación ──
  'menu.tablero': 'Tablero',
  'menu.aprender': 'Aprender',
  'menu.progreso': 'Mi progreso',
  'menu.evaluaciones': 'Evaluaciones',
  'menu.figuras': 'Figuras',
  'menu.notas': 'Mis notas',
  'menu.calendario': 'Calendario',
  'menu.maestro': 'Panel del maestro',
  'menu.admin': 'Administración',
  'menu.perfil': 'Mi perfil',
  'menu.salir': 'Salir',
  'menu.mas': 'Más',
  'menu.ecosistema': 'Ir a DINAMYT',
  'menu.ecosistemaAyuda': 'Tu cuenta, tu club y todas tus aplicaciones',
  'menu.avisos': 'Notificaciones',
  'menu.sinAvisos': 'Sin notificaciones todavía.',
  'menu.abrir': 'Abrir menú',
  'menu.cerrar': 'Cerrar menú',

  // ── Pie ──
  'pie.cuenta': 'Mi cuenta DINAMYT',
  'pie.privacidad': 'Privacidad',
  'pie.ayuda': '¿Necesitas ayuda?',
  'pie.tema': 'Tema',
  'pie.claro': 'Claro',
  'pie.oscuro': 'Oscuro',
  'pie.idioma': 'Idioma',
  'pie.derechos': 'Todos los derechos reservados.',
  'pie.obra': 'DINAMYT Academy es una obra protegida por el derecho de autor.',
  'pie.ia': 'Desarrollado con asistencia de inteligencia artificial.',

  'rol.superAdmin': 'Super admin',
  'rol.admin': 'Administrador',
  'rol.teacher': 'Maestro',
  'rol.student': 'Estudiante',
  'rol.ninguno': 'Miembro',

  // ── Login ──
  'login.eyebrow': 'Ecosistema DINAMYT',
  // Partido en dos: la segunda mitad va en oro, como en las otras tres.
  'login.titulo': 'Academy',
  'login.tituloAcento': 'del practicante',
  'login.subtitulo': 'Ingresa con tu cuenta del ecosistema.',
  'login.correo': 'Correo',
  'login.contrasena': 'Contraseña',
  'login.entrar': 'Entrar',
  'login.entrando': 'Entrando…',
  'login.error': 'No se pudo iniciar sesión.',
  'login.sso': 'Entrar con el portal DINAMYT',

  // ── Lo del arte marcial ──
  'academy.cinturon': 'Cinturón',
  'academy.grado': 'Grado',
  'academy.disciplina': 'Disciplina',
  'academy.estudiante': 'Estudiante',
  'academy.maestro': 'Maestro',
  'academy.tarea': 'Tarea',
  'academy.tareas': 'Tareas',
  'academy.evaluacion': 'Evaluación',
  'academy.nota': 'Nota',
  'academy.historial': 'Historial',
  'academy.pendiente': 'Pendiente',
  'academy.aprobado': 'Aprobado',
  'academy.entregado': 'Entregado',

  // ── El club abierto, y cuando ninguno se abre ──
  'club.estasEn': 'Estás en',
  'portal.miOrganizacion': 'Ir a «Mi organización»',
  'cerrada.SIN_PLAN.titulo': 'Academy no está en',
  'cerrada.SIN_PLAN.acento': 'tu plan',
  'cerrada.SIN_PLAN.texto':
    'Academy se abre con el plan de un club, y el del tuyo no la incluye o se venció.',
  'cerrada.SIN_PLAN.salida':
    'Si llevas el club, revísalo en DINAMYT. Si entrenas en él, eso le toca a quien lo lleva.',
  'cerrada.SIN_CLUB.titulo': 'Tu papel no abre',
  'cerrada.SIN_CLUB.acento': 'Academy',
  'cerrada.SIN_CLUB.texto':
    'Academy es para quien entrena, enseña o administra, y en tu club no figuras así.',
  'cerrada.SIN_CLUB.salida':
    'Si es un error, pídele a quien lleva el club que te cambie el papel en DINAMYT.',
  'cerrada.SIN_CLUBES.titulo': 'Todavía no hay',
  'cerrada.SIN_CLUBES.acento': 'clubes',
  'cerrada.SIN_CLUBES.texto':
    'Un club aparece en Academy la primera vez que entra alguien de él.',
  'cerrada.SIN_CLUBES.salida': 'Cuando entre el primero, podrás abrirlo desde aquí.',
  'cerrada.CLUB_AJENO.titulo': 'Ya no estás en',
  'cerrada.CLUB_AJENO.acento': 'este club',
  'cerrada.CLUB_AJENO.texto': 'El club que tenías abierto ya no te da entrada a Academy.',
  'cerrada.CLUB_AJENO.salida': 'Si es un error, habla con quien lo lleva.',
  'cerrada.SUSPENDIDO.titulo': 'Tu entrada está',
  'cerrada.SUSPENDIDO.acento': 'suspendida',
  'cerrada.SUSPENDIDO.texto':
    'Este club te cerró Academy. El resto de tu cuenta de DINAMYT sigue igual.',
  'cerrada.SUSPENDIDO.salida': 'Habla con quien lo lleva, que es quien puede devolvértela.',
  'cerrada.SIN_RESPUESTA.titulo': 'Academy no',
  'cerrada.SIN_RESPUESTA.acento': 'responde',
  'cerrada.SIN_RESPUESTA.texto':
    'No pudimos abrirla. Puede ser tu conexión o un problema nuestro.',
  'cerrada.SIN_RESPUESTA.salida': 'Inténtalo de nuevo en un momento.',
  'cerrada.entraste': 'Entraste como',
  'cerrada.entregas': 'Tus entregas y tus notas',
  'cerrada.guardadas': 'Guardadas',
  'cerrada.comprobar': 'Comprobar de nuevo',
  'cerrada.comprobando': 'Comprobando…',
  'cerrada.otroClub': 'Abrir otro club',

  // ── Portada ──
  'portada.texto':
    'El programa técnico de tu arte marcial, cinturón a cinturón: el material de tu ' +
    'maestro, sus evaluaciones y tu camino hasta el cinturón negro.',

  // ── Artes y cinturones, que salen del portal ──
  'cinturon.sin': 'Sin cinturón',
  'cinturon.todos': 'Todos los cinturones',
  'cinturon.fuera': 'No está en la lista del club',
  'aprender.tuCinturon': 'Tu cinturón:',
  'aprender.cinturonFuera':
    'No está en la lista de tu club. Mientras te ponen uno de ella, ves lo del primero.',
  'aprender.vacio': 'Todavía no hay material publicado.',
  'admin.tuClub': 'Tu club',
  'admin.personas': 'Personas',
  'admin.personasTexto': 'Quién está en el club y con qué papel se decide en DINAMYT.',
  'admin.persona': 'Persona',
  'admin.papel': 'Papel',
  'admin.entrena': 'Entrena',
  'admin.suspendida': 'Suspendida',
  'admin.suspender': 'Suspender',
  'admin.reactivar': 'Reactivar',
  'admin.artes': 'Artes y maestros',
  'admin.artesTexto': 'Las artes del club y sus cinturones se cambian en DINAMYT.',
  'admin.sinCinturones': 'Sin cinturones.',
  'admin.queEnsena': 'Qué enseña cada maestro',
  'admin.queEnsenaTexto':
    'Cada uno publica y califica solo en las suyas. Quien administra el club, en todas.',
  'admin.sinMaestros': 'Todavía no hay maestros. Se les pone ese papel en DINAMYT.',
  'maestro.unidades': 'Unidades',
  'maestro.archivoSubido':
    'El archivo que subiste se queda como está. Para cambiarlo, elimina esta unidad y publica otra.',
  'alumnos.vacio': 'Todavía no hay alumnos.',
  'alumnos.agregar': 'Agregar alumno a {arte}',
  'alumnos.elegir': 'Elegir alumno',
  'alumnos.agregarBoton': 'Agregar',
  'alumnos.agregarTexto': 'Queda en su ficha de DINAMYT.',
  'alumnos.agregarCinturon': 'Su cinturón se lo pones después, con «Ascender».',
  'ascenso.ascender': 'Ascender',
  'ascenso.titulo': 'Ascender a {nombre}',
  'ascenso.ahora': 'Ahora:',
  'ascenso.nuevo': 'Nuevo cinturón',
  'ascenso.notas': 'Notas del examen (opcional)',
  'ascenso.queda': 'Queda en su ficha de DINAMYT.',
  'ascenso.hecho': '{nombre} ascendió a {cinturon}.',
  'ascenso.subirCertificado': 'Subir su certificado',
  'ascenso.ultimo': 'Último ascenso',
  'ascenso.quien': 'Los cinturones los pone quien gestiona el club.',
  'progreso.sinAscensos': 'Todavía no hay ascensos. Aquí quedará cada uno, con su certificado.',
  'tablero.sinArte': 'Alumnos sin arte',
  'tablero.sinArteTexto': 'No ven nada en Academy hasta que tengan una.',
  'tablero.ponersela': 'Ponérsela',
  'sinArte.alumno': 'Todavía no tienes un arte marcial en este club.',
  'sinArte.alumnoTexto':
    'Te la pone quien lleva el club. Desde ese momento verás aquí tu material y tus tareas.',
  'sinArte.club': 'El club todavía no ha elegido sus artes marciales.',
  'sinArte.clubTexto': 'Se eligen en DINAMYT, con sus cinturones, y aparecen aquí solas.',
  'ubicar.titulo': 'Por ubicar',
  'ubicar.texto':
    'Son de cinturones que la lista del club ya no trae. Los alumnos no los ven hasta ' +
    'que elijas para cuál son ahora.',
  'ubicar.estaba': 'estaba en {cinturon}',
  'ubicar.elegir': 'Elegir cinturón',

  // ── Comunes ──
  'comun.cargando': 'Cargando…',
  'comun.guardar': 'Guardar',
  'comun.guardando': 'Guardando…',
  'comun.guardado': 'Guardado.',
  'comun.cancelar': 'Cancelar',
  'comun.cerrar': 'Cerrar',
  'comun.volver': 'Volver',
  'comun.error': 'Algo salió mal.',
  'comun.reintentar': 'Reintentar',
  'comun.sinDatos': 'Todavía no hay nada aquí.',
} as const;

export type ClaveTexto = keyof typeof es;

// ─── Inglés ──────────────────────────────────────────────────────────────────
//
// «Cinturón» es *belt* y «maestro» es *Master*, no *Teacher*: son el vocabulario
// del arte marcial, y quien lee en inglés los espera así. «Figuras» son *forms*
// —el nombre que tienen en competición—, no *figures*, que sería una cifra.
const en: Record<ClaveTexto, string> = {
  'app.nombre': 'DINAMYT Academy',

  'menu.tablero': 'Dashboard',
  'menu.aprender': 'Learn',
  'menu.progreso': 'My progress',
  'menu.evaluaciones': 'Assessments',
  'menu.figuras': 'Forms',
  'menu.notas': 'My grades',
  'menu.calendario': 'Calendar',
  'menu.maestro': "Master's panel",
  'menu.admin': 'Administration',
  'menu.perfil': 'My profile',
  'menu.salir': 'Sign out',
  'menu.mas': 'More',
  'menu.ecosistema': 'Go to DINAMYT',
  'menu.ecosistemaAyuda': 'Your account, your club and all your apps',
  'menu.avisos': 'Notifications',
  'menu.sinAvisos': 'No notifications yet.',
  'menu.abrir': 'Open menu',
  'menu.cerrar': 'Close menu',

  'pie.cuenta': 'My DINAMYT account',
  'pie.privacidad': 'Privacy',
  'pie.ayuda': 'Need help?',
  'pie.tema': 'Theme',
  'pie.claro': 'Light',
  'pie.oscuro': 'Dark',
  'pie.idioma': 'Language',
  'pie.derechos': 'All rights reserved.',
  'pie.obra': 'DINAMYT Academy is a work protected by copyright.',
  'pie.ia': 'Built with the help of artificial intelligence.',

  'rol.superAdmin': 'Super admin',
  'rol.admin': 'Administrator',
  'rol.teacher': 'Master',
  'rol.student': 'Student',
  'rol.ninguno': 'Member',

  'login.eyebrow': 'DINAMYT ecosystem',
  'login.titulo': 'Academy',
  'login.tituloAcento': "for the practitioner",
  'login.subtitulo': 'Sign in with your ecosystem account.',
  'login.correo': 'Email',
  'login.contrasena': 'Password',
  'login.entrar': 'Sign in',
  'login.entrando': 'Signing in…',
  'login.error': 'Could not sign in.',
  'login.sso': 'Sign in with the DINAMYT portal',

  'academy.cinturon': 'Belt',
  'academy.grado': 'Rank',
  'academy.disciplina': 'Discipline',
  'academy.estudiante': 'Student',
  'academy.maestro': 'Master',
  'academy.tarea': 'Assignment',
  'academy.tareas': 'Assignments',
  'academy.evaluacion': 'Assessment',
  'academy.nota': 'Grade',
  'academy.historial': 'History',
  'academy.pendiente': 'Pending',
  'academy.aprobado': 'Passed',
  'academy.entregado': 'Submitted',

  'club.estasEn': 'You are in',
  'portal.miOrganizacion': 'Go to “My organization”',
  'cerrada.SIN_PLAN.titulo': 'Academy is not in',
  'cerrada.SIN_PLAN.acento': 'your plan',
  'cerrada.SIN_PLAN.texto':
    "Academy opens with a club's plan, and your club's plan doesn't include it or has expired.",
  'cerrada.SIN_PLAN.salida':
    'If you run the club, check it in DINAMYT. If you train there, ask whoever runs it.',
  'cerrada.SIN_CLUB.titulo': "Your role doesn't open",
  'cerrada.SIN_CLUB.acento': 'Academy',
  'cerrada.SIN_CLUB.texto':
    "Academy is for those who train, teach or manage, and your club doesn't list you as any of them.",
  'cerrada.SIN_CLUB.salida':
    'If that is a mistake, ask whoever runs the club to change your role in DINAMYT.',
  'cerrada.SIN_CLUBES.titulo': 'There are no',
  'cerrada.SIN_CLUBES.acento': 'clubs yet',
  'cerrada.SIN_CLUBES.texto':
    'A club shows up in Academy the first time one of its members signs in.',
  'cerrada.SIN_CLUBES.salida': 'Once the first one does, you can open it from here.',
  'cerrada.CLUB_AJENO.titulo': 'You are no longer in',
  'cerrada.CLUB_AJENO.acento': 'this club',
  'cerrada.CLUB_AJENO.texto': 'The club you had open no longer lets you into Academy.',
  'cerrada.CLUB_AJENO.salida': 'If that is a mistake, talk to whoever runs it.',
  'cerrada.SUSPENDIDO.titulo': 'Your access is',
  'cerrada.SUSPENDIDO.acento': 'suspended',
  'cerrada.SUSPENDIDO.texto':
    'This club closed Academy for you. The rest of your DINAMYT account is unchanged.',
  'cerrada.SUSPENDIDO.salida': 'Talk to whoever runs it: they can give it back to you.',
  'cerrada.SIN_RESPUESTA.titulo': 'Academy is not',
  'cerrada.SIN_RESPUESTA.acento': 'responding',
  'cerrada.SIN_RESPUESTA.texto':
    "We couldn't open it. It may be your connection or a problem on our side.",
  'cerrada.SIN_RESPUESTA.salida': 'Try again in a moment.',
  'cerrada.entraste': 'Signed in as',
  'cerrada.entregas': 'Your work and grades',
  'cerrada.guardadas': 'Saved',
  'cerrada.comprobar': 'Check again',
  'cerrada.comprobando': 'Checking…',
  'cerrada.otroClub': 'Open another club',

  'portada.texto':
    "Your martial art's program, belt by belt: your Master's material, their assessments " +
    'and your way up to black belt.',

  'cinturon.sin': 'No belt yet',
  'cinturon.todos': 'All belts',
  'cinturon.fuera': "Not on the club's list",
  'aprender.tuCinturon': 'Your belt:',
  'aprender.cinturonFuera':
    "It is not on your club's list. Until they give you one from it, you see what the first belt sees.",
  'aprender.vacio': 'No material has been published yet.',
  'admin.tuClub': 'Your club',
  'admin.personas': 'People',
  'admin.personasTexto': 'Who is in the club, and in what role, is decided in DINAMYT.',
  'admin.persona': 'Person',
  'admin.papel': 'Role',
  'admin.entrena': 'Trains',
  'admin.suspendida': 'Suspended',
  'admin.suspender': 'Suspend',
  'admin.reactivar': 'Reinstate',
  'admin.artes': 'Arts and Masters',
  'admin.artesTexto': "The club's arts and their belts are changed in DINAMYT.",
  'admin.sinCinturones': 'No belts.',
  'admin.queEnsena': 'What each Master teaches',
  'admin.queEnsenaTexto':
    'Each one publishes and grades only in their own. Whoever manages the club, in all of them.',
  'admin.sinMaestros': 'No Masters yet. That role is set in DINAMYT.',
  'maestro.unidades': 'Units',
  'maestro.archivoSubido':
    'The file you uploaded stays as it is. To change it, delete this unit and publish another one.',
  'alumnos.vacio': 'No students yet.',
  'alumnos.agregar': 'Add a student to {arte}',
  'alumnos.elegir': 'Choose a student',
  'alumnos.agregarBoton': 'Add',
  'alumnos.agregarTexto': 'It goes on their DINAMYT record.',
  'alumnos.agregarCinturon': 'You award their belt afterwards, with “Promote”.',
  'ascenso.ascender': 'Promote',
  'ascenso.titulo': 'Promote {nombre}',
  'ascenso.ahora': 'Now:',
  'ascenso.nuevo': 'New belt',
  'ascenso.notas': 'Exam notes (optional)',
  'ascenso.queda': 'It goes on their DINAMYT record.',
  'ascenso.hecho': '{nombre} was promoted to {cinturon}.',
  'ascenso.subirCertificado': 'Upload their certificate',
  'ascenso.ultimo': 'Last promotion',
  'ascenso.quien': 'Belts are awarded by whoever manages the club.',
  'progreso.sinAscensos': 'No promotions yet. Each one will stay here, with its certificate.',
  'tablero.sinArte': 'Students without an art',
  'tablero.sinArteTexto': "They can't see anything in Academy until they have one.",
  'tablero.ponersela': 'Set it',
  'sinArte.alumno': "You don't have a martial art in this club yet.",
  'sinArte.alumnoTexto':
    'Whoever runs the club sets it. From then on, your material and assignments show up here.',
  'sinArte.club': "The club hasn't chosen its martial arts yet.",
  'sinArte.clubTexto': 'They are chosen in DINAMYT, with their belts, and show up here on their own.',
  'ubicar.titulo': 'To be placed',
  'ubicar.texto':
    "They belong to belts that are no longer on the club's list. Students can't see them " +
    'until you choose which belt they are for now.',
  'ubicar.estaba': 'was in {cinturon}',
  'ubicar.elegir': 'Choose a belt',

  'comun.cargando': 'Loading…',
  'comun.guardar': 'Save',
  'comun.guardando': 'Saving…',
  'comun.guardado': 'Saved.',
  'comun.cancelar': 'Cancel',
  'comun.cerrar': 'Close',
  'comun.volver': 'Back',
  'comun.error': 'Something went wrong.',
  'comun.reintentar': 'Try again',
  'comun.sinDatos': 'Nothing here yet.',
};

const DICCIONARIOS: Record<Idioma, Record<ClaveTexto, string>> = { es, en };

interface I18nContexto {
  idioma: Idioma;
  setIdioma: (i: Idioma) => void;
  t: (clave: ClaveTexto) => string;
}

const Ctx = createContext<I18nContexto | null>(null);

/**
 * El idioma del NAVEGADOR, reducido a los que hablamos. Es lo que se usa
 * mientras la persona no haya elegido: quien abre DINAMYT con el teléfono en
 * inglés no tiene por qué encontrarse la pantalla en español. Es lo mismo que
 * ya hace la zona horaria, que se detecta sola (§4.12).
 */
function idiomaDelNavegador(): Idioma {
  if (typeof navigator === 'undefined') return 'es';
  const lista = navigator.languages?.length
    ? navigator.languages
    : [navigator.language];
  for (const l of lista) {
    const corto = (l ?? '').toLowerCase().slice(0, 2);
    if (corto === 'en') return 'en';
    if (corto === 'es') return 'es';
  }
  return 'es';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [idioma, setIdiomaEstado] = useState<Idioma>('es');

  useEffect(() => {
    // Lo ELEGIDO manda sobre lo detectado, como con la zona horaria: sin esto,
    // quien puso español a mano en un teléfono en inglés volvería al inglés.
    // La cookie primero: trae lo que se acaba de elegir en OTRA de las cuatro
    // webs, y `localStorage` no puede saberlo.
    const compartido = idiomaDeLaCookie();
    if (compartido) {
      setIdiomaEstado(compartido);
      // Y el `lang` del documento con él: sin esto la página se quedaba
      // anunciándose como española con el texto en inglés, que es lo que lee
      // un lector de pantalla y lo que usa el navegador para partir palabras.
      document.documentElement.lang = compartido;
      return;
    }
    try {
      const guardado = localStorage.getItem(STORAGE_KEY);
      if (guardado === 'es' || guardado === 'en') {
        setIdiomaEstado(guardado);
        return;
      }
    } catch {
      /* modo incógnito: se sigue con la detección */
    }
    setIdiomaEstado(idiomaDelNavegador());
  }, []);

  const setIdioma = useCallback((i: Idioma) => {
    setIdiomaEstado(i);
    document.documentElement.lang = i;
    guardarIdiomaEnCookie(i);
    try {
      localStorage.setItem(STORAGE_KEY, i);
    } catch {
      /* la elección aplica solo a esta pestaña */
    }
  }, []);

  const t = useCallback(
    (clave: ClaveTexto) => DICCIONARIOS[idioma][clave] ?? es[clave] ?? clave,
    [idioma],
  );

  return (
    <Ctx.Provider value={{ idioma, setIdioma, t }}>{children}</Ctx.Provider>
  );
}

export function useI18n(): I18nContexto {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n debe usarse dentro de <I18nProvider>');
  return ctx;
}
