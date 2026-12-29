# Varias artes marciales · el plan

> **Archivo de trabajo, no documentación** (como `auditoria/ESTADO.md`). Dice
> qué falta para que DINAMYT deje de ser solo de hapkido, en qué orden, qué
> decidió el dueño y qué falta preguntarle. Es la tarea 1 de
> `HOJA-DE-RUTA.md`. Al cerrar una fase se borra su parte; al terminar todo,
> se borra el archivo y lo que deje como regla pasa a `OPERAR.md`.
>
> **Regla de este plan: no se inventa nada del deporte.** Ni una lista de
> cinturones ni un punto de reglamento sale de memoria: sale de lo que diga
> el dueño o de una fuente oficial identificada. El 15 nov autorizó buscar
> esas fuentes en internet y escoger referencias, empezando por WT/WTF.
> Lo que no se sabe se documenta como pendiente; no se completa de memoria.

## Siguiente paso

**La fase 3, Campeonatos: elegir el reglamento y las artes al crear el
campeonato.** El reglamento de hapkido ya es un archivo aparte (`OPERAR.md`
§4.13-bis). El catálogo (fase 1) y Membresías (fase 2) ya están en producción:
cómo funcionan, en `OPERAR.md` §4.26 y §4.27; lo que la revisión del catálogo
dejó para después, en la hoja de ruta (0.7).

Las referencias de competición y las plantillas de grados están en
[docs/multiarte/referencias.md](docs/multiarte/referencias.md), con autor,
edición, enlaces y límites. Tener la plantilla de un arte no activa su
reglamento: eso es la fase 3.

## Lo que decidió el dueño (31 oct 2026)

- **El orden:** portada, Membresías, Campeonatos; Academy, al encenderse.
- **La primera tanda de artes**, además de hapkido: taekwondo, kickboxing,
  karate y judo (P1). En Campeonatos, taekwondo va primero.
- **Las listas de cinturones, en tres capas, y gana la más cercana al club**
  (P4): plantilla de DINAMYT, lista de su federación o liga, copia propia del
  club. Cada arte cambia los colores, el orden y la cantidad, y a veces también
  cada asociación; pero un maestro no escribe la lista a mano si es la misma de
  la suya.
- **Un alumno puede entrenar varias artes en el mismo club**, con un cinturón
  en cada una (P5).
- **Todos los clubes de hoy son de hapkido GHA** (P6): la migración los deja
  en hapkido con su lista actual y nadie nota el cambio. La investigación del
  15 nov aclara que esa lista local no es un estándar de colores de toda GHA.
- **La portada no se reescribe por arte** (P11): la frase de entrada dice
  «artes marciales» y no nombra ninguna. Las artes, y cuáles tienen
  reglamento de competencia, salen del catálogo (la fila «Para tu arte» y la
  nota de la pestaña de Campeonatos).

### Decisiones del 15 nov 2026

- **Fuentes (P2/P3/P10):** el dueño no tiene una federación o reglamento
  específico; encarga buscar fuentes oficiales de las cinco artes y tomar
  esas referencias. Se empieza por WT/WTF y se continúa con las demás.
  No se limita la búsqueda a un reglamento colombiano.
- **Pagos (P5b): un plan cubre todas las artes del club.** Los grados y las
  artes que entrena cada alumno se registran individualmente.

**Selección de referencias realizada con ese encargo:** WT para taekwondo,
WAKO para kickboxing, WKF para karate, IJF para judo y conservación de GHA
para hapkido. Las plantillas iniciales de grados se atribuyen por separado:
DTU, programa WAKO abril 2025, IOGKF España, guía IJF 2026 y lista local
DINAMYT de los clubes GHA. El documento de referencias explica cada una;
no se presentan como listas universales ni como afiliación del club.

El 16 nov se amplió la investigación de hapkido con **FEDECOLHAP** como
candidata nacional e **IHF** como alternativa internacional. Sus fuentes y
lo que falta verificar están en `docs/multiarte/referencias.md`; todavía no
se han incorporado sus plantillas ni reglamentos a la aplicación.

### Decisión del 29 dic 2026

- **Un campeonato, un solo reglamento (P7).** Puede aceptar una arte, varias o
  ser **open** (cualquier arte), pero todos compiten con el mismo reglamento.

## Las fases

| Fase | Qué | Estado |
|---|---|---|
| 1 | El catálogo: artes y listas de cinturones, en el ecosistema | En producción desde el 26 dic 2026 |
| 2 | Membresías: el club elige sus artes y sus cinturones | En producción desde el 27 dic 2026; queda su limpieza |
| 3 | Campeonatos: el campeonato elige arte, reglamento y modalidades | En curso; es la más grande |
| 4 | Academy lee el mismo catálogo | Antes de encenderla (tarea 7 de la hoja) |

## Dónde estamos (29 dic 2026)

Lo que hoy es solo de hapkido, pieza por pieza:

| Pieza | Hoy | Dónde |
|---|---|---|
| Campeonatos | Hay un solo reglamento, `hapkido-gha`, y ningún campeonato lo elige: `Campeonato.reglamento` es fijo, y las pantallas que no son del tatami (inscripciones, llaves, reportes, el panel del maestro, la ficha del competidor) piden el de siempre, `reglamento()` sin id | `dinamyt-combat`: `backend/app/models/campeonato.py`, `backend/app/reglamentos/`, `frontend/src/reglamentos/` |
| Textos generales de Campeonatos que dicen hapkido | La descripción, el manifiesto, el pie y la pantalla del juez. Hoy son verdad: cambian al estrenar otro reglamento | `frontend/src/app/layout.tsx:58`, `public/manifest.webmanifest`, `components/PieDePagina.tsx:65`, `app/juez/page.tsx:166` |
| Academy | **Ya es multiarte en su base**: `martial_arts` (con federación), `grades` (orden y `group_name`, el mismo grupo de Campeonatos) y `teacher_martial_arts` | `packages/academy-db/src/schema/artes.ts` |

## Fase 2 · Lo que queda: la limpieza

Cómo funciona, en `OPERAR.md` §4.27. Cuando nadie vaya a volver a la versión de
antes del 27 de diciembre, borrar en Membresías `users.belt`, que ya no lee nadie,
y lo que entiende el aviso viejo (`cinturonDeAntes` y el `belt` de
`/sync/persona`).

## Fase 3 · Campeonatos

**Al crear el campeonato se eligen el reglamento, las artes que acepta y las
modalidades**, y el reglamento no cambia después: los combates ya puntuados
dejarían de cuadrar.

Qué es un reglamento y qué hace falta para añadir otro, en `OPERAR.md` §4.13-bis.

### Un reglamento, varias artes

- En el campeonato, dos datos: `reglamento` (uno, al crear) y `artes` (la del
  reglamento, una lista, u *open*).
- **A quien viene de otra arte se le apunta su arte y su cinturón, y el grupo de
  competencia lo elige quien inscribe**, entre los del reglamento. No sale solo:
  ninguna fuente da esa equivalencia. A quien es del arte del reglamento le sale
  del cinturón, como hoy.
- El tatami, el marcador y los impresos solo miran el reglamento.

### El orden, sin saltos

1. **Elegir al crear el campeonato** el reglamento y las artes que acepta, y la
   inscripción de quien viene de otra arte. Los dos datos viajan también en el
   traspaso entre internet y el PC del evento (`api/sincronizacion.py`), y las
   pantallas que hoy piden `reglamento()` sin id pasan a pedir el de su
   campeonato.
2. Taekwondo, con las referencias WT documentadas; concretar modalidades y
   sistema de puntuación del primer evento (P8). Con dos reglamentos hay que
   resolver también:
   - **Sin servidor nadie dice cuál toca.** El panel de contingencia (`/local`) y
     un tatami que se abre ya sin conexión usan el de siempre: habrá que
     preguntarlo o recordarlo.
   - **La casilla de notas de figuras** supone una sola cifra entera (de 0 a 9,99).
3. Kickboxing, con las referencias WAKO y las modalidades de P9. Aquí los
   nombres de los lados y las voces (Hong, Chung, SUNG, KuMan) pasan también al
   reglamento: hasta taekwondo son los mismos.
4. Karate y judo, con las referencias WKF e IJF; el orden entre los dos, por
   decidir. Tres avisos del tatami dicen «punto de oro» (`tat.oroEsperaJuez`,
   `tat.flash.oroBloqueado`, `tat.jc.oroPorAprobar`): salen del reglamento cuando
   llegue uno que decida el empate de otra forma.

Ojo: Hong, Chung, KyongGo y GamJeum son vocabulario común de hapkido y
taekwondo, pero eso no hace iguales los reglamentos. Nada de taekwondo se da
por igual al hapkido sin leer su reglamento.

**Los grupos de competencia no salen del color del cinturón.** Hapkido conserva
los cinco de hoy. Las fuentes de las demás artes no definen esa equivalencia:
la da el reglamento de cada una, y hasta entonces el grado queda sin grupo.

**Al estrenar un reglamento**, su arte pasa a `competition_enabled = true` en el
catálogo y la nota de la portada cambia sola; y los textos generales de la web
que dicen «Hapkido» (la descripción, el pie, la pantalla del juez) dejan de
nombrar una sola arte, igual que el ejemplo «Intermedios 15-17 años» de la
descripción de figuras (`tat.fig.descPlaceholder`). El encabezado de un
reglamento ajeno dice qué reglamento es, no que el campeonato sea de esa
federación.

**Hecho cuando:** un campeonato de taekwondo se crea, se puntúa en vivo y se
imprime con su reglamento, y los campeonatos de hapkido dan lo mismo que antes.

## Fase 4 · Academy

Ya guarda artes y grados por su cuenta. Antes de encenderla (tarea 7 de la
hoja de ruta), que lea el catálogo del ecosistema en vez del suyo, para que el
cinturón de un alumno sea el mismo en las cuatro webs.

## Preguntas abiertas

Al responderse, la respuesta pasa a «Lo que decidió el dueño» y la pregunta
se borra de aquí.

**Para la fase 3 (Campeonatos):**

- **P8.** Taekwondo: ¿combate (kyorugi) y formas (poomsae)? ¿Se puntúa con
  jueces desde el celular, como hoy, o con petos electrónicos?
- **P9.** Kickboxing: ¿qué modalidades (tatami: point fighting, light contact,
  kick light; ring: full contact, low kick, K1; formas musicales)?

Los pendientes de lectura técnica y las discrepancias de las fuentes están
en `docs/multiarte/referencias.md`; se resuelven durante el desarrollo, sin
volver a pedir al dueño los documentos cuya búsqueda ya delegó.
