'use client';

import axios from 'axios';
import type { Arte, Cinturon } from './cinturones';

/**
 * Cliente de la API de Membresías. Un solo servidor: esta app ya no consulta al
 * ecosistema DINAMYT para nada — ni login, ni roster, ni perfiles.
 */
/**
 * La API se consume bajo el MISMO origen que la web, vía el rewrite de
 * `next.config.ts`. De eso depende que la sesión sobreviva a una recarga: si el
 * navegador hablara directo con Render, la cookie sería de terceros y Safari la
 * bloquearía (Firefox la aísla).
 *
 * Es el camino por defecto y no depende de ninguna variable: dejar esto a una
 * variable que hay que acordarse de poner es justo lo que dejaba la sesión
 * muerta al recargar. Para volver al modo directo hacen falta las DOS:
 * `NEXT_PUBLIC_API_MODE=directo` y `NEXT_PUBLIC_API_URL`.
 */
const API_URL =
  process.env.NEXT_PUBLIC_API_MODE === 'directo' && process.env.NEXT_PUBLIC_API_URL
    ? process.env.NEXT_PUBLIC_API_URL
    : '/api';

/**
 * La sesión vive en una cookie httpOnly que pone la API: no es accesible desde
 * aquí, y por eso un script inyectado en la página no puede robarla.
 *
 * `tokenEnMemoria` es el plan B para cuando la web y la API están en dominios
 * distintos (Vercel + Render): ahí la cookie es de terceros y Safari la bloquea
 * de plano. En ese caso la sesión funciona igual, pero muere al recargar. La
 * solución de fondo es servir ambas bajo el mismo dominio — nunca volver a
 * localStorage, que es lo que se acaba de quitar.
 */
let tokenEnMemoria: string | null = null;

/** Solo el perfil, para pintar rápido. Sin él, nada: el token no se guarda. */
const USER_KEY = 'membresias_user';
/**
 * Restos de cuando la web recordaba POR SU CUENTA si la sesión venía del
 * portal. Ya no: lo dice el servidor en la respuesta de `POST /auth/logout`.
 *
 * La marca vivía aquí y se perdía sola. La borraba cualquier 401 —el propio
 * `cerrarSesion` de abajo la borraba— y no llegaba a existir si se había
 * entrado con contraseña, aunque hubiera sesión del portal abierta en el mismo
 * navegador. Cuando faltaba, «Salir» no pasaba por el portal, la sesión de
 * DINAMYT seguía viva, y el siguiente «entrar con DINAMYT» metía a la persona
 * dentro sin enseñarle una sola pantalla: salir y aparecer dentro otra vez.
 * Solo a la SEGUNDA se salía del todo, porque esa reentrada sí había dejado la
 * marca puesta. Ver `BotonSalir`.
 *
 * La clave se sigue borrando para no dejar basura en navegadores que ya la
 * tienen.
 */
const ORIGEN_SSO_KEY_VIEJA = 'membresias_origen_sso';
const COOKIE_CSRF = 'membresias_csrf';

export type Rol = 'owner' | 'staff' | 'guardian' | 'student';

export interface Usuario {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  /** Uno por arte que entrena, en el orden del club. */
  belts: Cinturon[];
  /** Desde cuándo entrena, si el maestro lo puso. Ver `GET /mi`. */
  trainsSince: string | null;
  /**
   * Cuándo nació. Viaja aunque esté vacía —y sobre todo entonces—: es lo que le
   * dice a «Mis datos» si el campo va editable (nunca se puso) o de solo
   * lectura (ya está, y a partir de ahí la corrige el maestro).
   */
  birthDate: string | null;
  /**
   * Cuándo se expidió su carnet ('YYYY-MM-DD'). De aquí sale la vigencia
   * impresa, y solo la mueve reexpedirlo: ver `POST /users/:id/carnet`.
   */
  carnetEmitidoEl: string | null;
  /** Ficha de seguridad: va impresa en el carnet. */
  bloodType: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  role: Rol;
  isSuperAdmin: boolean;
  orgId: string | null;
  isActive: boolean;
  /**
   * Si la ficha de esta persona la gobierna el portal DINAMYT.
   *
   * Cuando es `true`, sus datos personales —nombre, correo, teléfono, foto,
   * nacimiento, sangre, cinturón y contacto de emergencia— se editan allí y
   * aquí solo se leen: la misma cuenta entra también a Campeonatos y a
   * Academy, y las tres tienen que decir lo mismo. Lo del CLUB (plan, estado,
   * PIN, clase, pagos, carnet) se sigue editando aquí.
   *
   * En un club que usa Membresías como producto independiente es `false` y no
   * cambia nada. Ver `lib/ecosistema.ts` en la API.
   */
  enElEcosistema: boolean;
}

export interface Club {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  /** Escudo del club: dirección, no la imagen. Ver `urlFoto`. */
  logoUrl: string | null;
  /** Las artes que enseña, con sus cinturones. Vacío: aún no lo ha dicho. */
  arts: Arte[];
  /**
   * El maestro del club (la cuenta con rol `owner`). Viene con la sesión
   * porque lo firma el carnet, y así ninguna pantalla lo pide aparte.
   */
  ownerName: string | null;
  isActive: boolean;
  /** Si el escudo del club lo pone el portal DINAMYT. Ver `Usuario`. */
  enElEcosistema: boolean;
  /** Cuántas cuentas activas tiene. Lo calcula `GET /orgs`. */
  usuariosActivos?: number;
  /**
   * Desde cuándo su plan NO está al día, según el ecosistema. `null` = al día
   * o no consta. Es DISTINTO de `isActive`: aquel es «lo apagó el superadmin»
   * y esto es «venció su plan», que se arregla pagando.
   */
  planBloqueadoDesde?: string | null;
}

/**
 * Dirección real de una foto de perfil.
 *
 * La API no devuelve la imagen dentro del JSON —sería medio mega de roster en
 * cada pantalla—, sino la ruta que la sirve: `/users/<id>/foto?v=…`. Esa ruta
 * es relativa a la API, y quién es la API depende del despliegue, así que el
 * prefijo se pone aquí y no en el servidor. Ver `lib/fotos.ts` de la API.
 *
 * Lo que ya viene absoluto (`https://…`) o incrustado (`data:…`) pasa tal cual:
 * un club puede alojar las fotos donde quiera.
 */
export function urlFoto(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (/^(https?:|data:|blob:)/i.test(valor)) return valor;
  return `${API_URL}${valor}`;
}

export function guardarToken(token: string) {
  tokenEnMemoria = token;
}
export function obtenerToken(): string | null {
  return tokenEnMemoria;
}

/** Valor de una cookie legible por JavaScript (la de CSRF lo es a propósito). */
function leerCookie(nombre: string): string | null {
  if (typeof document === 'undefined') return null;
  const partes = document.cookie.split('; ');
  for (const p of partes) {
    const i = p.indexOf('=');
    if (i > 0 && p.slice(0, i) === nombre) return decodeURIComponent(p.slice(i + 1));
  }
  return null;
}

export function guardarUsuario(u: Usuario) {
  if (typeof window !== 'undefined') localStorage.setItem(USER_KEY, JSON.stringify(u));
}
export function obtenerUsuario(): Usuario | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as Usuario;
    // Una versión anterior de la app lo guardaba sin `belts`.
    return { ...u, belts: u.belts ?? [] };
  } catch {
    return null;
  }
}
export function cerrarSesion() {
  tokenEnMemoria = null;
  if (typeof window === 'undefined') return;
  localStorage.removeItem(USER_KEY);
  // Restos de la versión anterior, cuando el token vivía aquí. Se borra para
  // no dejar sesiones viejas al alcance de cualquier script.
  localStorage.removeItem('membresias_token');
  localStorage.removeItem(ORIGEN_SSO_KEY_VIEJA);
}

// `withCredentials` es lo que hace que la cookie de sesión viaje (y que el
// navegador acepte la que responde el login) cuando la API está en otro origen.
export const api = axios.create({ baseURL: API_URL, withCredentials: true });

api.interceptors.request.use((cfg) => {
  // La cookie httpOnly va sola; la cabecera solo se usa cuando el navegador
  // bloqueó la cookie y quedó el respaldo en memoria.
  const t = obtenerToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;

  // Token de doble envío: la API compara esta cabecera con la cookie de CSRF.
  // Solo hace falta en lo que cambia estado.
  const metodo = (cfg.method ?? 'get').toUpperCase();
  if (metodo !== 'GET' && metodo !== 'HEAD' && metodo !== 'OPTIONS') {
    const csrf = leerCookie(COOKIE_CSRF);
    if (csrf) cfg.headers['X-CSRF-Token'] = csrf;
  }
  return cfg;
});

/**
 * Evento con el que cualquier petición avisa de que la aplicación está en
 * mantenimiento. Lo escucha `<PorteroMantenimiento>` para enseñar la pantalla
 * de aviso al instante, sin esperar a su siguiente sondeo.
 */
export const EVENTO_MANTENIMIENTO = 'membresias:mantenimiento';

/**
 * El club tiene el plan vencido y la aplicación queda en pausa para él.
 *
 * Es primo del mantenimiento y NO es lo mismo: aquel cierra la aplicación
 * entera para todo el mundo y dura minutos; esto cierra UN club y dura hasta
 * que alguien pague. Por eso son dos eventos y dos pantallas — decir «estamos
 * actualizando» a quien lo que tiene es una factura pendiente lo deja
 * esperando a que se arregle solo.
 */
export const EVENTO_PLAN_VENCIDO = 'membresias:plan-vencido';

/** Lo que viaja en ese evento. `null` = el servidor no lo dijo. */
export interface AvisoPlanVencido {
  /** Desde cuándo está en pausa. Es un instante, no una fecha civil. */
  desde: string | null;
  club: string | null;
  /** El de quien lo lee: renovar le toca solo al maestro. */
  rol: Rol | null;
}

/**
 * Sesión expirada, cuenta desactivada o club suspendido: se limpia y se vuelve
 * al login. Nunca desde el propio /auth/login ni si ya estamos en /login.
 *
 * ── Y NUNCA desde `/auth/me` ──
 *
 * `/auth/me` es el sondeo con el que el guardián de sesión se presenta al
 * arrancar, y ese sondeo compite con el canje del token del portal: React
 * ejecuta los efectos de los hijos antes que los del padre, así que la pantalla
 * de login lanza `POST /auth/sso` y el guardián lanza su `GET /auth/me` sin
 * esperarlo. El `me` sale SIN cookie —todavía no existe— y vuelve 401.
 *
 * Cuando ese 401 llegaba tarde, aquí se hacía `window.location.href` estando ya
 * dentro de la app: una recarga entera, disparada por una petición que ya no
 * significaba nada. Quien lo sufría entraba por el portal, veía la pantalla
 * parpadear y se quedaba con la sesión del servidor viva y la de la app
 * borrada — dos versiones distintas de si había alguien dentro.
 *
 * Su 401 lo interpreta el guardián, que sabe si sigue siendo la respuesta que
 * estaba esperando (ver `AuthProvider`).
 */
api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !error.config?.url?.includes('/auth/login') &&
      !error.config?.url?.includes('/auth/me') &&
      typeof window !== 'undefined' &&
      window.location.pathname !== '/login'
    ) {
      cerrarSesion();
      window.location.href = '/login';
    }
    // 503 con la marca de la API = mantenimiento, no un servidor caído. Se
    // avisa a la app entera; la sesión NO se toca, que es todo el punto de este
    // modo: al terminar, cada quien sigue donde estaba.
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 503 &&
      (error.response?.data as { mantenimiento?: boolean } | undefined)?.mantenimiento &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(EVENTO_MANTENIMIENTO));
    }
    // 402 con la marca de la API = el plan del club no está al día. Como el
    // mantenimiento, la sesión NO se toca: la persona no ha hecho nada malo y
    // al renovar tiene que seguir donde estaba. Y como el 401 de arriba, esto
    // NO redirige: la pantalla la pone el portero, que sabe si la petición
    // sigue significando algo.
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 402 &&
      (error.response?.data as { planVencido?: boolean } | undefined)?.planVencido &&
      typeof window !== 'undefined'
    ) {
      const datos = error.response.data as Partial<AvisoPlanVencido>;
      window.dispatchEvent(
        new CustomEvent<AvisoPlanVencido>(EVENTO_PLAN_VENCIDO, {
          detail: {
            desde: datos.desde ?? null,
            club: datos.club ?? null,
            rol: datos.rol ?? null,
          },
        }),
      );
    }
    return Promise.reject(error);
  },
);

/**
 * Saca un texto de lo que sea que venga en el cuerpo del error.
 *
 * Nuestra API manda siempre `{"error":"texto plano"}`, pero cuando quien
 * responde es el proxy de Vercel —porque no consiguió hablar con Render— el
 * cuerpo es `{"error":{"code":"…","message":"…"}}`. Devolver ese objeto tal
 * cual es lo que reventaba la app entera: React no sabe pintar un objeto
 * (error #31), la excepción escapaba del render y se llevaba la pantalla por
 * delante en vez de mostrar un aviso rojo y ya.
 *
 * El `code` se anexa a propósito: es lo único que distingue «Render estaba
 * dormido» de «el rewrite apunta a ninguna parte», y sin él no hay forma de
 * diagnosticarlo desde la pantalla.
 */
function textoDeError(valor: unknown): string | null {
  if (typeof valor === 'string') return valor.trim() || null;
  if (!valor || typeof valor !== 'object') return null;

  const o = valor as { message?: unknown; code?: unknown };
  const message = typeof o.message === 'string' ? o.message.trim() : '';
  const code = typeof o.code === 'string' ? o.code.trim() : '';

  if (message && code) return `${message} (${code})`;
  return message || code || null;
}

/** Texto legible de un error de la API, para mostrárselo al usuario tal cual. */
export function mensajeError(err: unknown, porDefecto: string): string {
  if (!axios.isAxiosError(err)) return porDefecto;
  const data = err.response?.data as { error?: unknown; message?: unknown } | undefined;
  return textoDeError(data?.error) ?? textoDeError(data?.message) ?? porDefecto;
}

export interface RespuestaLogin {
  token: string;
  csrf: string;
  user: Usuario;
  club: Club | null;
}

export async function login(email: string, password: string): Promise<RespuestaLogin> {
  const { data } = await api.post<RespuestaLogin>('/auth/login', { email, password });
  guardarToken(data.token);
  guardarUsuario(data.user);
  return data;
}

/** Lo que se sabe después de intentar salir. Lo lee el botón de Salir. */
export interface Salida {
  /**
   * Si el servidor confirmó el cierre. En `false` la cookie httpOnly PUEDE
   * seguir viva —solo el servidor puede borrarla—, así que quien llame tiene
   * que contar con que la sesión no está cerrada del todo.
   */
  confirmada: boolean;
  /**
   * Si esta instalación tiene portal DINAMYT y por tanto hay una segunda
   * sesión que cerrar. `null` cuando el servidor no contestó.
   */
  portal: boolean | null;
}

/**
 * Cierra la sesión también en el servidor: la cookie httpOnly solo la borra él.
 *
 * **El fallo ya no se traga en silencio.** Antes, si la llamada no salía —la
 * API dormida en Render, un 503 de mantenimiento, un corte de red— esto
 * limpiaba lo local y devolvía como si todo hubiera ido bien. La cookie seguía
 * valiendo, así que al aterrizar de vuelta en `/login` el `GET /auth/me`
 * contestaba 200 y la pantalla metía a la persona dentro otra vez. Al segundo
 * intento la API ya estaba despierta y sí se salía: el mismo «hay que pulsarlo
 * dos veces». Ahora se devuelve lo que de verdad pasó y `/login?salida=1`
 * remata el trabajo si hizo falta.
 */
export async function logout(): Promise<Salida> {
  let salida: Salida = { confirmada: false, portal: null };
  try {
    const { data } = await api.post<{ ok?: boolean; portal?: boolean }>(
      '/auth/logout',
    );
    salida = { confirmada: true, portal: data?.portal ?? null };
  } catch {
    // La sesión local se limpia igual: dejar a alguien "dentro" porque falló
    // la red sería peor. Lo que NO se hace es dar el cierre por bueno.
  }
  cerrarSesion();
  return salida;
}

/** Revalida la sesión contra el servidor (rol y club pueden haber cambiado). */
export async function obtenerMe(): Promise<{ user: Usuario; club: Club | null }> {
  const { data } = await api.get<{ user: Usuario; club: Club | null }>('/auth/me');
  guardarUsuario(data.user);
  return data;
}

/**
 * ¿Ya se puede volver a entrar? Lo pregunta el botón de la pantalla de pausa.
 *
 * `seguir` es cualquier respuesta que ya no sea «en pausa»: la sesión sirve, o
 * caducó mientras tanto y toca entrar otra vez. Las dos se arreglan recargando.
 */
export async function comprobarPlan(): Promise<'seguir' | 'en-pausa' | 'sin-respuesta'> {
  try {
    await obtenerMe();
    return 'seguir';
  } catch (err) {
    const estado = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (estado === 402) return 'en-pausa';
    return estado === undefined || estado >= 500 ? 'sin-respuesta' : 'seguir';
  }
}

/**
 * Canjea el código del QR de acceso rápido por una sesión.
 *
 * Lo genera el maestro en la ficha del alumno y dura diez minutos. Termina en
 * el mismo sitio que el login normal: cookie de sesión puesta por la API y
 * perfil cacheado para pintar rápido.
 */
export async function entrarConCodigo(token: string): Promise<RespuestaLogin> {
  const { data } = await api.post<RespuestaLogin>('/auth/acceso-qr', { token });
  guardarToken(data.token);
  guardarUsuario(data.user);
  return data;
}

/**
 * Canjea el token que devuelve el portal DINAMYT por una sesión DE AQUÍ.
 *
 * **Es lo que faltaba para que «entrar con DINAMYT» aguantara una recarga.**
 * Antes, ese token se guardaba en memoria y ya: la sesión existía mientras no
 * se recargara la página, y al primer refresco desaparecía y la app devolvía a
 * la persona al login —desde donde volvía al portal, que entregaba el mismo
 * token, sin fin—. Canjeándolo, termina en el MISMO sitio que el login normal
 * y que el QR: cookie httpOnly puesta por la API y perfil cacheado.
 */
export async function entrarConSso(token: string): Promise<RespuestaLogin> {
  const { data } = await api.post<RespuestaLogin>('/auth/sso', { token });
  guardarToken(data.token);
  guardarUsuario(data.user);
  return data;
}

/** Qué ofrece esta instalación. Se consulta ANTES del login (ruta pública). */
export async function obtenerConfig(): Promise<{ sso: boolean }> {
  const { data } = await api.get<{ sso: boolean }>('/auth/config');
  return data;
}

// ── Modo mantenimiento ───────────────────────────────────────────────────────
export interface EstadoMantenimiento {
  activo: boolean;
  /** Aviso que escribió el superadmin, o `null` para el texto por defecto. */
  mensaje: string | null;
  /** ISO-8601 de cuándo se encendió, o `null` si está apagado. */
  desde: string | null;
  /** Si QUIEN PREGUNTA puede seguir usando la app (solo el superadmin). */
  exento: boolean;
}

/** Estado del mantenimiento. Ruta pública: responde con o sin sesión. */
export async function obtenerMantenimiento(): Promise<EstadoMantenimiento> {
  const { data } = await api.get<EstadoMantenimiento>('/maintenance');
  return data;
}

/** Enciende o apaga el mantenimiento (solo superadmin). */
export async function fijarMantenimiento(
  activo: boolean,
  mensaje?: string,
): Promise<EstadoMantenimiento> {
  const { data } = await api.put<EstadoMantenimiento>('/maintenance', {
    activo,
    mensaje: mensaje ?? '',
  });
  return data;
}

export interface Pais {
  /** Código ISO-3166 alfa-2. Con él se traduce el nombre al idioma activo. */
  iso2: string;
  nombre: string;
}

/**
 * Catálogo geográfico de los formularios. La lista completa vive en la API
 * porque el dataset pesa megabytes y no tiene por qué viajar al navegador de
 * todo el mundo por un formulario que solo abre el superadmin.
 */
export async function listarPaises(): Promise<Pais[]> {
  const { data } = await api.get<Pais[]>('/geo/paises');
  return data;
}

/** Ciudades de un país, por su iso2. */
export async function listarCiudades(iso2: string): Promise<string[]> {
  const { data } = await api.get<string[]>('/geo/ciudades', { params: { pais: iso2 } });
  return data;
}

/**
 * Guarda en la CUENTA el tema o el idioma que se acaba de elegir aquí.
 *
 * ── Por qué no basta con `localStorage` ──
 *
 * Porque es por origen, y las cuatro webs del ecosistema viven en subdominios
 * distintos. Sin esto, cambiar a modo claro en Membresías lo cambiaba solo en
 * Membresías, mientras que hacerlo en el portal sí llegaba a las cuatro — el
 * mismo botón comportándose de dos maneras según dónde lo pulses, que es peor
 * que no tenerlo.
 *
 * Se dispara sin esperarlo y se traga el fallo, como todo el espejo: la
 * pantalla de aquí ya cambió antes de llamar a esto, y lo único que se pierde
 * si el portal no contesta es que la elección viaje a las otras apps.
 */
export function guardarAparienciaEnLaCuenta(datos: {
  theme?: string;
  locale?: string;
}): void {
  void api.patch('/me/apariencia', datos).catch(() => {
    /* sin portal, la elección se queda en este navegador */
  });
}

/**
 * La VUELTA: que tema y que idioma tiene esta persona en su cuenta de DINAMYT.
 *
 * `guardarAparienciaEnLaCuenta` cierra la IDA —lo que se elige aqui llega a las
 * otras apps—. Esto cierra la vuelta: lo que se eligio en el portal (o en
 * Campeonatos) llega AQUI, aunque la sesion de aqui lleve abierta desde ayer y
 * el pase que la abrio dijera otra cosa.
 *
 * Devuelve `null` si no se pudo preguntar. La pantalla se queda entonces con lo
 * que ya pinto, que es exactamente el comportamiento de antes: Membresias sola
 * —sin ecosistema, el dia del campeonato— tiene que seguir igual.
 */
export async function leerAparienciaDeLaCuenta(): Promise<{
  theme: string | null;
  locale: string | null;
} | null> {
  try {
    const { data } = await api.get<{
      theme: string | null;
      locale: string | null;
    }>('/me/apariencia');
    return data;
  } catch {
    return null;
  }
}
