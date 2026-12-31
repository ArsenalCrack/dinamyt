# DINAMYT — Hoja de ruta

> **Lo que queda por hacer, en orden, y nada más.** Los planes ya cumplidos se
> borraron el 26 de septiembre de 2026; las decisiones que siguen mandando están
> en `OPERAR.md` §1.6.
>
> **Cómo se lleva:** cuando algo se termina, **se borra de aquí**. Si deja una
> regla, una trampa o un comando que se vuelve a usar, eso pasa a `OPERAR.md`
> en su parte. Este archivo tiene que encoger, no crecer.
>
> Desplegar cualquier cosa: `OPERAR.md` Parte 2 (y el orden de §1.2). Montar
> algo nuevo en el servidor: `MONTAR-VPS.md`. Nunca se despliega durante un
> campeonato ni la víspera (§1.5).

---

## Dónde estamos

*(27 de diciembre de 2026: las tres versiones, los seis servicios activos y el
respaldo de esa madrugada, comprobados por SSH. Las demás configuraciones de
esta tabla conservan su comprobación del 15 de octubre.)*

| Pieza | Estado |
|---|---|
| Portal + identidad | En la VPS con `dee4712` (27 dic): el catálogo de artes y cinturones, un cinturón por arte (migración 0026) y los avisos del plan vencido (`OPERAR.md` §4.5). La política, el borrado de cuentas y el cifrado conservan la comprobación del 15 oct |
| Campeonatos | En la VPS con `ed14e83` (30 dic): el plan entero, el candado de sede, **la publicación en vivo**, la línea de IA en el pie y la elección del reglamento y las artes al crear un campeonato (`OPERAR.md` §4.13-bis) |
| Membresías | En la VPS con `84c696d` (29 dic): las artes del club, un cinturón por arte (migración 0023), el reloj de avisos, que se salta los clubes en pausa, y la pantalla del plan vencido |
| Academy | **No está montada**: ni servicios, ni `.env`, ni Caddy, ni DNS *(29 dic)*. En código, entera y separada por clubes: las artes, los cinturones y la gente salen del portal (`OPERAR.md` §4.14) |
| Fotos en disco | **Encendidas**: `MEDIA_PUBLIC_URL` y `MEDIA_DIR` puestos, 30 imágenes en `/srv/dinamyt-media`. Las sirve Node, no Caddy |
| Respaldos diarios | **Funcionan desde el 13 oct**: `dinamyt-respaldo.timer` a las 03:00. El primero pesa 718 KB (53 tablas con datos, `pg_restore` lo lee) y lleva 30 archivos de 30. La copia fuera del servidor es **automática desde el 15 oct**: una tarea de Windows en tu PC, los domingos, que guarda 8 (`OPERAR.md` §2.5) |
| Secretos de sync por app | **Puestos el 15 oct**: las dos parejas con la misma huella. Falta quitar el compartido (tarea 5) |
| DMARC | Sigue en `p=none` (tocaba subirlo desde el 12 sep) |
| Google | Propiedad verificada (etiqueta y TXT) |
| Cabeceras de seguridad | En el portal, Campeonatos y Membresías desde el 26 sep, con la CSP **en modo informe** (tarea 6) |
| Estilos compartidos | **Desfasados a propósito desde el 31 oct**: `main` trae la hoja nueva del diseño del portal, y `repartir-estilos.ps1 -Comprobar` marca Membresías y Campeonatos como DESFASADO. **No se reparten sueltos**: cada una la recibe en su pasada de diseño, con capturas y thermos (`auditoria/ESTADO.md`) |
| Política de privacidad | Al día con el código desde el 15 oct: el servidor en Estados Unidos (Carlstadt), el Auto Backup de Contabo y el responsable con nombre, domicilio (Cúcuta) y correo. **Sin dirección ni teléfono a propósito** hasta que lo diga el abogado (0.1, pregunta 7) |
| El repositorio `dinamyt` | **Sigue público** en GitHub, y el historial guarda la dirección y el teléfono que se quitaron (commit `1b4e70e`). Pasarlo a privado es tuyo: Settings → Danger Zone → Change visibility |

---

## El orden

| # | Qué | De qué es | Tamaño |
|---|---|---|---|
| 0 | [**Cumplir lo que la política promete**](#0--cumplir-lo-que-la-política-promete), y revisar el código con thermos y anti-slop, [**organizaciones y suscripciones del panel**](#08--organizaciones-y-suscripciones-del-panel) incluidas | Decisiones tuyas + código | Días, por fases |
| 1 | [**Varias artes marciales**](#1--varias-artes-marciales): portada, Membresías, Campeonatos y Academy | Decisiones tuyas + código | Semanas, por fases |
| 2 | [Probar lo desplegado](#2--probar-lo-desplegado), candado y publicación en vivo incluidos | A mano | 2–3 h |
| 3 | [DMARC a `quarantine`](#3--dmarc-a-quarantine) | DNS | 15 min, y mirar informes antes |
| 4 | [Lo que queda de las fotos](#4--lo-que-queda-de-las-fotos) | Servidor | 20 min |
| 5 | [Un secreto de sincronización por app](#5--un-secreto-de-sincronización-por-app--falta-quitar-el-compartido) | **Tú**: quitar el compartido | 5 min, desde el 16 oct |
| 6 | [La CSP, de informe a estricta](#6--la-csp-de-informe-a-estricta) | **Tú**: mirar informes; yo, corregir | Desde el 3 oct |
| 7 | [**Encender Academy**](#7--encender-academy) | Decisiones tuyas + código + servidor | Días, y una semana de uso |
| 8 | [**Traducir lo que falta**](#8--traducir-lo-que-falta) | Código | Por pantallas |
| 9 | [Fase 2: precios y plan gratuito](#9--fase-2) | Negocio + código | Semanas |
| 10 | [Deuda pequeña](#10--deuda-pequeña) | Varios | Cuando toque |
| — | [En espera: WhatsApp y F9](#en-espera) | — | — |

**Por qué este orden.** El 0 va delante porque es lo único de la lista que
puede acabar en un reclamo ante la SIC: lo que la política promete tiene que
sostenerlo el código, y lo que falta ahí es tuyo (0.1). El 1 es la prioridad
que pusiste el 31 de octubre: el catálogo y Membresías ya están en producción, y
sigue Campeonatos. Del 2 al 4 cuestan minutos y cierran riesgos que ya existen hoy. El
5 y el 6 son seguridad de lo que está en producción todos los días. La
arquitectura del evento ya está entera en código —el candado de sede y la
publicación en vivo, `OPERAR.md` §4.25—; lo que le falta es la prueba a mano de
la tarea 2. **Si aparece una fecha de campeonato, esa prueba, el ensayo
(`OPERAR.md` §2.9) y el simulacro (`INICIAR-LOCAL.md` §0) pasan delante de
todo.**

---

## 0 · Cumplir lo que la política promete

Sale de la auditoría del 13 de octubre de 2026 contra la Ley 1581 de 2012. La
política (`/privacidad`, la única de las cuatro apps: las demás la enlazan) ya
describe lo que el código hace. Lo que sigue es lo que el código todavía **no**
hace, o lo que solo tú puedes decidir.

### 0.1 · Lo que solo tú puedes poner

- **Una consulta con abogado**, con estas preguntas y con el **borrador de los
  Términos y condiciones y del acuerdo con cada club** (15 oct) para que lo
  corrija antes de publicarlo. Sin Términos, `/planes` vende algo sin
  condiciones escritas (antislop, auditoría 001, nº 6):
  1. El reparto responsable/encargado entre DINAMYT y cada club: el maestro da
     de alta alumnos que nunca aceptaron nada, y el alumno con carnet QR o PIN
     no tiene cuenta. ¿Hace falta un contrato de transmisión con cada club?
  2. Los datos salen a Estados Unidos. Está en la lista de la SIC (Circular
     Externa 005 de 2017), pero hay que poder demostrar las medidas: ¿bastan
     los contratos de encargo (DPA) de Contabo, Resend, Cloudflare y Google?
  3. Datos de salud y de menores: las notas médicas y el tipo de sangre son
     sensibles (autorización expresa y opcional), y muchos alumnos son menores
     (autorización del acudiente, que hoy el registro no exige, ver 0.2).
  4. Si aplica el Registro Nacional de Bases de Datos (a una persona natural,
     en principio no).
  5. Cuánto tiempo se conservan pagos y resultados.
  6. Si faltan términos y condiciones de uso, y qué exige cobrar planes (RUT,
     factura electrónica).
  7. Qué dirección y qué teléfono publicar como responsable sin exponer la casa
     ni el celular personal (el repositorio es público): dirección de
     notificaciones, apartado postal, su oficina o una línea aparte. Hasta
     entonces la política dice nombre, Cúcuta y el correo.

### 0.2 · Lo que la política dice y nada obliga

- **El contacto de emergencia y el tipo de sangre no van cifrados.** La
  política ya lo dice así. Cifrarlos es posible en el ecosistema; la copia de
  Membresías se imprime en el carnet.
- **Lo que no caduca nunca**: `otp_codes`, `org_notifications` y las
  invitaciones y solicitudes ya respondidas. (Las sesiones sí se borran, un mes
  después de caducar; en `audit_auth` no escribe nadie.) Fijar un plazo y purgar.
- **«Los menores se registran con autorización de su acudiente»** es una
  costumbre (§1.5), no una regla: el registro valida la fecha (entre 3 y 100
  años) pero no distingue a quien tiene menos de 18.
- **Quien ya aceptó la política vieja no sabe que cambió.** Un cambio de fondo
  se comunica, y `data_consent_at` no guarda qué versión se aceptó.
- **Ningún asistente de IA recibe filas reales.** La política dice que la
  aplicación no envía datos a proveedores de IA; para que también sea verdad de
  la operación, al depurar se pegan conteos, nunca datos de personas.
- **El alumno sin cuenta** (carnet QR o PIN) nunca aceptó la política. Va en la
  consulta de 0.1.
- **Membresías sola, sin portal, no enlaza ninguna política.**
- **La casilla del registro** está escrita a mano en castellano (tarea 8).

### 0.3 · Antes de encender Academy (tarea 7)

- No tiene pie: ni privacidad, ni soporte, ni la línea de IA.
- **La política no la nombra.** «Qué pasa cuando pides borrar tu cuenta» dice
  DINAMYT, Membresías y Campeonatos: añadir Academy, y que lo que un maestro
  publicó (contenidos, evaluaciones, figuras, anuncios) se queda sin su
  nombre. El borrado ya está en código (`POST /sync/supresion`, OPERAR §4.15).
- **Las evidencias subidas y nunca entregadas** no tienen dueño en la base
  (`evidencias/<uuid>`), así que no se borran con la cuenta. Un barrido que
  borre las que ninguna respuesta nombra.
- Los videos se incrustan desde `www.youtube.com` y `drive.google.com`, que
  ponen sus cookies. Pasar a `youtube-nocookie.com` y nombrar a los dos en la
  política.
- **El microservicio de figuras analiza la postura con un modelo** (MediaPipe).
  Corre en nuestro servidor, pero es IA que mira imágenes de alumnos, muchos
  menores: hoy la política dice que la aplicación no usa IA, y deja de ser
  verdad el día que esto se encienda.

### 0.4 · Revisar el código que ya existe

- **thermos** (dos revisores: fallos y seguridad, y calidad) sobre cada rama
  antes de fusionarla. Se lanza con `/thermos`. El 15 oct revisó
  `feat/borrar-cuenta`, el 31 oct el portal y el 26 dic el catálogo: lo que
  quedó para después está en 0.5, 0.6 y 0.7.
- **La campaña de diseño de las cuatro webs** (15 oct): antislop, las guías
  web de Vercel, la skill de rediseño, un `DESIGN.md` y capturas de antes y
  después, app por app. **Dónde va y qué falta: `auditoria/ESTADO.md`.** El
  portal ya pasó antislop (`auditoria/001-portal-antislop.md`). En Campeonatos
  ya se sabe algo: sus campos llevan `className="input"`, que pone su propio
  borde a 1.22:1, y su desplegable usa `--border-light`; el 3:1 de
  `--border-campo` no les llega.
- **`/claude-api prompt-audit`** al cambiar de modelo. El 13 oct salió limpio.
  La skill `frontend-design` del repo va por detrás de la de `anthropics/skills`.

### 0.5 · Lo que thermos dejó para después (15 oct)

La revisión de `feat/borrar-cuenta` (dos revisores: fallos y calidad). Lo de
antes de fusionar se hizo; esto quedó:

- **El PC del evento vuelve a publicar.** Un competidor borrado arriba
  reaparece si el PC del evento lo sube otra vez (`sincronizacion.py` lo
  empareja por `uid` o por documento). Que el importador salte los `uid` de
  fichas borradas.
- **Un organizador de Campeonatos que borra su cuenta** deja su workspace (sus
  campeonatos, llaves y fichas) sin quien lo gestione, salvo el super admin: el
  workspace es su propio id, y la regla de «la única persona que administra»
  solo mira los roles del ecosistema. Decidir: impedirlo hasta que traspase, o
  dejarlo al super admin.
- **Un borrado atascado no avisa a nadie.** La persona ve «se está borrando»;
  el motivo solo sale en el registro y en la respuesta del cron. Avisar a
  soporte si se aplaza más de una vez: la ley da 15 días hábiles.
- **Borrar a un acudiente borra `user_guardians` con su `consent_at`**, que es
  la única constancia del consentimiento por el menor. Decidir si se conserva.
- **Las llaves ya generadas de un campeonato en preparación** siguen con el
  nombre y el club de quien se borró.
- **Campeonatos no recuerda las cuentas borradas.** Un pase emitido antes del
  barrido (dura 30 min) haría nacer otra vez el usuario al entrar.
- **`Confirmar.tsx` está copiado a mano en Membresías.** Generalizar
  `repartir-estilos.ps1` a una lista (origen, destinos) con `-Comprobar`.
- **Las pruebas del servicio usan una base simulada** que contesta en orden.
  Pasar el ensayo de `supresion:ensayo` a jest sobre PGlite y quitar la cola.
- Menores: las constantes `BORRAR`, `7` y `PERSONA ELIMINADA` están copiadas
  en el portal, la API y Academy (pueden ir a `@dinamyt/shared`); el aviso
  pregunta al cambiar de pantalla; `dondeEsElUnicoGestor` hace una consulta
  por club.

### 0.6 · Lo que thermos dejó para después (31 oct, el portal)

La revisión de `feat/diseno-portal` y `feat/portada-multiarte`, juntas (dos
revisores: fallos y calidad). Lo de antes de fusionar se hizo; esto quedó:

- **Un solo modelo de aviso.** Conviven `Mensaje` de `Aviso.tsx`
  (`{ tipo, texto }`), `MensajeVivo` (`tono` + `texto`) y otro
  `{ tipo, texto }` en el panel: 28 llamadas en 17 archivos. Que `MensajeVivo`
  reciba un `Mensaje` y pinte él sus dos regiones; así el rol tampoco cambia
  en el mismo render que el texto (Configuración, panel). `<Campo>` inserta su
  `aria-live` ya con el texto, que es lo que `MensajeVivo` explica que no
  todos los lectores anuncian.
- **La cabecera de pantalla está copiada en cinco páginas** (admin,
  mi-organización, configuración, perfil, mi-club) y ya no es igual en todas.
  Un `<CabeceraPantalla>` y el contenedor de «Layout» de DESIGN.md como clase.
- **`i18n.tsx` pasa de 1.250 líneas**: los diccionarios e `idiomaActual` a un
  módulo sin React. `global-error.tsx` lee la cookie con su propia expresión y
  tiene sus textos fuera del diccionario; `fechas.ts` y `roles.ts` importan un
  módulo `'use client'`.
- **`admin/page.tsx` tiene 2.500 líneas**, con siete secciones que ya son
  funciones: moverlas a archivos. Y que `FilaMiembro` pinte su ✕
  (`btn-danger`) cuando la fila no es tuya: hoy lo copian admin y
  mi-organización con un estilo en línea.
- **Una segunda pasada «por significado»**: tarjetas, botones y filas armados
  con clases sueltas en vez de `.card`, `.btn` y una `.fila`; al `@theme` del
  portal le faltan `gold-fill`, `gold-soft`, `bg-input`, `hong` y `chung`; y
  `--text-dim` no existe en el portal (`DispositivosConectados.tsx`).
- **El oro sobre oro suave en claro (4,04:1)** sigue en `.badge-gold`, en las
  pestañas de la portada y en `.navbar-idioma`; ya estaba antes de esta rama.
- **Tres botones de enviar siguen apagándose antes de escribir**, contra
  DESIGN.md: fundar club (`mi-club`), buscar club (`mi-organizacion`) y
  `EntrarAClub`.
- **Accesibilidad, sin probar**: «Saltar al contenido» no salta la barra
  pública; en Safari el foco puede volver a `#contenido` al cerrar un diálogo;
  `global-error.tsx` no lleva `<meta name="viewport">`.
- Menores: `CAMPEONATOS_URL` definida cinco veces; `'en' ? 'en-US' : 'es-CO'`
  cinco veces; `layout.tsx` repite el título y la descripción; `iniciales.ts`
  sin prueba.

### 0.7 · Lo que thermos dejó para después (26 dic, el catálogo)

La revisión de `codex/catalogo-multiarte` (dos revisores: fallos y calidad). Lo
de antes de fusionar se hizo; esto quedó:

- **Una lista a medio editar se pierde** al cambiar de organización, al irse a
  otra pantalla del portal o a los 20 minutos sin tocar nada. Solo avisa al
  cerrar la pestaña. Guardarla en `sessionStorage`.
- **Una lista creada por error no se puede borrar**, y mientras exista no deja
  eliminar su organización. Un «Eliminar» para las que nunca se publicaron.
- **Quien se va de una federación sigue apuntando a su lista.** Ya no la usa,
  pero la federación no puede volverla a borrador, y el aviso le nombra un club
  que ya no es suyo. Soltar la elección al cambiar de federación.
- **Repetir un «crear» o un «copiar» que se cortó deja la lista dos veces.**
- **Reglas repetidas que nadie vigila**: `family` y `competition_group` no
  tienen CHECK en la base (`pattern` sí); `slug === 'hapkido'` decide los
  grupos de competencia en la API y en el portal, y debería ser un dato del
  arte; ninguna prueba compara el esquema de Drizzle con lo que dejan las
  migraciones.
- **Archivos grandes**: las cuatro tablas, a `schema/catalogo.ts`; los textos
  `catalog.*`, con la partición de `i18n.tsx` de 0.6.

### 0.8 · Organizaciones y suscripciones del panel

Lo pediste el 26 de diciembre de 2026: ese apartado de `/admin` te parece lleno
de errores, y hay que revisarlo y ordenar su lógica. Es una revisión entera y no
parches sueltos: crear y afiliar organizaciones, su gente y sus roles, los
planes y sus tarifas, crear, abonar, renovar, suspender y borrar una
suscripción, los vencimientos y el recaudo. Las reglas que tiene que cumplir
están en `OPERAR.md` §4.5, §4.16, §4.18 y §4.19.

**Ya visto al apuntarlo**, leyendo el código y sin probarlo en pantalla:

- **El día que vence, el acceso se corta a las 7 de la mañana** (hora de
  Colombia) y la fila dice «venció», mientras la tarjeta de Vencimientos la da
  todavía por vencer: `ends_at` es un día guardado al mediodía UTC, y se compara
  con el reloj.
- **La fecha de inicio no cuenta**: activa, una suscripción que empieza el mes
  que viene ya abre las aplicaciones.
- **Crear no comprueba** que el fin vaya después del inicio (editar sí) ni que
  el club tenga ya viva otra del mismo plan.
- **Dar un plan son dos pasos**, y el aviso lo dice en clave («queda
  PENDING_REVIEW: actívala»). Hasta entonces el club no abre nada.
- **Dos cobros a la vez pierden uno**: abonar y renovar leen el total, suman y
  escriben sin transacción, y el historial va en un paso aparte.
- **Corregir el monto no recalcula el estado del pago**: puede seguir «pagada»
  debiendo.
- **El panel dice «el cambio es inmediato»** y §4.5 dice que no: el pase dura 30
  minutos. Y §4.5 manda usar `CANCELLED`, un estado que no existe.
- **Un club puede pagar lo que su federación ya le da** y nada lo avisa (§4.5).
- **«Activa y sin vencer» está escrita cuatro veces en la API** y otras dos en el
  portal, y las personales repiten casi las mismas rutas.
- **El maestro no tiene dónde ver su plan.** Los avisos del plan llevan a
  `/mi-organizacion#plan` y ese sitio no existe: por eso dicen a qué correo
  escribir.

**Dónde:** `admin/page.tsx` (2.500 líneas; partirlo ya está en 0.6),
`FilaSuscripcion.tsx` y `PanelRecaudo.tsx` en el portal; `modules/subscriptions`
y `modules/organizations` en la API. De las suscripciones tienen prueba abonar,
corregir, borrar y renovar, con una base simulada, y los avisos, con una de
verdad; crear, cotizar y el recaudo, ninguna.

**Cómo:** recorrerlo en pantalla con una base ficticia que tenga de todo
(vencidas, sin pagar, con abonos, heredadas de una federación, un club sin
nadie), apuntar cada fallo aquí y decidir contigo las reglas que falten antes de
tocar código. **Hecho cuando** cada regla de §4.5 tiene su prueba y el recorrido
sale limpio.

---

## 1 · Varias artes marciales

La prioridad desde el 31 de octubre de 2026: que DINAMYT deje de ser solo de
hapkido. El plan entero (las fases, lo que hoy es solo de hapkido pieza por
pieza, la recomendación para los cinturones y las preguntas que faltan) vive en
**`PLAN-MULTIARTE.md`**, un archivo de trabajo como `auditoria/ESTADO.md`.

Las fuentes oficiales, plantillas iniciales y versiones de los reglamentos
están en [docs/multiarte/referencias.md](docs/multiarte/referencias.md),
investigadas por encargo del dueño el 15 nov. Se empieza por taekwondo WT;
un plan de pago cubre todas las artes del club.

El catálogo de artes y listas de cinturones (fase 1) y Membresías, con un
cinturón por arte (fase 2), ya están en producción: `OPERAR.md` §4.26 y §4.27.
Faltan:

- **Fase 3, Campeonatos**: cada campeonato ya elige su reglamento, uno solo, y las
  artes que acepta (`OPERAR.md` §4.13-bis). Faltan los reglamentos de las demás
  artes, empezando por taekwondo.
- **La limpieza de la fase 2**, una versión después: en Membresías, quitar lo que
  quedó por si había que volver atrás. Qué, en el plan.
- **Fase 4, Academy** ya lee el mismo catálogo en el código; llega a producción al
  encenderla (tarea 7).

**Hecho cuando:** un club de taekwondo usa Membresías y Campeonatos con sus
cinturones y su reglamento, y uno de hapkido no nota la diferencia. Entonces se
borran esto y el plan, y sus reglas pasan a `OPERAR.md`.

---

## 2 · Probar lo desplegado

Todo el plan de Campeonatos está en la VPS desde el 26 de septiembre —el
candado de sede incluido— y **nadie lo ha recorrido todavía con una persona
delante**. La publicación en vivo (1 oct) entra en cuanto se despliegue.

1. `PRUEBAS-PLAN-CAMPEONATOS.md` (en `dinamyt-combat`, espejado en
   `productos/campeonatos/`), de arriba abajo, **§12 (el candado) y §13 (la
   publicación en vivo) incluidas**: son las únicas piezas de la arquitectura
   del evento que solo se prueban con el PC del evento delante. Las dos
   comprobaciones del despliegue ya están marcadas; falta la del registro de
   arranque, que pide `sudo`:

   ```bash
   sudo journalctl -u campeonatos-api --since "today" | grep ecosistema
   ```

   Tiene que decir «pase RS256 y espejo: los dos ENCENDIDOS».
2. El ensayo de punta a punta, `OPERAR.md` §2.9, **y anotar la fila** en su
   tabla. Con la bajada «para el evento» (`-ParaElEvento`) y con
   `CAMPEONATOS_ONLINE_URL` en el `.env` del PC: el marcador de
   `campeonatos.dinamyt.org/resultados` tiene que moverse con el evento y
   enseñar su hora.

**Hecho cuando:** todas las casillas marcadas, cada fallo apuntado aquí como
tarea, y una fila nueva en la tabla de §2.9.

---

## 3 · DMARC a `quarantine`

`p=none` se publicó el 29 de agosto; con dos semanas de informes ya se puede
subir. Es un TXT y la vuelta atrás es inmediata.

1. En Cloudflare, **Email → DMARC Management**, lo que se busca no es «que no
   haya fallos», es **que todo lo que falla sea de fuera**:
   - los envíos propios pasan (Resend, firmando con `d=dinamyt.org`). Si aquí
     hay fallos, **no se sube nada**: `quarantine` mandaría a spam los códigos
     de verificación y los enlaces de contraseña;
   - el «Enviar como» de Gmail para `soporte@` pasa (MONTAR-VPS Anexo E.5);
   - lo que falla es remitente desconocido: eso es lo que la política bloquea.
2. Que `resend._domainkey` siga publicado: es la única pieza que alinea el
   correo saliente (`OPERAR.md` §3.5).
3. Cambiar el TXT `_dmarc` a:

   ```
   v=DMARC1; p=quarantine; rua=mailto:cdd94eda59444bbf83153adc4282b0c5@dmarc-reports.cloudflare.net
   ```

4. Comprobarlo en el DNS, no en el panel:

   ```powershell
   (Resolve-DnsName -Name _dmarc.dinamyt.org -Type TXT).Strings
   ```

5. **Una semana después**, lo mismo con `p=reject`. Nunca durante un campeonato
   ni la víspera: un `reject` mal calibrado cuando salen las invitaciones es el
   peor momento para averiguarlo, y la caché del DNS tarda.

**Hecho cuando:** `p=reject` publicado y una semana sin correo perdido. Entonces
se actualiza `OPERAR.md` §3.1 y §3.5 y esto se borra.

---

## 4 · Lo que queda de las fotos

Cuando haya un rato:

- Que no quede nada incrustado. En seco, que solo cuenta:
  `cd /srv/dinamyt && pnpm --filter @dinamyt/ecosystem-api fotos:al-disco`. Si
  lista filas: respaldo (`OPERAR.md` §2.5) y el mismo comando con `--aplicar`.
- El atajo de Caddy, para que una foto no despierte a Node (hoy la respuesta
  lleva `x-powered-by: Express`). En el bloque de `id.dinamyt.org` del
  Caddyfile, delante del `reverse_proxy`:

  ```caddyfile
  	handle /media/* {
  		root * /srv/dinamyt-media
  		file_server
  		header Cache-Control "public, max-age=31536000, immutable"
  		header X-Content-Type-Options "nosniff"
  		header Content-Security-Policy "default-src 'none'; sandbox"
  	}
  ```

  y `sudo systemctl reload caddy`. Comprobación:
  `curl -sI https://id.dinamyt.org/media/<un-archivo>.jpg` ya no dice
  `x-powered-by`.

---

## 5 · Un secreto de sincronización por app — falta quitar el compartido

Los secretos propios están puestos desde el 15 oct de 2026: las dos parejas con
la misma huella y los tres servicios reiniciados justo después. Mientras el
`ECOSYSTEM_SYNC_SECRET` compartido siga en el `.env` del ecosistema, se acepta
con un `WARN [SecretoSync]`. Queda un paso:

1. Un día después, si
   `sudo journalctl -u dinamyt-id --since "1 day ago" | grep SecretoSync` no
   saca nada, **borra** `ECOSYSTEM_SYNC_SECRET` del `.env` del ecosistema
   —solo de ese: en Membresías y Campeonatos es ya su secreto propio— y
   `sudo systemctl restart dinamyt-id`.

Las parejas, sin `sudo` y sin enseñar ningún valor (cada una tiene que dar la
misma huella):

```bash
h(){ sed -n "s/^$2=//p" "$1" | tr -d '\r"' | tail -1 | sha256sum | cut -c1-8; }; E=/srv/dinamyt/apps/ecosystem-api/.env
echo "$(h $E SYNC_SECRET_MEMBRESIAS) $(h /srv/membresias/apps/membresias-api/.env ECOSYSTEM_SYNC_SECRET)  ·  $(h $E SYNC_SECRET_CAMPEONATOS) $(h /srv/campeonatos/backend/.env ECOSYSTEM_SYNC_SECRET)"
```

(`ensayo.sh estado` dice «SIN PONER» si se corre sin `sudo`: no puede leer los
`.env`.) El PC del evento sigue sin llevar ninguno (D8).

---

## 6 · La CSP, de informe a estricta

**Desplegado el 26 sep 2026, 13:03** (`OPERAR.md` §4.24): el portal,
Campeonatos y Membresías mandan las cabeceras de seguridad y la CSP en **modo
informe**, que no bloquea nada y escribe en el registro lo que bloquearía.

Lo que queda, **desde el 3 de octubre** (una semana después):

1. Mirar los informes de cada web:

   ```bash
   for s in dinamyt-portal membresias-web campeonatos-web; do echo "== $s"; sudo journalctl -u $s --since "7 days ago" | grep '\[CSP\]' | sort | uniq -c | sort -rn | head; done
   ```

   Mirado el 29 dic, con 14 días de registro. En las tres sale lo mismo: el
   medidor de visitas que añade Cloudflare (`static.cloudflareinsights.com`). Y
   en el portal, además, la imagen de portada al entrar por `www`
   (`https://dinamyt.org/og.png`). **Falta que decidas** si ese medidor se queda
   (se añade su origen en las tres) o se apaga en Cloudflare.

2. Lo que salga es un origen que falta en su `next.config.ts` (se añade) o algo
   que no debería estar ahí (se investiga).
3. Con la semana limpia: `CSP_ESTRICTA=1` en el `.env.production` de esa web y
   recompilarla.

**Después, aparte:** sacar el pase del portal del alcance de JavaScript
(cookie `httpOnly`, como ya hacen Membresías y Campeonatos con la suya), y los
nonces si compensan.

---

## 7 · Encender Academy

**Lo que hay hoy:** código completo contra los RF-ACA-01…28 del documento de
requisitos (`DINAMYT_Academy_DocumentoPrincipal_v2.docx`), recorrido en local como
dueño, maestro, coach y alumno, con clubes de hapkido y de taekwondo. Cómo
funciona, en `OPERAR.md` §4.14.

**Lo que no hay:** ni un solo byte en la VPS, el botón del portal apagado
(`ACADEMY_EN_EL_PORTAL = false`), y el microservicio de figuras sin receta de
despliegue.

### A · Lo que falta en el código, en este orden

1. **Los archivos, solo con sesión** (mediano). `/files/*` se los da a quien tenga
   la dirección: la tarea de una alumna, su certificado, un video del programa. Los
   de una unidad o una figura siguen ahí aunque el maestro la elimine. Y que
   `public/sw.js` deje de guardar en el navegador cualquier `.png` del dominio, porque
   esas tareas lo son.
2. **La privacidad** (pequeño): todo el 0.3.
3. **Fallos pequeños:**
   - en el celular, las tablas del maestro se deslizan de lado y «Ascender» queda
     fuera de la vista;
   - el aviso de una evaluación dice «Cuestionario nueva» (`routes/evaluations.ts`);
   - «Mis notas» deja un «·» suelto cuando no hubo evidencias (`notas/page.tsx`);
   - «Figuras» habla de «Katas» y de «MediaPipe + DTW» (`figuras/page.tsx`);
   - editar una evaluación no comprueba los intentos ni el peso
     (`PATCH /evaluations/:id`).
4. **Los videos y los respaldos** (pequeño). La app promete 300 MB por video y
   Cloudflare corta cada envío a los 100 (planes Free y Pro). Y el respaldo empaqueta
   `/srv/uploads` entero y guarda 14 días: por cada GB de videos, 14 más en copias.

### B · Montarla en la VPS

El orden, y los detalles, en MONTAR-VPS **Anexo B**: la identidad al día
(`OPERAR.md` §2.3) → `.env` de `academy-db`, `academy-api` y `academy-web` →
compilar y migrar (`OPERAR.md` §2.3-bis) → unidades `systemd` `academy-api`
(`:3007`) y `academy-web` (`:3008`) → bloque de Caddy → **y solo entonces** el
registro `A academy` en Cloudflare, en naranja. Y:

- que exista el rol `dinamyt_acad` con su esquema (se crearon en la Fase 4 del
  montaje): `sudo -u postgres psql -d dinamyt -c '\du dinamyt_acad'`;
- `free -h` antes y después: son dos servicios Node más sobre los seis que ya
  hay en 8 GB;
- `ACADEMY_SYNC_URL` y `SYNC_SECRET_ACADEMY` en el ecosistema, y ese valor
  como `ECOSYSTEM_SYNC_SECRET` en academy-api (Anexo B): sin eso, borrar una
  cuenta no llega a Academy. Comprobación:
  `curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:3007/sync/supresion`
  da 401, no 404;
- `curl -s https://academy.dinamyt.org/api/health` al final;
- que `/srv/uploads/academy` salga en el `archivos-….tar.gz` de la mañana
  siguiente (el respaldo ya empaqueta `/srv/uploads` entero);
- `bash scripts/limpiar-roles-de-app.sh`, que sin `--aplicar` no escribe nada: si
  alguien quedó con un `role_academy` escrito a mano, manda sobre su papel en el
  club.

Sin probar todavía: grabar con la cámara y un iPhone. Los dos piden la dirección de
verdad, con `https`.

### C · Configurarla

- Qué organizaciones abren Academy: el «Plan Academy» de la base es de relleno
  (tarea 9).
- **Con figuras o sin ellas.** Recomendado: abrir sin ellas (la tabla de abajo, y lo
  que la política dice de la IA, 0.3).
- El certificado nombra al club y no a ninguna federación: decidir si así se queda.
- Que cada club tenga en el portal sus artes («Mi organización» → Artes y
  cinturones) y a sus alumnos con cinturón: Academy no lo pregunta, lo lee.
- Los videos del programa oficial por cinturón (`D:\hapkido\Programa Cambio de
  Cinturones - Alfa y Omega`): si van en YouTube o en el servidor.

### D · Encender el botón

`ACADEMY_EN_EL_PORTAL = true` en `apps/ecosystem-portal/src/lib/apps.ts` y
recompilar el portal (§2.3). **Solo cuando A, B y C estén hechos.**

### Los huecos conocidos, para cerrar antes o después de abrir

| Hueco | Qué hacer |
|---|---|
| **Casi nada está traducido**: el menú, los cinturones y las pantallas de «no se abre», y poco más | Tarea 8. Conviene hacerlo **antes** de abrir, o esconder el inglés mientras tanto |
| No pregunta la preferencia de tema e idioma al ecosistema (las otras tres sí) | Copiar el `GET /users/me/apariencia` del portal en `AplicarApariencia` (`OPERAR.md` §4.21) |
| El portal no enseña `GET /users/:id/academy-summary` (RF-ACA-04: cinturón, evaluaciones, último avance) | Decidir dónde (el perfil del alumno) y **con qué credencial**: el requisito pide un token de servicio y hoy la ruta acepta el pase del usuario |
| Las figuras no están listas para gente | El video corregido sale en `mp4v` y Chrome no lo abre; con dos personas en la imagen sigue a ratos a la que no es (`num_poses=1`); cada intento deja unos 95 MB en disco. Medido en un PC: 33 s de video, 41 s de espera y 303 MB de memoria; en la VPS tardará más, y Cloudflare corta la espera a los 125 s |
| El microservicio de figuras no tiene receta de despliegue | Unidad `systemd` con el `venv` de Python, el modelo `pose_landmarker_lite.task` y `uvicorn` en `:3009`. Sin él, Academy funciona entera salvo las figuras |
| Los archivos van a disco (`ACADEMY_UPLOADS_DIR`), no a Supabase Storage como decía RF-ACA-11 | Está bien así en la VPS: el respaldo diario ya empaqueta `/srv/uploads` |
| El trabajo sin conexión de la PWA (service worker) | Después de abrir |
| `maestro/page.tsx` tiene 1.380 líneas, con cinco pestañas dentro | Cada una a su archivo, como ya está `TabEstudiantes.tsx` |

**Hecho cuando:** `academy.dinamyt.org` sirve, un maestro y sus alumnos de verdad
la usan una semana, el botón está encendido y `OPERAR.md` §4.14 se reescribe.

---

## 8 · Traducir lo que falta

**Lo que ya existe:** las cuatro webs tienen diccionario español/inglés
(`lib/i18n.tsx`), la cookie compartida `.dinamyt.org` que cruza la elección
entre ellas, y la preferencia en la cuenta (`users.locale` con
`locale_manual`), elegida en el perfil del portal.

**Lo que falta, medido el 26 sep 2026** (aproximado: líneas con texto en español
fuera del diccionario; incluye algún comentario y la lista de ciudades de
`geo.ts`, así que es un techo):

| Web | Diccionario | Dónde sigue el texto escrito a mano |
|---|---|---|
| **Academy** | 591 líneas | **Casi todo**: `maestro` (~70), `admin`, `tablero`, `progreso`, `figuras`, `evaluaciones`, `notas`, `calendario`, `login`. Hechos: el menú, los cinturones y las pantallas de «no se abre» |
| **Portal** | 1.076 | `/admin` (~230), `mi-organizacion` (~110), `dashboard` (~80), `FilaSuscripcion`, `CodigoYSolicitudes`, `PanelRecaudo`, la portada |
| **Membresías** | 1.601 | `alumnos/[id]` (~70), `mi` (~60), `admin`, la portada, `calendario`, **`lib/carnet.ts`** (el carnet impreso) |
| **Campeonatos** | 3.153 | Casi terminada: `tatami/[id]` (~45), `login` (~35), `admin`, `maestro`, `mi-panel` |

**Y lo que no ha empezado nadie, porque no son pantallas:**

- **Los mensajes de error de las tres APIs** salen en español y la web los
  enseña tal cual. Recomendación: que la API devuelva `{ codigo, mensaje }` y la
  web traduzca el código (con el mensaje como respaldo). El navegador ya manda
  `X-Idioma` en cada petición al ecosistema, por si se prefiere traducir en el
  servidor.
- **Los correos** (`mailer.service.ts`): solo español. `users.locale` ya existe:
  plantilla por idioma.
- **Los avisos push** (Membresías y portal): solo español.
- **Los impresos**: los PDF y Excel de Campeonatos y el carnet de Membresías.
- **Fechas y números**: quedan `'es-CO'` escritos a mano por las pantallas.

**El orden:**

1. Fechas y números según `locale` — lo más barato, y lo que más se nota.
2. **Academy**, antes de abrirla (tarea 7): ahora cuesta menos que con gente
   usándola.
3. Lo que falta del portal; `/admin` al final, que solo lo ve el super-admin.
4. Membresías y Campeonatos (en SUS repositorios, `OPERAR.md` §1.1), carnet
   incluido.
5. Los errores de las APIs por código.
6. Correos y push por `users.locale`.

**Para no retroceder:** convertir la medición en un guion (`scripts/`) que cuente
texto suelto por web y falle si sube, y correrlo con `pnpm turbo build test`.

**Hecho cuando:** con «English» elegido no queda texto en español en ninguna
pantalla, correo, aviso ni impreso de las cuatro webs.

---

## 9 · Fase 2

### 9.1 Los precios de verdad en `/planes`, y la portada

El **mecanismo** ya existe (`OPERAR.md` §4.18): cobro por persona,
`price_per_user` y `min_users` en «Tarifa de cada plan» de `/admin`. Lo que
falta es **la decisión de negocio** —cuánto por persona en cada plan, y el
mínimo facturable— y ponerla. Hasta entonces `/planes` enseña los de relleno y
**no se publica**.

Después, en el mismo orden: la portada con qué es cada producto, para quién y
con capturas reales; y en Google Search Console, enviar el sitemap y pedir la
indexación (`OPERAR.md` §3.6). Lo que Google guarde el primer día es lo que
enseñará semanas.

### 9.2 El plan gratuito

Que quien entre vea las pantallas y entienda a qué escala llega el producto, sin
operar un club entero gratis.

- **Decidir: límite permanente o un mes de prueba.** Recomendación: **límite
  permanente**. Un club de 20 que funciona gratis se convierte en cliente al
  llegar a 25; un mes que caduca deja a un club a medias con sus datos dentro.
- Límites propuestos: Membresías **20 alumnos activos**; Campeonatos **50
  competidores** por campeonato y 1 activo; Academy por definir.
- Dónde: una columna `subscription_plans.limites` (jsonb, p. ej.
  `{"membresias":{"alumnos":20}}`) y una función `assertLimite(recurso)` en cada
  API, en los sitios de alta. **Ninguna de las dos existe todavía.** El
  frontend avisa; la API impide.
- Al llegar al tope: qué falta, cuánto cuesta el siguiente plan, y un botón. No
  un error.

---

## 10 · Deuda pequeña

| Qué | Por qué | Dónde |
|---|---|---|
| **El PIN deja marcar asistencia a quien tiene el acceso cortado** | `POST /checkin` con PIN busca la membresía y no mira `users.is_active`; el carnet QR sí (`ensureMembership`). Visto el 14 oct | `membresias-api/src/routes/checkin.ts`, la rama `type === 'pin'` |
| **Ensayar la restauración de los archivos** del respaldo (`archivos-AAAA-MM-DD.tar.gz`: las fotos) | La base se restauró entera el 26 dic (MONTAR-VPS fase 5); de los archivos solo se sabe que el paquete se abre | MONTAR-VPS §5 y §10.1 |
| **Lo que el maestro escribe al inscribir en Membresías no llega entero al portal** | El alta lleva nombre, correo, teléfono y cinturones; el nacimiento, el tipo de sangre y el contacto de emergencia se quedan en Membresías, y la ficha del portal nace sin ellos. Visto el 26 dic | `membresias-api/src/routes/users.ts` y `POST /sync/alta` |
| **El primer clic en un desplegable a veces lo cierra** | Si el campo de antes tiene un texto más largo que su casilla (un correo), al perder el foco se desplaza, y el desplegable lo toma por un desplazamiento de la página. Hay que pulsar dos veces. Visto el 26 dic en Membresías; el portal usa el mismo componente, sin comprobar | `SelectMenu.tsx`, en las dos webs |
| **El reloj del combate corre al doble si se pausa y se reanuda en menos de un segundo** | El hilo de antes despierta, ve el reloj otra vez en marcha y sigue: quedan dos descontando (y tres, con otra pausa). Comprobado el 27 dic: en 4 segundos bajan 8. Se arregla dándole a cada reloj su número de turno | `dinamyt-combat`: `sockets/combate_ns.py`, `_iniciar_crono` y `_detener_crono` |
| **El servidor le acepta a un juez de esquina cosas de la mesa** | Los segundos del reloj, los nombres de los competidores y los de los jueces (`crono_seg`, `nombres`, `set_nombre_juez`) no están entre las acciones que piden Juez Central. Visto el 27 dic | `dinamyt-combat`: `ACCIONES_SOLO_ARBITRO` |
| **El acta y la pantalla redondean distinto** | Con cuatro jueces, un 2,25 se ve 2,3 en la pantalla y se guarda 2,2. No cambia quién gana. Visto el 27 dic | `dinamyt-combat`: `calcular_marcador` y `marcadorDisplay` (`useCombate.ts`) |
| **Sin conexión, el Juez Central no puede apuntar notas de figuras** | Al elegir «Figuras» en la barra roja le sale «ARBITRO no participa en esta categoría» en vez de la libreta, que es lo que promete el código. En combate sí le sale. Comprobado el 29 dic | `dinamyt-combat`: `FigurasJuez`, en `tatami/[id]/page.tsx` |
| **En modo claro, los avisos breves del tatami no se leen** | La tarjeta es siempre oscura y la letra sigue al tema: negro sobre negro en «TIEMPO AGOTADO», «NOMBRES REQUERIDOS» o el punto que espera aprobación. Visto el 29 dic | `dinamyt-combat`: `FlashNotif`, en `components/AlertSystem.tsx` |
| **«Nueva grupo de figuras»** | El título del formulario junta «Nueva» con lo que se crea, y solo concuerda con «llave». Visto el 29 dic | `dinamyt-combat`: `LlavesSection.tsx`, `llv.nuevaForm` |
| Las seis columnas de **día** a tipo `date` | `birth_date` (×2) y los `starts_at`/`ends_at` de las suscripciones siguen como `timestamp` a medianoche. No corre prisa; va con su cambio en `common/ciclo.ts` | `OPERAR.md` §5.1-bis |
| El **selector de apps** dentro de cada app | Hoy se salta de una app a otra pasando por el portal. Necesita saber qué abre cada quien (§4.2) | Las cuatro webs |
| Las **cuentas viejas de Campeonatos con contraseña propia** | Siguen entrando por el login local aunque su club deje de pagar (D10). Y los dos extras de entonces: avisar al arrancar cuántas cuentas conservan contraseña usable, y en internet dejar el formulario de contraseña debajo de un enlace discreto («entrar sin DINAMYT») | `dinamyt-combat` |
| El **QR del juez dura 72 h** | Una foto del QR vale ese papel en ese tatami todo el fin de semana. Se puede acotar a la duración real del campeonato | `dinamyt-combat` |
| Los **jueces tienen «acceso total» en RLS** (`rls.contexto_de_usuario`) | La API ya filtra por workspace; falta la red de debajo | `dinamyt-combat` |
| **La franja «Sucediendo ahora» de la portada no ha salido nunca en producción** | Cuatro causas a la vez (vistas el 1 oct): pide a `NEXT_PUBLIC_CAMPEONATOS_API_URL`, que no está en el `.env.production` del portal, así que llama a `http://localhost:3002` desde el navegador de cada visitante; filtra `estado === 'EN_CURSO'` y la API dice `en_curso`; enlaza a `/pantalla/:id`, que no existe; y `campeonatos-api` no le da CORS a `https://dinamyt.org`. Y aunque se arreglaran las cuatro, durante un evento el campeonato de internet está cedido y no pasa a `en_curso` allí. **Mejor rehacerla sobre la publicación en vivo** (`en_vivo` de `/api/resultados/campeonatos`) y que enlace a `/resultados`; si no, quitarla | `apps/ecosystem-portal/src/app/page.tsx` |
| **El nombre en la red del pabellón** | Entrada DNS estática en el router (`campeonato.dinamyt` → la IP del PC, con punto para que no se lea como búsqueda) y servir en el puerto 80. La IP en un papel sigue siendo la garantía | `INICIAR-LOCAL.md` §1 |

---

## En espera

### WhatsApp para los avisos del alumno

**No se hace ahora, pero se queda escrito para decidirlo con números.** Es el
canal que la gente de verdad lee, y el que el maestro ya usa a mano; hoy el push
es el único canal automático del alumno (al alumno no le llega correo, y es a
propósito: `OPERAR.md` §4.6).

- **El dinero es lo de menos.** Meta cobra por mensaje entregado; en Colombia
  una plantilla de *utilidad* cuesta entre **0,0008 y 0,003 USD**. Un aviso al
  mes a quinientos alumnos, **menos de dos dólares**. Si la persona escribió
  primero, hay 24 h para responderle gratis.
- **Lo caro es entrar**: cuenta de Meta Business, **verificación de la empresa**
  (documentos, días de espera), un número dedicado que no esté ya en WhatsApp, y
  **cada plantilla aprobada una por una** por Meta.
- **Lo que habría que escribir**: un `WhatsappService` gemelo del
  `MailerService` (sin token configurado, la función no existe), guardar el
  `phone` en formato E.164, y un registro de envíos para no repetir.
- ⛔ **Las librerías que automatizan WhatsApp Web** (`whatsapp-web.js`, Baileys)
  **no**: violan los términos y el número acaba bloqueado — el del club, que es
  el que usan para todo.

### F9 de Campeonatos: retirar los andamios

**Su condición no es una fecha: es un campeonato real encima de F1–F8.** Entonces:

- quitar `role_campeonatos` (singular) del pase;
- quitar la columna `puede_juzgar` y la doble regla de `es_dueno_campeonato`;
- dejar `campeonatos.org_id` en `NOT NULL`, si el relleno está completo (el modo
  local deja campeonatos sin organización a propósito: mirarlo antes).

---

## Anexo · Los planes cerrados, por si hace falta leerlos

Se borraron el 26 sep 2026 para hacer sitio. El código los cita («F3 de
PLAN-CAMPEONATOS», «D9»); lo que sigue mandando está resumido en `OPERAR.md`
§1.6. Para leer el original:

| Documento | Repositorio | Comando |
|---|---|---|
| `PLAN-CAMPEONATOS.md` (F0–F9, D1–D10, el diario) | `dinamyt-combat` | `git show 9e1d4e1:PLAN-CAMPEONATOS.md` |
| `PLAN-ECOSYSTEM-VPS.md` (el plan maestro B0–B4, decisiones 1–12) | `dinamyt-combat` | `git show 9e1d4e1:PLAN-ECOSYSTEM-VPS.md` |
| `B3-RIESGOS.md` (los riesgos de la identidad única) | `dinamyt-combat` | `git show 9e1d4e1:B3-RIESGOS.md` |
| `CONTINGENCIA-CAMPEONATO.md` (el diseño del candado y de la publicación en vivo, Anexo 2) | `dinamyt` | `git show 1277b99:CONTINGENCIA-CAMPEONATO.md` |
| `OPERAR.md` antes de la poda (Parte 6 con todo el historial) | `dinamyt` | `git show 1277b99:OPERAR.md` |
