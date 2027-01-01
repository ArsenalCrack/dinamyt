'use client';

/**
 * Idiomas de la interfaz (i18n ligero, sin librerías externas).
 *
 * Es el mismo mecanismo que ya usaba Membresías, traído aquí tal cual — hasta
 * la forma de las claves— para que añadir un texto sea el mismo gesto en las
 * cuatro webs, y para que una clave se pueda mover de una a otra copiándola.
 *
 * · El español es el idioma por defecto y **la fuente de verdad**: las claves
 *   nuevas se escriben primero en `es`, y TypeScript exige su versión en los
 *   demás (`Record<ClaveTexto, string>`). Sin esa exigencia, un idioma se queda
 *   a medias y nadie se entera hasta que alguien lo usa.
 * · La elección se guarda en `users.locale` —en el servidor— y se copia al
 *   navegador para poder pintar antes de saber quién eres. Ver `lib/tema.ts`:
 *   el motivo es el mismo, y es que `localStorage` no cruza subdominios.
 *
 * En un componente:  `const { t } = useI18n(); … t('menu.perfil')`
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

/** La copia local. La verdad vive en `users.locale`. */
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

/**
 * `es-CO` → `es`. La columna guarda el locale completo porque de él dependen
 * las fechas y los números (§4.12); el diccionario solo distingue el idioma.
 */
export function idiomaDeLocale(locale: string | null | undefined): Idioma {
  return (locale ?? '').toLowerCase().startsWith('en') ? 'en' : 'es';
}

// ─── Diccionario base (español) ──────────────────────────────────────────────
const es = {
  'catalog.titulo': "Artes y cinturones",
  'catalog.descripcionAdmin': "Mantén las plantillas de DINAMYT. En cada arte, la que está en uso es la de quien no ha elegido otra.",
  'catalog.descripcionOrg': "Con qué cinturones se enseña cada arte. Tus clubes heredan la lista que esté en uso, salvo los que hayan elegido otra.",
  'catalog.descripcionClub': "Las artes que enseña tu club y los cinturones de cada una. De aquí salen los de la ficha y el carnet de tus alumnos.",
  'catalog.sinArtes': "Todavía no has dicho qué artes se entrenan aquí. Añade la primera para tener sus cinturones.",
  'catalog.agregarArte': "Añadir un arte:",
  'catalog.arteAgregada': "Añadido:",
  'catalog.quitarArte': "Quitar",
  'catalog.quitarArteTitulo': "¿Quitar este arte?",
  'catalog.quitarArteDetalleClub': "Dejará de salir en la ficha y en el carnet de tus alumnos. Los grados ya otorgados se guardan y vuelven si lo añades otra vez.",
  'catalog.quitarArteDetalleOrg': "Los clubes que heredan su lista pasarán a usar la de DINAMYT. Los grados ya otorgados se conservan.",
  'catalog.arteQuitada': "Quitado:",
  'catalog.errorArtes': "No se pudieron cambiar las artes.",
  'catalog.cinturones': "Cinturones",
  'catalog.laDeDinamyt': "La de DINAMYT",
  'catalog.laHeredada': "La de tu federación o liga",
  'catalog.sinCinturones': "Sin cinturones",
  'catalog.ninguna': "Dejarlo sin cinturones",
  'catalog.ningunaTitulo': "¿Dejar este arte sin cinturones?",
  'catalog.ningunaDetalle': "El cinturón dejará de salir en las fichas y en los carnets. Los grados ya otorgados se guardan y vuelven si eliges una lista.",
  'catalog.ningunaPuesta': "Este arte queda sin cinturones.",
  'catalog.verListas': "Ver y ajustar las listas",
  'catalog.ocultarListas': "Ocultar las listas",
  'catalog.abrir': "Abrir catálogo",
  'catalog.ocultar': "Ocultar catálogo",
  'catalog.cargando': "Cargando artes y listas de cinturones…",
  'catalog.errorCarga': "No se pudo cargar el catálogo.",
  'catalog.arte': "Arte marcial",
  'catalog.nueva': "Crear lista",
  'catalog.sinListas': "No hay listas para este arte. Crea la primera o elige otro.",
  'catalog.plantilla': "Plantilla DINAMYT",
  'catalog.propia': "Lista propia",
  'catalog.organizacion': "Lista de organización",
  'catalog.publicada': "Publicada",
  'catalog.borrador': "Borrador",
  'catalog.enUso': "En uso",
  'catalog.usar': "Usar esta lista",
  'catalog.usarTitulo': "¿Usar esta lista en tu organización?",
  'catalog.usarDetalle': "Tus clubes la heredarán, salvo los que hayan elegido otra. Los grados ya otorgados se conservan.",
  'catalog.usarTituloClub': "¿Usar esta lista en tu club?",
  'catalog.usarDetalleClub': "Sus cinturones serán los que se elijan en la ficha de cada alumno. Los grados ya otorgados se conservan.",
  'catalog.usarTituloAdmin': "¿Poner en uso esta plantilla?",
  'catalog.usarDetalleAdmin': "Será la de las organizaciones que no hayan elegido otra y la de sus clubes. Los grados ya otorgados se conservan.",
  'catalog.usada': "Lista en uso.",
  'catalog.errorUsar': "No se pudo cambiar la lista en uso.",
  'catalog.grado': "grado",
  'catalog.grados': "grados",
  'catalog.verFuente': "Consultar fuente",
  'catalog.sinFuente': "Sin referencia indicada",
  'catalog.editar': "Editar lista",
  'catalog.copiar': "Crear copia propia",
  'catalog.errorCopiar': "No se pudo copiar la lista.",
  'catalog.copia': "Copia de",
  'catalog.edicion': "Editar lista de cinturones",
  'catalog.creacion': "Nueva lista de cinturones",
  'catalog.nombre': "Nombre de la lista",
  'catalog.fuente': "Federación o referencia",
  'catalog.fuenteUrl': "Enlace a la fuente",
  'catalog.fuenteEdicion': "Edición o fecha de la referencia",
  'catalog.alcance': "País, asociación o alcance",
  'catalog.notas': "Notas de la referencia",
  'catalog.opcional': "Opcional",
  'catalog.orden': "Grados, del inicial al más alto",
  'catalog.ordenPista': "El orden de esta lista es la progresión del alumno. Los números kyu o kup pueden ir en sentido contrario.",
  'catalog.agregar': "Añadir grado",
  'catalog.sinGrados': "Todavía no hay grados. Puedes guardar el borrador o añadir el primero.",
  'catalog.gradoNuevo': "Grado nuevo",
  'catalog.gradoNombre': "Nombre del grado",
  'catalog.familia': "Sistema de grado",
  'catalog.numero': "Número del grado",
  'catalog.color': "Color principal",
  'catalog.segundoColor': "Segundo color",
  'catalog.patron': "Diseño del cinturón",
  'catalog.familiaLocal': "Grado propio",
  'catalog.familiaKup': "Kup",
  'catalog.familiaKyu': "Kyu",
  'catalog.familiaGup': "Gup",
  'catalog.familiaPoom': "Poom",
  'catalog.familiaDan': "Dan",
  'catalog.patronSolid': "Un color",
  'catalog.patronStripe': "Franja",
  'catalog.patronTip': "Punta",
  'catalog.patronBicolor': "Dos colores",
  'catalog.patronBands': "Bandas alternas",
  'catalog.subir': "Subir un puesto",
  'catalog.bajar': "Bajar un puesto",
  'catalog.editarGrado': "Editar grado",
  'catalog.cerrarGrado': "Cerrar grado",
  'catalog.retirar': "Retirar grado",
  'catalog.retirarTitulo': "¿Retirar este grado de la lista?",
  'catalog.retirarDetalle': "Saldrá de la lista cuando guardes. Los grados ya otorgados se conservan.",
  'catalog.competenciaPendiente': "Los grupos de competencia se definirán con el reglamento de cada arte.",
  'catalog.guardar': "Guardar cambios",
  'catalog.guardarBorrador': "Guardar borrador",
  'catalog.publicar': "Publicar lista",
  'catalog.despublicar': "Volver a borrador",
  'catalog.guardando': "Guardando…",
  'catalog.guardado': "Lista guardada.",
  'catalog.publicado': "Lista publicada.",
  'catalog.errorGuardar': "No se pudo guardar la lista.",
  'catalog.conflicto': "Lo que escribiste sigue aquí, pero al recargar se pierde: copia antes lo que quieras conservar.",
  'catalog.recargar': "Recargar catálogo",
  'catalog.publicarTitulo': "¿Publicar esta lista?",
  'catalog.publicarDetalleAdmin': "Las federaciones y los clubes podrán usarla o copiarla. La plantilla que está en uso no cambia.",
  'catalog.publicarDetalleOrg': "Quedará en uso en tu organización: tus clubes la heredarán, salvo los que hayan elegido otra. Los grados ya otorgados se conservan.",
  'catalog.publicarDetalleClub': "Quedará en uso en tu club: sus cinturones serán los que se elijan en la ficha de cada alumno. Los grados ya otorgados se conservan.",
  'catalog.actualizarTitulo': "¿Guardar los cambios de esta lista publicada?",
  'catalog.actualizarDetalle': "Los clubes que la usan verán los cambios. Los grados ya otorgados se conservan.",
  'catalog.descartarTitulo': "¿Descartar los cambios sin guardar?",
  'catalog.descartarDetalle': "Los cambios de este formulario se perderán.",
  'catalog.descartar': "Descartar cambios",
  'catalog.errorNombre': "Escribe un nombre para esta lista.",
  'catalog.errorGradoNombre': "Escribe el nombre de este grado.",
  'catalog.errorGradoDuplicado': "Este nombre ya aparece en la lista. Usa un nombre distinto para cada grado.",
  'catalog.errorNumero': "Usa un número entero entre 1 y 100, o deja el campo vacío.",
  'catalog.errorUrl': "Escribe un enlace que empiece por https:// o http://.",
  'catalog.errorGrados': "Añade al menos un grado antes de publicar.",
  'catalog.errorMaxGrados': "Una lista admite hasta 100 grados.",
  'catalog.revisarCampos': "Revisa los campos señalados antes de guardar.",
  'catalog.sinCambios': "La copia es independiente: los cambios de la lista original no la modificarán.",
  'catalog.copiaCreada': "Copia creada como borrador.",
  'catalog.grupo': "Grupo de competencia",
  'catalog.sinGrupo': "Sin correspondencia",
  'catalog.grupoBlanco': "Blanco",
  'catalog.grupoPrincipiante': "Principiante",
  'catalog.grupoIntermedio': "Intermedio",
  'catalog.grupoAvanzado': "Avanzado",
  'catalog.grupoNegro': "Negro",
  // ── Cabecera y navegación ──
  'app.nombre': 'DINAMYT',
  'app.lema': 'El ecosistema digital del deporte marcial',
  'menu.perfil': 'Mi perfil',
  'menu.salir': 'Salir',
  'menu.panel': 'Mis aplicaciones',
  'menu.miClub': 'Mi club',
  'menu.miOrganizacion': 'Mi organización',
  'menu.admin': 'Administración',
  // Sin emojis: se quitaron de los menús de las otras tres webs y el portal se
  // había quedado atrás. Un emoji delante de «Modo claro» no dice nada que la
  // palabra no diga, y en Android se pinta con otra fuente y otro tamaño.
  'menu.modoClaro': 'Modo claro',
  'menu.modoOscuro': 'Modo oscuro',
  'menu.modoSistema': 'Como el sistema',
  'menu.idioma': 'Idioma',
  // ── La barra del portal ──
  'menu.ecosistema': 'Ecosistema',
  'menu.navegacion': 'Ir a',
  'menu.abrir': 'Abrir el menú',
  'menu.cerrar': 'Cerrar el menú',

  // ── Login ──
  'login.eyebrow': 'Tu cuenta DINAMYT',
  // El título va partido en dos: la segunda mitad se pinta en oro, igual que
  // en Membresías («Mi Club»), Academy y Campeonatos. Es la firma de la
  // pantalla de entrar en todo el ecosistema.
  'login.titulo': 'Iniciar',
  'login.tituloAcento': 'sesión',
  'login.subtitulo': 'Una cuenta para todo el ecosistema.',
  'login.yVuelvesA': 'Al entrar, vuelves a',
  'login.correo': 'Correo',
  'login.contrasena': 'Contraseña',
  'login.entrar': 'Entrar',
  'login.entrando': 'Entrando…',
  'login.recordar': 'Mantener la sesión iniciada en este dispositivo',
  'login.olvidada': '¿Olvidaste tu contraseña?',
  'login.verContrasena': 'Ver contraseña',
  'login.sinCuenta': '¿No tienes cuenta?',
  'login.registrate': 'Regístrate',
  'login.error': 'No se pudo iniciar sesión.',

  // ── Registro y recuperar: la misma familia que el login ──
  'registro.eyebrow': 'Tu cuenta DINAMYT',
  'registro.titulo': 'Crear',
  'registro.tituloAcento': 'cuenta',
  'registro.subtitulo': 'Una sola cuenta para Membresías, Campeonatos y Academy.',
  'recuperar.eyebrow': 'Tu cuenta DINAMYT',
  'recuperar.titulo': 'Recuperar',
  'recuperar.tituloAcento': 'contraseña',

  // ── Panel ──
  'panel.saludo': 'Hola,',
  'panel.tusApps': 'Tus aplicaciones',
  'panel.miOrganizacion': 'Mi organización',
  'panel.miOrganizacionDesc':
    'Gestiona tus clubes y tu gente, la ficha de tu club y las invitaciones entre organización y clubes.',
  'panel.abrirOrganizacion': 'Abrir mi organización',
  'panel.entrarA': 'Entrar a',
  'panel.sinApps': 'Todavía no tienes ninguna aplicación asignada.',
  'panel.miClub': 'Mi club',
  'panel.verMiClub': 'Ver la información de mi club',
  'panel.admin': 'Administración del ecosistema',
  'panel.verCampeonatos': 'Ver campeonatos y resultados',

  // ── Perfil: la pantalla de «cómo quiero ver DINAMYT» ──
  'perfil.titulo': 'Mi perfil',
  'perfil.apariencia': 'Cómo veo DINAMYT',
  'perfil.aparienciaDesc':
    'El tema, el idioma y tu hora. Se guardan en tu cuenta, así que valen en todas las aplicaciones y en cualquier dispositivo.',
  'perfil.tema': 'Tema',
  'perfil.temaSistema': 'Como el sistema',
  'perfil.temaClaro': 'Claro',
  'perfil.temaOscuro': 'Oscuro',
  'perfil.idioma': 'Idioma',
  'perfil.tuHora': 'Tu hora',
  'perfil.guardar': 'Guardar',
  'perfil.guardando': 'Guardando…',
  'perfil.guardado': 'Guardado.',

  // ── Cosas que salen en todas partes ──
  // ── Mi perfil ──
  // La pantalla donde vive el selector de idioma, asi que es la primera en la
  // que se NOTA que el idioma funciona: dejarla a medias era enseñar el boton
  // en una pagina que no cambia.
  'perfil.eyebrow': 'Una persona, un perfil',
  'perfil.documento': 'Documento',
  'perfil.misApps': '← Mis aplicaciones',
  'perfil.progreso': 'Tu perfil está al',
  'perfil.completo': '✓ Completo',
  'perfil.pendiente': 'pendiente',
  'perfil.pendientes': 'pendientes',
  'perfil.teFalta': 'Te falta:',
  'perfil.requisito':
    'Un perfil completo es requisito para inscribirte a campeonatos.',
  'perfil.foto': 'Foto de perfil',
  'perfil.fotoDesc':
    'Sube una foto desde tu computador o celular. Se recorta al centro y se guarda al presionar «Guardar cambios».',
  'perfil.tuFoto': 'Tu foto de perfil',
  'perfil.correoVerificado': 'Correo verificado',
  'perfil.miembroDesde': 'Miembro desde',
  'perfil.datosPersonales': 'Datos personales',
  'perfil.nombreCompleto': 'Nombre completo',
  'perfil.nombreSoloLetras': 'Nombre (solo letras)',
  'perfil.telefono': 'Teléfono',
  'perfil.nacimiento': 'Fecha de nacimiento',
  'perfil.genero': 'Género',
  'perfil.selecciona': 'Selecciona…',
  'perfil.tipoSangre': 'Tipo de sangre',
  'perfil.porRegistrar': 'Por registrar',
  'perfil.emergencia': 'Contacto de emergencia',
  'perfil.parentesco': 'Parentesco',
  'perfil.parentescoContacto': 'Parentesco del contacto',
  'perfil.notasMedicas': 'Alergias, condiciones, medicamentos…',
  'perfil.disciplinas': 'Mis disciplinas y grado',
  'perfil.disciplinaGrado': 'Disciplina y grado (los asigna tu maestro)',
  'perfil.cambiarContrasena': 'Cambiar contraseña',
  'perfil.guardarCambios': 'Guardar cambios',
  'perfil.telefonoSoloNumeros': 'Teléfono (solo números)',
  'perfil.nombreLoCorrigeMaestro':
    'Solo tu maestro o un administrador puede corregirlo.',

  // ── Configuración ──
  // Lo que NO es el perfil. Ver `app/configuracion/page.tsx`: el perfil es
  // quién eres —lo que las apps leen de ti—, y esto es cómo quieres usar la
  // cuenta. Estaban mezclados en la misma pantalla.
  'config.titulo': 'Configuración',
  'config.eyebrow': 'Una cuenta, la misma en todas partes',
  'config.desc':
    'Lo que elijas aquí vale en DINAMYT, en Campeonatos, en Membresías y en Academy, y en cualquier dispositivo donde entres.',
  'config.seguridad': 'Seguridad',
  'config.seguridadDesc':
    'Tu contraseña es una sola para todo DINAMYT, y las sesiones abiertas se cierran desde aquí.',
  // Sin flecha: en la cabecera hay DOS enlaces y solo uno es «atrás». Con
  // flecha los dos, parecían dos botones de volver y no se sabía cuál era cuál
  // — es la misma forma que ya tenía el perfil: al lado, «Configuración»
  // (lateral, sin flecha) y «← Mis aplicaciones» (el de volver).
  'config.irAlPerfil': 'Mi perfil',
  'config.desdeElPerfil': 'Configuración',
  'config.enElPerfilNo':
    'El tema, el idioma, tu hora y tus sesiones se cambian en Configuración.',

  // ── Textos que estaban escritos a mano en las pantallas ──
  'config.contrasenaActual': 'Contraseña actual',
  'config.contrasenaNueva': 'Nueva contraseña',
  'config.actualizarContrasena': 'Actualizar contraseña',
  'config.contrasenaLista': 'Contraseña actualizada.',
  'config.faltaActual': 'Escribe tu contraseña actual.',
  'config.actualizando': 'Actualizando…',
  'config.cargando': 'Cargando…',
  'panel.abrirAdmin': 'Abrir panel de administración',
  'panel.adminDesc': 'Organizaciones, miembros con su rol y suscripciones a planes.',
  'panel.membresiasCortado': 'Tu acceso a Membresías está desactivado',
  'perfil.sinDisciplinas': 'Aún no tienes disciplinas registradas.',
  'perfil.cinturon': 'Cinturón',
  'perfil.entrenaDesde': 'Entrena desde',
  'perfil.enTuCarnet': 'Va impresa en tu carnet de Membresías.',
  'perfil.sinCinturon': 'Sin cinturón',
  'perfil.loEntrena': 'Lo entrena',
  'perfil.noLoEntrena': 'No lo entrena',
  'perfil.clubSinArtes': 'El club todavía no ha dicho qué artes enseña, y de ahí salen los cinturones.',
  'perfil.elegirArtes': 'Elegirlas en «Mi organización»',
  'perfil.notasMedicasEtq': 'Notas médicas (las ve quien administra tu club; se guardan cifradas)',
  'config.dispositivos': 'Dispositivos conectados',
  'config.dispositivosDesc': 'Dónde está abierta tu cuenta. Si ves algo que no reconoces, ciérralo.',
  'config.sinOtrasSesiones': 'No hay ninguna otra sesión abierta.',
  'comun.cerrarAviso': 'Cerrar el aviso',
  'comun.sinDato': 'Sin dato',
  'e404.titulo': 'Esta pantalla no existe',
  'e404.desc':
    'La dirección que abriste no corresponde a ninguna pantalla de DINAMYT. Puede que el enlace esté mal copiado o que la página se haya movido.',
  'e404.ruta': 'Dirección que pediste',
  'e404.inicio': 'Ir a mi inicio',
  'e404.volver': '← Volver atrás',
  'error.eyebrow': 'Algo se rompió',
  'error.titulo': 'No se pudo cargar esta pantalla',
  'error.texto': 'Tu sesión sigue abierta. Reintenta; si vuelve a pasar, recarga la página.',
  'error.reintentar': 'Reintentar',
  'error.recargar': 'Recargar la página',
  'error.volverEntrar': 'Volver a entrar',
  'planes.todoLoDe': 'Todo lo de',
  'planes.enUnaSuscripcion': 'en una sola suscripción.',
  'club.porDefinir': 'Por definir',

  'menu.superAdmin': 'Super administrador',
  'club.sinClub': 'Aún no perteneces a un club.',
  'club.editarFicha': 'Editar la información del club',
  'club.logo': 'Logo del club',
  'club.nombre': 'Nombre del club *',
  'club.artes': 'Artes marciales *',
  'club.artesAyuda': 'De ellas salen los cinturones de los alumnos. Se cambian después en «Mi organización».',
  'club.artesFalta': 'Elige al menos un arte marcial.',
  'club.descripcion': 'Descripción',
  'club.descripcionPh': 'Qué se entrena, para quién, desde cuándo…',
  'club.horarios': 'Horarios de clase',
  'club.sede': 'Sede / dirección',
  'club.telefono': 'Teléfono',
  'club.telefonoContacto': 'Teléfono de contacto',
  'club.maestros': 'Maestros y administradores',
  'login.otraCuenta': 'Entrar con otra cuenta',
  'login.recordarme': 'Mantener la sesión iniciada en este dispositivo',
  'login.yaHaySesion': 'Ya hay una sesión abierta',
  'comun.codigo': 'Código',
  'recuperar.nuevaContrasena': 'Elige tu nueva contraseña',
  'comun.iniciarSesion': 'Iniciar sesión',
  'recuperar.volverAlLogin': 'Volver a iniciar sesión',
  'registro.eligeFecha': 'Elige tu fecha',
  'registro.iniciaSesion': 'Inicia sesión',
  'verificar.titulo': 'Confirma tu correo',
  'poner.enlaceIncompleto': 'Este enlace está incompleto. Ábrelo tal cual te llegó, sin recortarlo.',
  'poner.irAlLogin': 'Ir a iniciar sesión',
  'poner.titulo': 'Pon tu contraseña',
  'salir.cerrando': 'Cerrando tu sesión de DINAMYT…',
  'pie.derechos': 'Todos los derechos reservados.',
  'pie.obra': 'DINAMYT Ecosistema es una obra protegida por el derecho de autor.',
  'pie.marca': 'DINAMYT Ecosistema · Artes marciales',
  'comun.saltarAlContenido': 'Saltar al contenido',
  'comun.inicioDinamyt': 'DINAMYT, inicio',
  'pie.ia': 'Desarrollado con asistencia de inteligencia artificial.',
  // ── Borrar la cuenta (`BorrarMiCuenta`, `AvisoBorradoPendiente`) ──
  'borrar.titulo': 'Borrar mi cuenta',
  'borrar.ayuda': 'Borra tu cuenta de DINAMYT y tus datos personales en todas las apps. Tienes 7 días para arrepentirte.',
  'borrar.boton': 'Borrar mi cuenta…',
  'borrar.pregunta': '¿Borrar tu cuenta de DINAMYT?',
  'borrar.sesiones': 'Se cierran ahora mismo tus sesiones de DINAMYT en todos tus dispositivos. En Membresías y Campeonatos, la que tengas abierta caduca sola en menos de un día.',
  'borrar.plazo': 'Tu cuenta se borra en 7 días. Hasta entonces puedes entrar y cancelarlo.',
  'borrar.queBorra': 'Después se borran tus datos personales de DINAMYT, Membresías, Campeonatos y Academy, y sales de todos tus clubes.',
  'borrar.queQueda': 'Se conservan los pagos que recibió tu club y los resultados oficiales de tus competencias.',
  'borrar.sinVuelta': 'Pasados los 7 días no se puede deshacer.',
  'borrar.contrasena': 'Tu contraseña',
  'borrar.escribe': 'Escribe BORRAR para confirmar',
  'borrar.si': 'Borrar mi cuenta',
  'borrar.enviando': 'Un momento…',
  'borrar.hechoA': 'Pediste borrar tu cuenta. Se borrará el ',
  'borrar.hechoB': '. Si cambias de opinión, entra y cancélalo.',
  'borrar.pendienteA': 'Tu cuenta se borrará el ',
  'borrar.pendienteB': '. Hasta entonces sigue entera.',
  'borrar.cancelar': 'Cancelar el borrado',
  'borrar.cancelado': 'Listo: tu cuenta ya no se va a borrar.',
  'borrar.enCursoA': 'El plazo para cancelar terminó el ',
  'borrar.enCursoB': ': tu cuenta se está borrando y ya no se puede detener.',
  'borrar.error': 'No se pudo hacer. Inténtalo de nuevo.',
  // ── LA POLÍTICA DE PRIVACIDAD ────────────────────────────────────────────
  //
  // Es la política que el registro referencia al pedir el consentimiento, así
  // que su texto es el compromiso legal: no se adorna y no se acorta por gusto.
  //
  // Los nombres de la ley y de la figura jurídica se quedan en español también
  // en inglés («Ley 1581 de 2012», «habeas data»): son el instrumento concreto
  // que aplica, no una descripción que se pueda traducir.
  //
  // Cada frase de aquí describe algo que el código hace, y se cambia con él:
  // lo único cifrado campo a campo es `medical_notes` (`users.service.ts`), los
  // proveedores son los de OPERAR §3.5 y MONTAR-VPS, y los 14 días son los del
  // respaldo diario (OPERAR §2.5); Carlstadt y los 10 días salen del panel de
  // Contabo (región US East y el complemento Auto Backup). «Cifradas» solo es verdad con
  // `FIELD_ENCRYPTION_KEY` puesta en la VPS (OPERAR §1.4).
  'priv.ley': 'Ley 1581 de 2012 · Colombia',
  'priv.titulo': 'Política de privacidad',
  'priv.actualizado': 'Última actualización: diciembre de 2026',
  'priv.responsable': 'Quién es el responsable',
  'priv.responsableIntro': 'DINAMYT lo opera una persona natural, que es la responsable del tratamiento de tus datos:',
  'priv.respNombre': 'Nombre:',
  'priv.respDomicilio': 'Domicilio:',
  'priv.respCorreo': 'Correo:',
  'priv.queDatos': 'Qué datos tratamos',
  'priv.identificacion': 'Identificación:',
  'priv.identificacionTexto': 'nombre, documento, correo, teléfono, fecha de nacimiento, género y foto de perfil.',
  'priv.deportivos': 'Deportivos:',
  'priv.deportivosTexto': 'club, disciplina, grado (cinturón), peso, inscripciones, resultados de competencia y asistencia a clases.',
  'priv.aprendizaje': 'De aprendizaje, si tu club usa Academy:',
  'priv.aprendizajeTexto': 'cuándo entras, las lecciones que abres, tus respuestas, tus notas, los comentarios de tus maestros, tus ascensos y los videos, fotos o documentos que entregas. Un video tuyo muestra tu imagen y tu voz.',
  'priv.sensibles': 'De salud y emergencia (opcionales):',
  'priv.sensiblesA': 'tipo de sangre, notas médicas y contacto de emergencia. Las notas médicas se guardan',
  'priv.cifrados': 'cifradas',
  'priv.sensiblesB': '(AES-256-GCM). El tipo de sangre y el contacto de emergencia no llevan ese cifrado y se imprimen en tu carnet del club. Los ve quien administra tu club y, si el club pertenece a una liga o a una federación, quien la administra.',
  'priv.pago': 'De pago:',
  'priv.pagoA': 'registro de pagos hechos en el club (efectivo, transferencia, Nequi, Daviplata). DINAMYT',
  'priv.noProcesa': 'no procesa pagos en línea',
  'priv.pagoB': 'ni guarda datos de tarjetas.',
  'priv.tecnicos': 'Técnicos:',
  'priv.tecnicosTexto': 'de cada sesión guardamos la dirección IP, el navegador o dispositivo, el país y la zona horaria, y la borramos un mes después de que caduca. Guardamos también tu idioma, tu tema y, si activas las notificaciones, el identificador que tu navegador genera para enviártelas.',
  'priv.paraQue': 'Para qué los usamos',
  'priv.uso1': 'Operar tu cuenta única del ecosistema (identidad y accesos por rol).',
  'priv.uso2': 'Gestionar campeonatos: inscripciones, categorías, llaves y resultados públicos.',
  'priv.uso3': 'Controlar mensualidades y asistencia del club, y enviarte recordatorios (correo y notificaciones push que tú activas).',
  'priv.usoAcademy': 'Enseñarte en Academy lo que corresponde a tu cinturón, calificar lo que entregas y guardar tu avance.',
  'priv.uso4': 'Conservar tu historial deportivo: cada participación guarda el grado y club del momento en que competiste.',
  'priv.uso5': 'Proteger tu cuenta: mostrarte tus sesiones abiertas y dejarte cerrar las que no reconozcas.',
  'priv.conQuien': 'Con quién se comparten',
  'priv.conQuienTexto': 'Con tu club o federación: sus administradores ven a sus propios miembros. En campeonatos, los resultados son públicos con tu nombre y tu club, como en cualquier evento deportivo. No vendemos tus datos ni los entregamos a nadie para publicidad.',
  'priv.conQuienAcademy': 'Lo que entregas en Academy y tus notas los ven los maestros de ese arte en tu club, quien administra el club y el soporte de DINAMYT. Tus compañeros no.',
  'priv.proveedores': 'Proveedores que tratan datos por encargo nuestro',
  'priv.proveedoresIntro': 'Para funcionar, DINAMYT usa los servicios de estas empresas. Son extranjeras, y tus datos se guardan y se tratan fuera de Colombia, sobre todo en Estados Unidos.',
  'priv.prov1': 'Contabo GmbH (Alemania): el servidor donde corre DINAMYT y donde están la base de datos y los archivos que se suben. La máquina está en Estados Unidos (Carlstadt, Nueva Jersey), y Contabo guarda además una copia diaria del servidor entero durante 10 días.',
  'priv.prov2': 'Resend (Estados Unidos): entrega los correos de tu cuenta, como el código de verificación, las invitaciones y el cambio de contraseña. Recibe tu dirección de correo y el contenido de ese mensaje.',
  'priv.prov3': 'Cloudflare (Estados Unidos): todo lo que envías y recibes pasa por su red antes de llegar a nuestro servidor. También resuelve el dominio dinamyt.org y recibe los correos que escribes a nuestras direcciones de soporte.',
  'priv.prov4': 'Google (Estados Unidos): el buzón de Gmail donde leemos esos correos de soporte.',
  'priv.prov5': 'El servicio de notificaciones de tu navegador (Google, Apple, Mozilla o Microsoft): entrega los avisos si los activas. El contenido viaja cifrado.',
  'priv.proveedoresCierre': 'No usamos analítica ni publicidad de terceros.',
  'priv.ia': 'Inteligencia artificial',
  'priv.iaTexto': 'DINAMYT se desarrolla con asistencia de inteligencia artificial: parte de su código y de sus textos se escribió con herramientas de IA. La aplicación no usa inteligencia artificial para tomar decisiones sobre ti ni envía tus datos a ningún proveedor de IA.',
  'priv.cookies': 'Cookies y datos en tu navegador',
  'priv.cookiesTexto': 'Usamos solo las cookies y el almacenamiento del navegador que la aplicación necesita para funcionar: mantener tu sesión, recordar tus preferencias y guardar lo que haces sin conexión hasta poder enviarlo. No hay cookies de publicidad ni de seguimiento.',
  'priv.cookiesVideos': 'En Academy, los videos que se enlazan de YouTube o de Google Drive se cargan desde Google: al abrirlos, Google recibe tu dirección IP y puede guardar datos en tu navegador. Los de YouTube van en su modo de privacidad mejorada. Los videos que se suben a Academy salen de nuestro propio servidor.',
  'priv.derechos': 'Tus derechos (habeas data)',
  'priv.derechosA': 'Puedes conocer, actualizar, rectificar y suprimir tus datos, y revocar la autorización. La mayoría los editas tú en',
  'priv.miPerfil': 'Mi perfil',
  'priv.derechosB': '. Tu cuenta la puedes borrar tú en Configuración. Para pedirlo por correo o presentar un reclamo, escribe a',
  'priv.derechosC': 'desde el correo de tu cuenta. Respondemos en un máximo de quince días hábiles. Si tu problema es para entrar o usar la cuenta, escribe a',
  'priv.derechosD': '. Los menores de edad se registran y gestionan con autorización de su acudiente.',
  'priv.sic': 'Si la respuesta no te satisface, puedes acudir a la Superintendencia de Industria y Comercio.',
  'priv.supresion': 'Qué pasa cuando pides borrar tu cuenta',
  'priv.supresionTexto': 'Al pedirlo se cierran tus sesiones de DINAMYT y tienes 7 días para arrepentirte: si vuelves a entrar, puedes cancelarlo. Pasado ese plazo ya no se puede detener: eliminamos tu cuenta y tus datos personales de DINAMYT, de Membresías, de Campeonatos y de Academy. En Campeonatos se borra lo ligado a tu cuenta; las fichas que un organizador cargó a mano sin ligarlas a ella son suyas, y se las pides a él. Se conservan los registros que el club y el organizador deben guardar: los pagos que recibió tu club y los resultados oficiales de las competencias en las que participaste, que son públicos y llevan tu nombre. Nuestras copias de seguridad diarias se conservan 14 días, y las de Contabo, 10. Guardamos además copias fuera del servidor, que se renuevan con menos frecuencia: tus datos pueden seguir en ellas hasta que se sustituyan.',
  'priv.supresionAcademy': 'En Academy se borran tus entregas, tus notas y tus archivos. Lo que publicaste como maestro (lecciones, evaluaciones y anuncios) se queda para tus alumnos, sin tu nombre: si no quieres que siga ahí, bórralo antes de pedirlo.',
  'priv.seguridad': 'Seguridad y conservación',
  'priv.seguridadTexto': 'Contraseñas con hash (bcrypt), notas médicas cifradas, acceso por roles y comunicación por HTTPS. Los datos se conservan mientras tu cuenta exista. Lo que subes a Academy para una tarea y no llegas a entregar se borra pasados 30 días. El historial deportivo es inmutable por diseño: registra lo que ocurrió en cada competencia.',
  'priv.volver': '← Volver al inicio',
  // ── LA PORTADA PÚBLICA ───────────────────────────────────────────────────
  //
  // Era la única pantalla grande del portal escrita entera a mano. Es la puerta
  // de entrada de todo el mundo, así que era también la más visible sin traducir.
  //
  // Lo que NO se traduce y no es descuido: los nombres de las artes viven en
  // `lib/artes.ts` y se dicen igual en los dos idiomas; «Hong», «Chung»,
  // «KyongGo» y «GamJeum» son del reglamento, no del idioma; los nombres de
  // las ligas y de las personas del ejemplo son nombres propios.
  'portada.entrar': 'Iniciar sesión',
  'portada.eyebrow': 'Artes marciales · Colombia',
  'portada.titulo1': 'Se acabó',
  'portada.titulo2': 'el cuaderno',
  'portada.titulo3': 'del club.',
  'portada.sub': 'Mensualidades, asistencia y campeonatos para tu club de artes marciales. Tus alumnos entran con la misma cuenta que tú.',
  'portada.crearCuenta': 'Crear mi cuenta',
  'portada.verResultados': 'Ver resultados',
  'portada.gratis': 'La cuenta es gratis. Las apps van con la suscripción del club:',
  'portada.comoSeCobra': 'cómo se cobra',
  'portada.ahora': 'Sucediendo ahora',
  'portada.enVivo': 'En vivo',
  'portada.tiempoReal': 'Tatamis y resultados en tiempo real →',
  'portada.empieza': 'Empieza por tu club',
  'portada.empiezaSub': 'Creas tu cuenta, fundas tu club y le pasas el código a tus alumnos.',
  'portada.escribenos': 'Escríbenos',
  'portada.sinRed': 'Sin red',
  'portada.sinRedSub': 'Si se cae el internet del coliseo, el campeonato sigue. Si se cae el del salón, la clase también.',
  'portada.paraTuArte': 'Para tu arte',
  'portada.cadaQuien': 'Cada quien ve lo suyo',
  // Las cifras de la franja.
  'portada.cifra.tatamis': 'tatamis a la vez',
  'portada.cifra.jueces': 'jueces por tatami',
  'portada.cifra.planes': 'tipos de plan',
  'portada.cifra.marcar': 'formas de marcar',
  'portada.cifra.sinSenal': 'días sin señal',
  // Los papeles que reconoce el ecosistema.
  'rol.federacion': 'Federación',
  'rol.maestro': 'Maestro',
  'rol.auxiliar': 'Auxiliar',
  'rol.acudiente': 'Acudiente',
  'rol.alumno': 'Alumno',
  'rol.juez': 'Juez',
  // El selector de aplicaciones.
  'apps.eyebrow': 'El ecosistema',
  'apps.titulo': 'Una cuenta, tus apps',
  'apps.aria': 'Aplicaciones',
  'apps.noSeOfrece': 'Todavía no se ofrece.',
  'apps.teAvisamos': 'si la quieres para tu club y te avisamos.',
  'apps.proximamente': 'Próximamente',
  'apps.enProduccion': 'En producción',
  'apps.memb.titulo': 'El club, al día',
  'apps.memb.l1': 'Sabes quién está al día y quién debe',
  'apps.memb.l2': 'Cobras, y el vencimiento se actualiza solo',
  'apps.memb.l3': 'Pasas lista en la puerta, sin papel',
  'apps.memb.l4': 'Tus alumnos se enteran antes de que se les venza',
  'apps.memb.l5': 'Ves el recaudo y la asistencia del mes',
  'apps.memb.cta': 'Entrar a Membresías',
  'apps.camp.titulo': 'El torneo, de punta a punta',
  'apps.camp.l1': 'Montas el campeonato y armas las llaves',
  'apps.camp.l2': 'Los maestros inscriben a su gente y tú apruebas',
  'apps.camp.l3': 'Cada juez puntúa desde su tatami',
  'apps.camp.l4': 'El público sigue el marcador en vivo',
  'apps.camp.l5': 'Al terminar, los resultados quedan publicados',
  'apps.camp.cta': 'Ver campeonatos',
  'apps.camp.reglamentos': 'Reglamentos de competencia:',
  'apps.acad.titulo': 'La formación del practicante',
  'apps.acad.l1': 'Cada alumno ve qué le falta para el próximo cinturón',
  'apps.acad.l2': 'Sus evaluaciones de grado quedan en su historial',
  'apps.acad.l3': 'El maestro sigue el avance de todo su grupo',
  'apps.acad.cta': 'Entrar a Academy',
  // Las dos maquetas de ejemplo.
  'demo.camp': 'Campeonatos · el marcador',
  'demo.tatami': 'Tatami 1 · Semifinal',
  'demo.jueces': '4 jueces + central',
  'demo.memb': 'Membresías · pasar lista',
  'demo.marco': 'Ana Gómez marcó asistencia',
  'demo.conCarnet': 'Entró con su carnet',
  'demo.alDia': 'Al día',
  // El paso de páginas, el mismo de las cuatro webs.
  'pag.de': 'de',
  'pag.anterior': '‹ Anterior',
  'pag.siguiente': 'Siguiente ›',
  'avisos.deTuClub': 'Avisos de tu club',
  'avisos.listo': 'Listo. Te escribiremos cuando alguien quiera entrar a tu club.',
  'avisos.pedir': '¿Te avisamos cuando pase algo en tu club?',
  'avisos.marcarLeido': 'Marcar como leído',
  'sesion.sigoAqui': 'Sigo aquí',
  'sesion.porCerrarse': 'Tu sesión está a punto de cerrarse',
  'club.entrarTitulo': 'Entrar a un club',
  'club.codigo': 'Código del club',
  'club.codigoPh': 'Código del club (p. ej. K7QM3XPD)',
  'club.mensajeMaestro': 'Mensaje para el maestro',
  'club.esperando': 'Esperando al maestro',
  'geo.pais': 'País',
  'geo.ciudad': 'Ciudad',
  'geo.escribeCiudad': 'Escribe la ciudad',
  'geo.volverLista': 'Volver a la lista de ciudades',
  'geo.eligePais': 'Elige el país…',
  'org.eresTu': 'Eres tú: tu propio rol no lo cambias desde aquí',
  'org.tuFilaNota': 'Tu rol y tu acceso los cambia otra persona que administre, o el super administrador.',
  'fecha.cambiarVista': 'Cambiar entre días y años',

  'org.sinOrganizacion': 'No gestionas ninguna organización.',
  'org.invitarClub': 'Invitar un club existente',
  'org.buscarGente': 'Buscar entre la gente del club',
  'org.buscarPh': 'Buscar por nombre o correo…',
  'org.quitarDelClub': 'Quitar del club',
  'org.gestionClub': 'Gestión del club',
  'org.gestionOrganizacion': 'Gestión de la organización',
  'org.buscarClub': 'Buscar club por nombre',
  'org.activar': 'Activar',
  'org.desactivar': 'Desactivar',
  'org.quitarBaja': 'Quitar esta baja de la lista',
  'org.eliminarClub': 'Eliminar club (solo si no tiene miembros ni suscripciones)',
  'org.escudo': 'Escudo del club',
  'org.correoContacto': 'Correo de contacto',
  'org.direccion': 'Dirección / sede',
  'org.telefonoDigitos': 'Teléfono (solo números)',
  'org.enDirectorio': 'Mostrar este club en el directorio público de DINAMYT',
  'miembro.edicionStaff': 'Ficha del miembro',
  'miembro.cinturonPromocion': 'Cinturón (promoción)',
  'miembro.emergencia': 'Contacto de emergencia',
  'miembro.nacimiento': 'Fecha de nacimiento',
  'miembro.genero': 'Género',
  'miembro.notasMedicas': 'Notas médicas (se guardan cifradas)',
  'miembro.telefono': 'Teléfono',
  'miembro.tipoSangre': 'Tipo de sangre',
  // Una línea que diga QUÉ se hace en esta pantalla, y nada más. Lo demás —los
  // dos caminos, qué pasa al aceptar— se ve en los dos apartados de abajo.
  'codigo.intro': 'Aquí decides quién entra a tu club: comparte tu código o envía una invitación.',
  'codigo.tuCodigo': '1 · Tu código',
  'codigo.pidenEntrar': 'Piden entrar',
  'codigo.aceptar': 'Aceptar',
  'codigo.rechazar': 'Rechazar',
  'codigo.verElMio': 'Ver el código de mi club',
  'codigo.generar': 'Generar un código',
  'codigo.regenerar': 'Genera uno nuevo. Quien ya entró sigue dentro.',
  'codigo.sinCodigo': 'Tu club no admite entradas por código.',
  'codigo.pasaEnlace': 'Pásale este enlace:',
  'codigo.nadieEspera': 'Nadie está esperando.',
  'codigo.sinContrasena': 'Aún no ha puesto su contraseña',
  'codigo.correoInvitado': 'Correo de quien invitas',
  'codigo.correoFalta': 'Escribe el correo de quien invitas.',
  'codigo.nombreSiNoTiene': 'Nombre completo (solo si todavía no tiene cuenta)',
  'codigo.mensajeOpcional': 'Un mensaje para ella (opcional)',
  'codigo.ejemploMensaje': '«eres del grupo de los martes»',
  'codigo.leLlega': 'Le llega un correo y le aparece en su DINAMYT.',
  'zona.deEsteDispositivo': 'Zona de este dispositivo',
  'zona.usarLaDeAqui': 'Usar la de este dispositivo',
  'panel.abrirOrganizacion2': 'Abrir mi organización',
  'club.logo2': 'Logo del club',
  'comun.iniciarSesion2': 'Iniciar sesión',
  'login.olvidada2': '¿Olvidaste tu contraseña?',
  'comun.codigo2': 'Código',
  'avisos.deTuClub2': 'Avisos de tu club',
  'avisos.marcarLeido2': 'Marcar como leído',
  'club.mensajePh': 'Opcional: «soy el papá de Ana», «entreno los martes»',
  'avisos.apagar': 'Puedes apagarlos cuando quieras desde la campana.',

  'club.cargando': 'Cargando la información de tu club…',
  'org.cargando': 'Cargando tu organización…',

  'perfil.cargando': 'Cargando tu perfil…',

  // ── Planes ──
  // El escaparate. Es publico: lo lee gente que todavia no tiene cuenta, y por
  // eso se traduce entero — la pagina que decide una compra no puede ser la
  // unica que solo habla un idioma.
  'planes.eyebrow': 'Suscripción por organización',
  'planes.titulo': 'Planes',
  'planes.comoSeCobra': 'Cómo se cobra',
  'planes.porOrg': 'Por organización',
  'planes.porOrgDetalle': 'club, liga o federación, no por persona',
  'planes.cuentaGratis': 'La cuenta es gratis',
  'planes.cuentaGratisDetalle': 'se paga que el club use las apps',
  'planes.seCotiza': 'El precio se cotiza',
  'planes.seCotizaDetalle': 'depende del tamaño del club',
  'planes.sinPasarela': 'Sin pasarela',
  'planes.sinPasarelaDetalle': 'efectivo, transferencia, Nequi o Daviplata',
  'planes.pedirCotizacion': 'Pedir una cotización',
  'planes.pedirCotizacionCorta': 'Pedir cotización',
  'planes.asuntoGenerico': 'quiero una cotización',
  'planes.queEntra': 'Qué entra en cada plan',
  'planes.errorCargar': 'No se pudieron cargar los planes. Escríbenos a',
  'planes.errorCargar2': 'y te contamos por correo.',
  'planes.dudas': '¿Dudas sobre cuál te conviene, o necesitas algo que no está en esta lista?',
  // Lo que se lleva quien contrata cada aplicacion. Cada linea dice QUE
  // CONSIGUE, no con que mecanismo: nadie contrata un carnet QR, se contrata
  // dejar de perseguir a quien no pago.
  'planes.memb1': 'Sabes quién está al día y quién debe',
  'planes.memb2': 'Cobras, y el vencimiento se actualiza solo',
  'planes.memb3': 'Pasas lista en la puerta, con o sin internet',
  'planes.memb4': 'Tus alumnos se enteran antes de que se les venza',
  'planes.memb5': 'Ves el recaudo y la asistencia del mes',
  'planes.camp1': 'Montas el campeonato y armas las llaves',
  'planes.camp2': 'Los maestros inscriben a su gente y tú apruebas',
  'planes.camp3': 'Cada juez puntúa desde su tatami',
  'planes.camp4': 'El público sigue el marcador en vivo',
  'planes.camp5': 'Al terminar, resultados publicados y reportes listos',
  'planes.acad1': 'Cada alumno ve qué le falta para el próximo cinturón',
  'planes.acad2': 'Sus evaluaciones de grado quedan guardadas',

  'comun.cargando': 'Cargando…',
  'comun.cancelar': 'Cancelar',
  'comun.aceptar': 'Aceptar',
  'comun.cerrar': 'Cerrar',
  'comun.volver': 'Volver',
  'comun.error': 'Algo salió mal.',
  'comun.reintentar': 'Reintentar',

  // ── Pie ──
  'pie.ayuda': '¿Necesitas ayuda?',
  'pie.planes': 'Planes',
  'pie.privacidad': 'Privacidad',
  'pie.resultados': 'Resultados',
} as const;

export type ClaveTexto = keyof typeof es;

// ─── Inglés ──────────────────────────────────────────────────────────────────
//
// Traducido, no calcado. Dos decisiones que se repiten en todo el archivo:
//
//   · «Maestro» se queda como *Master*, no *Teacher*: es el título del arte
//     marcial, y quien lo lee en inglés lo espera así.
//   · «Mi club» / «Mi organización» conservan el posesivo. Son la casa de
//     quien entra, y en inglés «The club» suena a directorio ajeno.
const en: Record<ClaveTexto, string> = {
  'catalog.titulo': "Martial arts and belts",
  'catalog.descripcionAdmin': "Maintain the DINAMYT templates. For each martial art, the one in use applies to anyone who hasn’t chosen another.",
  'catalog.descripcionOrg': "The belts used to teach each martial art. Your clubs inherit the list in use, except those that chose another one.",
  'catalog.descripcionClub': "The martial arts your club teaches and the belts of each one. The ones on your students’ profile and card come from here.",
  'catalog.sinArtes': "You haven’t said which martial arts are trained here yet. Add the first one to get its belts.",
  'catalog.agregarArte': "Add a martial art:",
  'catalog.arteAgregada': "Added:",
  'catalog.quitarArte': "Remove",
  'catalog.quitarArteTitulo': "Remove this martial art?",
  'catalog.quitarArteDetalleClub': "It will no longer show on your students’ profile or card. Previously awarded grades are kept and come back if you add it again.",
  'catalog.quitarArteDetalleOrg': "Clubs that inherit its list will use the DINAMYT one instead. Previously awarded grades are kept.",
  'catalog.arteQuitada': "Removed:",
  'catalog.errorArtes': "Could not change the martial arts.",
  'catalog.cinturones': "Belts",
  'catalog.laDeDinamyt': "The DINAMYT one",
  'catalog.laHeredada': "Your federation’s or league’s",
  'catalog.sinCinturones': "No belts",
  'catalog.ninguna': "Go without belts",
  'catalog.ningunaTitulo': "Leave this martial art without belts?",
  'catalog.ningunaDetalle': "The belt will no longer show on profiles or cards. Previously awarded grades are kept and come back if you choose a list.",
  'catalog.ningunaPuesta': "This martial art now has no belts.",
  'catalog.verListas': "View and adjust the lists",
  'catalog.ocultarListas': "Hide the lists",
  'catalog.abrir': "Open catalog",
  'catalog.ocultar': "Hide catalog",
  'catalog.cargando': "Loading martial arts and belt lists…",
  'catalog.errorCarga': "Could not load the catalog.",
  'catalog.arte': "Martial art",
  'catalog.nueva': "Create list",
  'catalog.sinListas': "There are no lists for this martial art. Create the first one or choose another art.",
  'catalog.plantilla': "DINAMYT template",
  'catalog.propia': "Own list",
  'catalog.organizacion': "Organization list",
  'catalog.publicada': "Published",
  'catalog.borrador': "Draft",
  'catalog.enUso': "In use",
  'catalog.usar': "Use this list",
  'catalog.usarTitulo': "Use this list in your organization?",
  'catalog.usarDetalle': "Your clubs will inherit it, except those that chose another one. Previously awarded grades are kept.",
  'catalog.usarTituloClub': "Use this list in your club?",
  'catalog.usarDetalleClub': "Its belts will be the ones to choose from on each student’s profile. Previously awarded grades are kept.",
  'catalog.usarTituloAdmin': "Put this template in use?",
  'catalog.usarDetalleAdmin': "It will apply to organizations that haven’t chosen another one, and to their clubs. Previously awarded grades are kept.",
  'catalog.usada': "List in use.",
  'catalog.errorUsar': "Could not change the list in use.",
  'catalog.grado': "grade",
  'catalog.grados': "grades",
  'catalog.verFuente': "View source",
  'catalog.sinFuente': "No reference provided",
  'catalog.editar': "Edit list",
  'catalog.copiar': "Create own copy",
  'catalog.errorCopiar': "Could not copy the list.",
  'catalog.copia': "Copy of",
  'catalog.edicion': "Edit belt list",
  'catalog.creacion': "New belt list",
  'catalog.nombre': "List name",
  'catalog.fuente': "Federation or reference",
  'catalog.fuenteUrl': "Source link",
  'catalog.fuenteEdicion': "Reference edition or date",
  'catalog.alcance': "Country, association or scope",
  'catalog.notas': "Reference notes",
  'catalog.opcional': "Optional",
  'catalog.orden': "Grades, from first to highest",
  'catalog.ordenPista': "This list follows the student’s progression. Kyu or kup numbers may run in the opposite direction.",
  'catalog.agregar': "Add grade",
  'catalog.sinGrados': "There are no grades yet. Save the draft or add the first grade.",
  'catalog.gradoNuevo': "New grade",
  'catalog.gradoNombre': "Grade name",
  'catalog.familia': "Grade system",
  'catalog.numero': "Grade number",
  'catalog.color': "Main color",
  'catalog.segundoColor': "Second color",
  'catalog.patron': "Belt design",
  'catalog.familiaLocal': "Custom grade",
  'catalog.familiaKup': "Kup",
  'catalog.familiaKyu': "Kyu",
  'catalog.familiaGup': "Gup",
  'catalog.familiaPoom': "Poom",
  'catalog.familiaDan': "Dan",
  'catalog.patronSolid': "Single color",
  'catalog.patronStripe': "Stripe",
  'catalog.patronTip': "Tip",
  'catalog.patronBicolor': "Two colors",
  'catalog.patronBands': "Alternating bands",
  'catalog.subir': "Move up",
  'catalog.bajar': "Move down",
  'catalog.editarGrado': "Edit grade",
  'catalog.cerrarGrado': "Close grade",
  'catalog.retirar': "Remove grade",
  'catalog.retirarTitulo': "Remove this grade from the list?",
  'catalog.retirarDetalle': "It will leave the list once you save. Previously awarded grades are kept.",
  'catalog.competenciaPendiente': "Competition groups will be defined using each martial art’s rules.",
  'catalog.guardar': "Save changes",
  'catalog.guardarBorrador': "Save draft",
  'catalog.publicar': "Publish list",
  'catalog.despublicar': "Return to draft",
  'catalog.guardando': "Saving…",
  'catalog.guardado': "List saved.",
  'catalog.publicado': "List published.",
  'catalog.errorGuardar': "Could not save the list.",
  'catalog.conflicto': "What you wrote is still here, but reloading discards it: copy anything you want to keep first.",
  'catalog.recargar': "Reload catalog",
  'catalog.publicarTitulo': "Publish this list?",
  'catalog.publicarDetalleAdmin': "Federations and clubs will be able to use or copy it. The template in use stays the same.",
  'catalog.publicarDetalleOrg': "It will be in use in your organization: your clubs will inherit it, except those that chose another one. Previously awarded grades are kept.",
  'catalog.publicarDetalleClub': "It will be in use in your club: its belts will be the ones to choose from on each student’s profile. Previously awarded grades are kept.",
  'catalog.actualizarTitulo': "Save changes to this published list?",
  'catalog.actualizarDetalle': "Clubs using it will see the changes. Previously awarded grades are kept.",
  'catalog.descartarTitulo': "Discard unsaved changes?",
  'catalog.descartarDetalle': "Changes in this form will be lost.",
  'catalog.descartar': "Discard changes",
  'catalog.errorNombre': "Enter a name for this list.",
  'catalog.errorGradoNombre': "Enter this grade’s name.",
  'catalog.errorGradoDuplicado': "This name is already in the list. Use a different name for each grade.",
  'catalog.errorNumero': "Use a whole number between 1 and 100, or leave this blank.",
  'catalog.errorUrl': "Enter a link starting with https:// or http://.",
  'catalog.errorGrados': "Add at least one grade before publishing.",
  'catalog.errorMaxGrados': "A list can contain up to 100 grades.",
  'catalog.revisarCampos': "Review the highlighted fields before saving.",
  'catalog.sinCambios': "This copy is independent: changes to the original list will not affect it.",
  'catalog.copiaCreada': "Copy created as a draft.",
  'catalog.grupo': "Competition group",
  'catalog.sinGrupo': "Not mapped",
  'catalog.grupoBlanco': "White",
  'catalog.grupoPrincipiante': "Beginner",
  'catalog.grupoIntermedio': "Intermediate",
  'catalog.grupoAvanzado': "Advanced",
  'catalog.grupoNegro': "Black",
  'app.nombre': 'DINAMYT',
  'app.lema': 'The digital ecosystem for martial arts',
  'menu.perfil': 'My profile',
  'menu.salir': 'Sign out',
  'menu.panel': 'My apps',
  'menu.miClub': 'My club',
  'menu.miOrganizacion': 'My organization',
  'menu.admin': 'Administration',
  'menu.modoClaro': 'Light mode',
  'menu.modoOscuro': 'Dark mode',
  'menu.modoSistema': 'Match system',
  'menu.idioma': 'Language',
  'menu.ecosistema': 'Ecosystem',
  'menu.navegacion': 'Go to',
  'menu.abrir': 'Open menu',
  'menu.cerrar': 'Close menu',

  'login.eyebrow': 'Your DINAMYT account',
  'login.titulo': 'Sign',
  'login.tituloAcento': 'in',
  'login.subtitulo': 'One account for the whole ecosystem.',
  'login.yVuelvesA': 'When you sign in, you go back to',
  'login.correo': 'Email',
  'login.contrasena': 'Password',
  'login.entrar': 'Sign in',
  'login.entrando': 'Signing in…',
  'login.recordar': 'Keep me signed in on this device',
  'login.olvidada': 'Forgot your password?',
  'login.verContrasena': 'Show password',
  'login.sinCuenta': "Don't have an account?",
  'login.registrate': 'Sign up',
  'login.error': 'Could not sign in.',

  'registro.eyebrow': 'Your DINAMYT account',
  'registro.titulo': 'Create',
  'registro.tituloAcento': 'account',
  'registro.subtitulo': 'One account for Membresías, Campeonatos and Academy.',
  'recuperar.eyebrow': 'Your DINAMYT account',
  'recuperar.titulo': 'Reset',
  'recuperar.tituloAcento': 'password',

  'panel.saludo': 'Hello,',
  'panel.tusApps': 'Your apps',
  'panel.miOrganizacion': 'My organization',
  'panel.miOrganizacionDesc':
    'Manage your clubs and your people, your club profile, and invitations between organizations and clubs.',
  'panel.abrirOrganizacion': 'Open my organization',
  'panel.entrarA': 'Go to',
  'panel.sinApps': 'You do not have any apps assigned yet.',
  'panel.miClub': 'My club',
  'panel.verMiClub': "See my club's information",
  'panel.admin': 'Ecosystem administration',
  'panel.verCampeonatos': 'See championships and results',

  'perfil.titulo': 'My profile',
  'perfil.apariencia': 'How I see DINAMYT',
  'perfil.aparienciaDesc':
    'Theme, language and your time. They are saved to your account, so they apply across every app and on any device.',
  'perfil.tema': 'Theme',
  'perfil.temaSistema': 'Match system',
  'perfil.temaClaro': 'Light',
  'perfil.temaOscuro': 'Dark',
  'perfil.idioma': 'Language',
  'perfil.tuHora': 'Your time',
  'perfil.guardar': 'Save',
  'perfil.guardando': 'Saving…',
  'perfil.guardado': 'Saved.',

  'perfil.eyebrow': 'One person, one profile',
  'perfil.documento': 'ID number',
  'perfil.misApps': '← My apps',
  'perfil.progreso': 'Your profile is',
  'perfil.completo': '✓ Complete',
  'perfil.pendiente': 'missing',
  'perfil.pendientes': 'missing',
  'perfil.teFalta': 'Still missing:',
  'perfil.requisito':
    'A complete profile is required to enter championships.',
  'perfil.foto': 'Profile photo',
  'perfil.fotoDesc':
    'Upload a photo from your computer or phone. It is cropped to the centre and saved when you press «Save changes».',
  'perfil.tuFoto': 'Your profile photo',
  'perfil.correoVerificado': 'Email verified',
  'perfil.miembroDesde': 'Member since',
  'perfil.datosPersonales': 'Personal details',
  'perfil.nombreCompleto': 'Full name',
  'perfil.nombreSoloLetras': 'Name (letters only)',
  'perfil.telefono': 'Phone',
  'perfil.nacimiento': 'Date of birth',
  'perfil.genero': 'Gender',
  'perfil.selecciona': 'Select…',
  'perfil.tipoSangre': 'Blood type',
  'perfil.porRegistrar': 'Not recorded',
  'perfil.emergencia': 'Emergency contact',
  'perfil.parentesco': 'Relationship',
  'perfil.parentescoContacto': "Contact's relationship",
  'perfil.notasMedicas': 'Allergies, conditions, medication…',
  'perfil.disciplinas': 'My disciplines and rank',
  'perfil.disciplinaGrado': 'Discipline and rank (your master assigns them)',
  'perfil.cambiarContrasena': 'Change password',
  'perfil.guardarCambios': 'Save changes',
  'perfil.telefonoSoloNumeros': 'Phone (digits only)',
  'perfil.nombreLoCorrigeMaestro':
    'Only your master or an administrator can correct it.',

  'config.titulo': 'Settings',
  'config.eyebrow': 'One account, the same everywhere',
  'config.desc':
    'What you choose here applies in DINAMYT, Championships, Memberships and Academy, and on any device you sign in from.',
  'config.seguridad': 'Security',
  'config.seguridadDesc':
    'You have a single password for all of DINAMYT, and open sessions are closed from here.',
  'config.irAlPerfil': 'My profile',
  'config.desdeElPerfil': 'Settings',
  'config.enElPerfilNo':
    'Theme, language, your time zone and your sessions are changed in Settings.',

  'config.contrasenaActual': 'Current password',
  'config.contrasenaNueva': 'New password',
  'config.actualizarContrasena': 'Update password',
  'config.contrasenaLista': 'Password updated.',
  'config.faltaActual': 'Type your current password.',
  'config.actualizando': 'Updating…',
  'config.cargando': 'Loading…',
  'panel.abrirAdmin': 'Open the admin panel',
  'panel.adminDesc': 'Organizations, members with their role, and plan subscriptions.',
  'panel.membresiasCortado': 'Your access to Memberships is switched off',
  'perfil.sinDisciplinas': 'You have no disciplines registered yet.',
  'perfil.cinturon': 'Belt',
  'perfil.entrenaDesde': 'Training since',
  'perfil.enTuCarnet': 'It is printed on your Memberships card.',
  'perfil.sinCinturon': 'No belt',
  'perfil.loEntrena': 'Trains it',
  'perfil.noLoEntrena': 'Doesn’t train it',
  'perfil.clubSinArtes': 'The club hasn’t said which martial arts it teaches yet, and belts come from there.',
  'perfil.elegirArtes': 'Choose them in “My organization”',
  'perfil.notasMedicasEtq': 'Medical notes (whoever runs your club can see them; stored encrypted)',
  'config.dispositivos': 'Connected devices',
  'config.dispositivosDesc': 'Where your account is open. If you see something you do not recognize, close it.',
  'config.sinOtrasSesiones': 'No other session is open.',
  'comun.cerrarAviso': 'Dismiss',
  'comun.sinDato': 'Not set',
  'e404.titulo': 'This screen does not exist',
  'e404.desc':
    'The address you opened does not match any DINAMYT screen. The link may be mistyped, or the page may have moved.',
  'e404.ruta': 'Address you requested',
  'e404.inicio': 'Go to my home',
  'e404.volver': '← Go back',
  'error.eyebrow': 'Something broke',
  'error.titulo': 'This screen could not load',
  'error.texto': 'Your session is still open. Try again; if it keeps happening, reload the page.',
  'error.reintentar': 'Try again',
  'error.recargar': 'Reload the page',
  'error.volverEntrar': 'Sign in again',
  'planes.todoLoDe': 'Everything in',
  'planes.enUnaSuscripcion': 'in a single subscription.',
  'club.porDefinir': 'Not set yet',
  'menu.superAdmin': 'Super administrator',
  'club.sinClub': 'You do not belong to a club yet.',
  'club.editarFicha': 'Edit the club information',
  'club.logo': 'Club logo',
  'club.nombre': 'Club name *',
  'club.artes': 'Martial arts *',
  'club.artesAyuda': 'Students’ belts come from them. You can change them later in “My organization”.',
  'club.artesFalta': 'Choose at least one martial art.',
  'club.descripcion': 'Description',
  'club.descripcionPh': 'What is trained, for whom, since when…',
  'club.horarios': 'Class schedule',
  'club.sede': 'Venue / address',
  'club.telefono': 'Phone',
  'club.telefonoContacto': 'Contact phone',
  'club.maestros': 'Masters and administrators',
  'login.otraCuenta': 'Sign in with another account',
  'login.recordarme': 'Keep me signed in on this device',
  'login.yaHaySesion': 'You are already signed in',
  'comun.codigo': 'Code',
  'recuperar.nuevaContrasena': 'Choose your new password',
  'comun.iniciarSesion': 'Sign in',
  'recuperar.volverAlLogin': 'Back to sign in',
  'registro.eligeFecha': 'Pick your date',
  'registro.iniciaSesion': 'Sign in',
  'verificar.titulo': 'Confirm your email',
  'poner.enlaceIncompleto': 'This link is incomplete. Open it exactly as you received it, without trimming it.',
  'poner.irAlLogin': 'Go to sign in',
  'poner.titulo': 'Set your password',
  'salir.cerrando': 'Signing you out of DINAMYT…',
  'pie.derechos': 'All rights reserved.',
  'pie.obra': 'DINAMYT Ecosystem is a work protected by copyright.',
  'pie.marca': 'DINAMYT Ecosystem · Martial arts',
  'comun.saltarAlContenido': 'Skip to content',
  'comun.inicioDinamyt': 'DINAMYT, home',
  'pie.ia': 'Built with the help of artificial intelligence.',
  'borrar.titulo': 'Delete my account',
  'borrar.ayuda': 'Deletes your DINAMYT account and your personal data in every app. You have 7 days to change your mind.',
  'borrar.boton': 'Delete my account…',
  'borrar.pregunta': 'Delete your DINAMYT account?',
  'borrar.sesiones': 'Your DINAMYT sessions are closed right now on all your devices. In Memberships and Championships, any open session expires on its own within a day.',
  'borrar.plazo': 'Your account is deleted in 7 days. Until then you can sign in and cancel it.',
  'borrar.queBorra': 'After that your personal data is deleted from DINAMYT, Memberships, Championships and Academy, and you leave all your clubs.',
  'borrar.queQueda': 'The payments your club received and the official results of your competitions are kept.',
  'borrar.sinVuelta': 'After the 7 days this cannot be undone.',
  'borrar.contrasena': 'Your password',
  'borrar.escribe': 'Type BORRAR to confirm',
  'borrar.si': 'Delete my account',
  'borrar.enviando': 'One moment…',
  'borrar.hechoA': 'You asked to delete your account. It will be deleted on ',
  'borrar.hechoB': '. If you change your mind, sign in and cancel it.',
  'borrar.pendienteA': 'Your account will be deleted on ',
  'borrar.pendienteB': '. Until then it stays intact.',
  'borrar.cancelar': 'Cancel the deletion',
  'borrar.cancelado': 'Done: your account will not be deleted.',
  'borrar.enCursoA': 'The time to cancel ended on ',
  'borrar.enCursoB': ': your account is being deleted and this can no longer be stopped.',
  'borrar.error': 'That did not work. Please try again.',
  'priv.ley': 'Ley 1581 de 2012 · Colombia',
  'priv.titulo': 'Privacy policy',
  'priv.actualizado': 'Last updated: December 2026',
  'priv.responsable': 'Who is responsible',
  'priv.responsableIntro': 'DINAMYT is run by a private individual, who is the controller of your data:',
  'priv.respNombre': 'Name:',
  'priv.respDomicilio': 'Domicile:',
  'priv.respCorreo': 'Email:',
  'priv.queDatos': 'What data we process',
  'priv.identificacion': 'Identification:',
  'priv.identificacionTexto': 'name, ID number, email, phone, date of birth, gender and profile photo.',
  'priv.deportivos': 'Sporting:',
  'priv.deportivosTexto': 'club, discipline, grade (belt), weight, entries, competition results and class attendance.',
  'priv.aprendizaje': 'Learning, if your club uses Academy:',
  'priv.aprendizajeTexto': 'when you sign in, the lessons you open, your answers, your grades, your masters\' comments, your promotions and the videos, photos or documents you hand in. A video of you shows your image and your voice.',
  'priv.sensibles': 'Health and emergency (optional):',
  'priv.sensiblesA': 'blood type, medical notes and emergency contact. Medical notes are stored',
  'priv.cifrados': 'encrypted',
  'priv.sensiblesB': '(AES-256-GCM). Blood type and emergency contact do not have that encryption and are printed on your club card. Whoever runs your club can see them, and so can whoever runs the league or federation the club belongs to.',
  'priv.pago': 'Payment:',
  'priv.pagoA': 'a record of payments made at the club (cash, transfer, Nequi, Daviplata). DINAMYT',
  'priv.noProcesa': 'does not process online payments',
  'priv.pagoB': 'and does not store card details.',
  'priv.tecnicos': 'Technical:',
  'priv.tecnicosTexto': 'for each session we store the IP address, the browser or device, the country and the time zone, and we delete it a month after it expires. We also store your language, your theme and, if you turn notifications on, the identifier your browser generates so we can send them.',
  'priv.paraQue': 'What we use them for',
  'priv.uso1': 'Running your single ecosystem account (identity and role-based access).',
  'priv.uso2': 'Managing championships: entries, categories, brackets and public results.',
  'priv.uso3': 'Tracking club memberships and attendance, and sending you reminders (email and push notifications you turn on yourself).',
  'priv.usoAcademy': 'Showing you in Academy what matches your belt, grading what you hand in and keeping your progress.',
  'priv.uso4': 'Keeping your sporting history: every entry records the grade and club you held when you competed.',
  'priv.uso5': 'Protecting your account: showing you your open sessions and letting you close the ones you do not recognise.',
  'priv.conQuien': 'Who we share them with',
  'priv.conQuienTexto': 'With your club or federation: its administrators see their own members. In championships, results are public with your name and your club, as at any sporting event. We do not sell your data or hand it to anyone for advertising.',
  'priv.conQuienAcademy': 'What you hand in on Academy and your grades are seen by the masters of that art at your club, whoever runs the club and DINAMYT support. Your classmates cannot see them.',
  'priv.proveedores': 'Providers that process data on our behalf',
  'priv.proveedoresIntro': 'To work, DINAMYT uses the services of these companies. They are foreign, and your data is stored and processed outside Colombia, mainly in the United States.',
  'priv.prov1': 'Contabo GmbH (Germany): the server DINAMYT runs on and where the database and the uploaded files live. The machine is in the United States (Carlstadt, New Jersey), and Contabo also keeps a daily copy of the whole server for 10 days.',
  'priv.prov2': 'Resend (United States): delivers your account emails, such as the verification code, invitations and password changes. It receives your email address and the content of that message.',
  'priv.prov3': 'Cloudflare (United States): everything you send and receive passes through its network before it reaches our server. It also resolves the dinamyt.org domain and receives the emails you write to our support addresses.',
  'priv.prov4': 'Google (United States): the Gmail inbox where we read those support emails.',
  'priv.prov5': 'Your browser\'s notification service (Google, Apple, Mozilla or Microsoft): delivers notifications if you turn them on. The content travels encrypted.',
  'priv.proveedoresCierre': 'We do not use third-party analytics or advertising.',
  'priv.ia': 'Artificial intelligence',
  'priv.iaTexto': 'DINAMYT is developed with the help of artificial intelligence: part of its code and its text was written with AI tools. The application does not use artificial intelligence to make decisions about you and does not send your data to any AI provider.',
  'priv.cookies': 'Cookies and data in your browser',
  'priv.cookiesTexto': 'We use only the cookies and browser storage the application needs to work: keeping you signed in, remembering your preferences and holding what you do offline until it can be sent. There are no advertising or tracking cookies.',
  'priv.cookiesVideos': 'In Academy, videos linked from YouTube or Google Drive load from Google: when you open one, Google receives your IP address and may store data in your browser. YouTube ones use its privacy-enhanced mode. Videos uploaded to Academy come from our own server.',
  'priv.derechos': 'Your rights (habeas data)',
  'priv.derechosA': 'You may access, update, correct and delete your data, and withdraw your authorisation. You edit most of it yourself in',
  'priv.miPerfil': 'My profile',
  'priv.derechosB': '. You can delete your account yourself in Settings. To ask for it by email or to make a complaint, write to',
  'priv.derechosC': 'from the email address of your account. We reply within fifteen business days. If your problem is signing in or using the account, write to',
  'priv.derechosD': '. Minors are registered and managed with their guardian\'s authorisation.',
  'priv.sic': 'If the reply does not satisfy you, you can take the matter to the Superintendencia de Industria y Comercio.',
  'priv.supresion': 'What happens when you ask us to delete your account',
  'priv.supresionTexto': 'When you ask, your DINAMYT sessions are closed and you have 7 days to change your mind: if you sign in again, you can cancel it. After that it can no longer be stopped: we delete your account and your personal data from DINAMYT, Memberships, Championships and Academy. In Championships we delete what is linked to your account; records an organiser entered by hand without linking them to it belong to that organiser, and you ask them. We keep the records the club and the organiser are required to keep: the payments your club received and the official results of the competitions you took part in, which are public and carry your name. Our daily backups are kept for 14 days, and Contabo’s for 10. We also keep copies outside the server, which are replaced less often: your data may remain in them until they are replaced.',
  'priv.supresionAcademy': 'In Academy we delete what you handed in, your grades and your files. What you published as a master (lessons, assessments and announcements) stays for your students, without your name: if you do not want it to stay, delete it before you ask.',
  'priv.seguridad': 'Security and retention',
  'priv.seguridadTexto': 'Hashed passwords (bcrypt), encrypted medical notes, role-based access and HTTPS. Data is kept for as long as your account exists. What you upload to Academy for a task and never hand in is deleted after 30 days. The sporting history is immutable by design: it records what happened at each competition.',
  'priv.volver': '← Back to home',
  'portada.entrar': 'Sign in',
  'portada.eyebrow': 'Martial arts · Colombia',
  'portada.titulo1': 'No more',
  'portada.titulo2': 'paper',
  'portada.titulo3': 'ledgers.',
  'portada.sub': 'Memberships, attendance and championships for your martial arts club. Your students sign in with the same account you do.',
  'portada.crearCuenta': 'Create my account',
  'portada.verResultados': 'See results',
  'portada.gratis': 'The account is free. The apps come with the club subscription:',
  'portada.comoSeCobra': 'how pricing works',
  'portada.ahora': 'Happening now',
  'portada.enVivo': 'Live',
  'portada.tiempoReal': 'Mats and results in real time →',
  'portada.empieza': 'Start with your club',
  'portada.empiezaSub': 'Create your account, set up your club and share the code with your students.',
  'portada.escribenos': 'Write to us',
  'portada.sinRed': 'No connection needed',
  'portada.sinRedSub': 'If the arena loses its internet, the championship carries on. If the club loses its own, so does the class.',
  'portada.paraTuArte': 'For your art',
  'portada.cadaQuien': 'Everyone sees their own',
  'portada.cifra.tatamis': 'mats at once',
  'portada.cifra.jueces': 'judges per mat',
  'portada.cifra.planes': 'plan types',
  'portada.cifra.marcar': 'ways to check in',
  'portada.cifra.sinSenal': 'days without signal',
  'rol.federacion': 'Federation',
  'rol.maestro': 'Master',
  'rol.auxiliar': 'Assistant',
  'rol.acudiente': 'Guardian',
  'rol.alumno': 'Student',
  'rol.juez': 'Judge',
  'apps.eyebrow': 'The ecosystem',
  'apps.titulo': 'One account, your apps',
  'apps.aria': 'Applications',
  'apps.noSeOfrece': 'Not offered yet.',
  'apps.teAvisamos': 'if you want it for your club and we will let you know.',
  'apps.proximamente': 'Coming soon',
  'apps.enProduccion': 'In production',
  'apps.memb.titulo': 'The club, up to date',
  'apps.memb.l1': 'You know who is paid up and who owes',
  'apps.memb.l2': 'You take payment and the due date updates itself',
  'apps.memb.l3': 'You take attendance at the door, no paper',
  'apps.memb.l4': 'Your students hear about it before they fall behind',
  'apps.memb.l5': "You see the month's income and attendance",
  'apps.memb.cta': 'Go to Memberships',
  'apps.camp.titulo': 'The tournament, end to end',
  'apps.camp.l1': 'You set up the championship and build the brackets',
  'apps.camp.l2': 'Masters enter their people and you approve',
  'apps.camp.l3': 'Each judge scores from their own mat',
  'apps.camp.l4': 'The public follows the scoreboard live',
  'apps.camp.l5': 'When it ends, the results stay published',
  'apps.camp.cta': 'See championships',
  'apps.camp.reglamentos': 'Competition rules:',
  'apps.acad.titulo': "The practitioner's training",
  'apps.acad.l1': 'Every student sees what is left for the next belt',
  'apps.acad.l2': 'Their grading assessments stay in their history',
  'apps.acad.l3': 'The master follows the whole group',
  'apps.acad.cta': 'Go to Academy',
  'demo.camp': 'Championships · the scoreboard',
  'demo.tatami': 'Mat 1 · Semi-final',
  'demo.jueces': '4 judges + centre',
  'demo.memb': 'Memberships · taking attendance',
  'demo.marco': 'Ana Gómez checked in',
  'demo.conCarnet': 'She used her card',
  'demo.alDia': 'Paid up',
  'pag.de': 'of',
  'pag.anterior': '‹ Previous',
  'pag.siguiente': 'Next ›',
  'avisos.deTuClub': 'Your club notifications',
  'avisos.listo': 'Done. We will write to you when someone asks to join your club.',
  'avisos.pedir': 'Shall we let you know when something happens in your club?',
  'avisos.marcarLeido': 'Mark as read',
  'sesion.sigoAqui': 'I am still here',
  'sesion.porCerrarse': 'Your session is about to close',
  'club.entrarTitulo': 'Join a club',
  'club.codigo': 'Club code',
  'club.codigoPh': 'Club code (e.g. K7QM3XPD)',
  'club.mensajeMaestro': 'Message for the master',
  'club.esperando': 'Waiting for the master',
  'geo.pais': 'Country',
  'geo.ciudad': 'City',
  'geo.escribeCiudad': 'Type the city',
  'geo.volverLista': 'Back to the city list',
  'geo.eligePais': 'Choose the country…',
  'org.eresTu': 'This is you: you do not change your own role here',
  'org.tuFilaNota': 'Your role and access are changed by another administrator, or the super administrator.',
  'fecha.cambiarVista': 'Switch between days and years',
  'org.sinOrganizacion': 'You do not manage any organization.',
  'org.invitarClub': 'Invite an existing club',
  'org.buscarGente': 'Search the club members',
  'org.buscarPh': 'Search by name or email…',
  'org.quitarDelClub': 'Remove from the club',
  'org.gestionClub': 'Club management',
  'org.gestionOrganizacion': 'Organization management',
  'org.buscarClub': 'Search clubs by name',
  'org.activar': 'Activate',
  'org.desactivar': 'Deactivate',
  'org.quitarBaja': 'Remove this leaver from the list',
  'org.eliminarClub': 'Delete club (only if it has no members or subscriptions)',
  'org.escudo': 'Club crest',
  'org.correoContacto': 'Contact email',
  'org.direccion': 'Address / venue',
  'org.telefonoDigitos': 'Phone (digits only)',
  'org.enDirectorio': 'Show this club in the public DINAMYT directory',
  'miembro.edicionStaff': 'Member profile',
  'miembro.cinturonPromocion': 'Belt (promotion)',
  'miembro.emergencia': 'Emergency contact',
  'miembro.nacimiento': 'Date of birth',
  'miembro.genero': 'Gender',
  'miembro.notasMedicas': 'Medical notes (stored encrypted)',
  'miembro.telefono': 'Phone',
  'miembro.tipoSangre': 'Blood type',
  'codigo.intro': 'Here you decide who joins your club: share your code or send an invitation.',
  'codigo.tuCodigo': '1 · Your code',
  'codigo.pidenEntrar': 'Waiting to join',
  'codigo.aceptar': 'Accept',
  'codigo.rechazar': 'Decline',
  'codigo.verElMio': 'See my club code',
  'codigo.generar': 'Generate a code',
  'codigo.regenerar': 'Generates a new one. Whoever already joined stays in.',
  'codigo.sinCodigo': 'Your club does not accept code entries.',
  'codigo.pasaEnlace': 'Send them this link:',
  'codigo.nadieEspera': 'Nobody is waiting.',
  'codigo.sinContrasena': 'They have not set their password yet',
  'codigo.correoInvitado': 'Email of the person you invite',
  'codigo.correoFalta': 'Type the email of the person you invite.',
  'codigo.nombreSiNoTiene': 'Full name (only if they do not have an account yet)',
  'codigo.mensajeOpcional': 'A message for them (optional)',
  'codigo.ejemploMensaje': '“you are in the Tuesday group”',
  'codigo.leLlega': 'They get an email and it shows up in their DINAMYT.',
  'zona.deEsteDispositivo': 'This device time zone',
  'zona.usarLaDeAqui': 'Use this device time zone',
  'panel.abrirOrganizacion2': 'Open my organization',
  'club.logo2': 'Club logo',
  'comun.iniciarSesion2': 'Sign in',
  'login.olvidada2': 'Forgot your password?',
  'comun.codigo2': 'Code',
  'avisos.deTuClub2': 'Your club notifications',
  'avisos.marcarLeido2': 'Mark as read',
  'club.mensajePh': 'Optional: “I am Ana’s father”, “I train on Tuesdays”',
  'avisos.apagar': 'You can switch them off any time from the bell.',
  'club.cargando': 'Loading your club information…',
  'org.cargando': 'Loading your organization…',
  'perfil.cargando': 'Loading your profile…',
  'planes.eyebrow': 'Subscription per organization',
  'planes.titulo': 'Plans',
  'planes.comoSeCobra': 'How billing works',
  'planes.porOrg': 'Per organization',
  'planes.porOrgDetalle': 'club, league or federation, not per person',
  'planes.cuentaGratis': 'The account is free',
  'planes.cuentaGratisDetalle': 'you pay for the club to use the apps',
  'planes.seCotiza': 'Pricing is quoted',
  'planes.seCotizaDetalle': 'it depends on the size of the club',
  'planes.sinPasarela': 'No payment gateway',
  'planes.sinPasarelaDetalle': 'cash, bank transfer, Nequi or Daviplata',
  'planes.pedirCotizacion': 'Request a quote',
  'planes.pedirCotizacionCorta': 'Request a quote',
  'planes.asuntoGenerico': 'I would like a quote',
  'planes.queEntra': "What each plan includes",
  'planes.errorCargar': 'Plans could not be loaded. Write to us at',
  'planes.errorCargar2': 'and we will tell you by email.',
  'planes.dudas': 'Not sure which one fits, or need something that is not on this list?',
  'planes.memb1': 'You know who is up to date and who owes',
  'planes.memb2': 'You take payment, and the due date updates itself',
  'planes.memb3': 'You take attendance at the door, online or not',
  'planes.memb4': 'Your students hear about it before it runs out',
  'planes.memb5': "You see the month's revenue and attendance",
  'planes.camp1': 'You set up the championship and build the brackets',
  'planes.camp2': 'Masters enter their people and you approve',
  'planes.camp3': 'Each judge scores from their own mat',
  'planes.camp4': 'The audience follows the scoreboard live',
  'planes.camp5': 'When it ends, results published and reports ready',
  'planes.acad1': 'Each student sees what is left for the next belt',
  'planes.acad2': 'Their grading assessments are kept',

  'comun.cargando': 'Loading…',
  'comun.cancelar': 'Cancel',
  'comun.aceptar': 'OK',
  'comun.cerrar': 'Close',
  'comun.volver': 'Back',
  'comun.error': 'Something went wrong.',
  'comun.reintentar': 'Try again',

  'pie.ayuda': 'Need help?',
  'pie.planes': 'Plans',
  'pie.privacidad': 'Privacy',
  'pie.resultados': 'Results',
};

const DICCIONARIOS: Record<Idioma, Record<ClaveTexto, string>> = { es, en };

interface I18nContexto {
  idioma: Idioma;
  setIdioma: (i: Idioma) => void;
  t: (clave: ClaveTexto) => string;
}

const Ctx = createContext<I18nContexto | null>(null);

/**
 * El idioma del NAVEGADOR, reducido a los que hablamos.
 *
 * Es lo que se usa cuando la persona todavía no ha elegido. Un alumno que
 * abre DINAMYT con el teléfono en inglés no tiene por qué encontrarse la
 * pantalla en español y tener que ir a buscar dónde se cambia: eso es lo
 * mismo que ya hace la zona horaria (§4.12), que se detecta sola.
 *
 * `navigator.languages` antes que `navigator.language`: la lista trae el
 * orden de preferencia de verdad, y la primera que sepamos hablar es la que
 * gana. Si no hay ninguna, español, que es donde está todo el uso de hoy.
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

/**
 * El idioma elegido, FUERA de React, en el mismo orden que `I18nProvider`: la
 * cookie compartida, la copia local y el navegador. Para `lib/fechas.ts` y
 * `lib/roles.ts`, que son funciones sueltas y no pueden usar el hook.
 */
export function idiomaActual(): Idioma {
  if (typeof window === 'undefined') return 'es';
  const compartido = idiomaDeLaCookie();
  if (compartido) return compartido;
  try {
    const guardado = localStorage.getItem(STORAGE_KEY);
    if (guardado === 'es' || guardado === 'en') return guardado;
  } catch {
    /* modo incógnito: se sigue con la detección */
  }
  return idiomaDelNavegador();
}

/** Un texto del diccionario fuera de React (ver `idiomaActual`). */
export function textoFueraDeReact(clave: ClaveTexto): string {
  return DICCIONARIOS[idiomaActual()][clave] ?? es[clave] ?? clave;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Se arranca en 'es' y se corrige tras montar: el servidor no puede leer
  // `localStorage` ni `navigator`, y renderizar otro idioma aquí rompería la
  // hidratación.
  const [idioma, setIdiomaEstado] = useState<Idioma>('es');

  useEffect(() => {
    // El orden importa, y es el mismo que el de la zona horaria: lo que la
    // persona ELIGIÓ manda sobre lo que se detecta. Sin esto, quien puso
    // español a mano en un teléfono en inglés volvería al inglés cada vez.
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
