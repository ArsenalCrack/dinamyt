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

**Cerrar la fase 1.** Está entera en la rama `codex/catalogo-multiarte`,
revisada con `/thermos` y corregida (26 dic 2026); falta fusionarla y
desplegarla. Lleva migración: respaldo y `db:migrar` **antes** de reiniciar
(`OPERAR.md` §1.2, §2.3 y §2.5). Cómo funciona, en `OPERAR.md` §4.26; lo que la
revisión dejó para después, en la hoja de ruta (0.7).

Después, la fase 2: que el club elija sus artes y sus cinturones.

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

## Las fases

| Fase | Qué | Estado |
|---|---|---|
| 1 | El catálogo: artes y listas de cinturones, en el ecosistema | Escrita, revisada y probada en local; falta fusionar y desplegar |
| 2 | Membresías: el club elige sus artes y sus cinturones | Después de la 1 |
| 3 | Campeonatos: el campeonato elige arte, reglamento y modalidades | Después de la 2; es la más grande |
| 4 | Academy lee el mismo catálogo | Antes de encenderla (tarea 7 de la hoja) |

## Dónde estamos (26 dic 2026)

Lo que hoy es solo de hapkido, pieza por pieza:

| Pieza | Hoy | Dónde |
|---|---|---|
| Perfil y ficha del miembro, en el portal | El cinturón se elige de los 11 de hapkido y la disciplina se guarda como `hapkido` | `lib/validacion.ts` (`CINTURONES_GRADO`), `perfil/page.tsx:284`, `mi-organizacion/miembro/[id]/page.tsx:214` |
| Membresías | Los 11 cinturones de hapkido, en dos constantes (API y web); `users.belt` es una sola columna; el club no tiene arte. El pie dice «DINAMYT Membresías · Hapkido» | `lib/cinturones.ts` (las dos), `packages/membresias-db/src/schema/identidad.ts:105`, `components/PieLegal.tsx:63` |
| Campeonatos | El reglamento de hapkido, mitad en datos (`seed_categorias.py`: puntos, faltas, rondas, jueces) y mitad en código (`combate_engine.py` repite los topes de faltas; `sockets/combate_ns.py`). Los cinturones de hapkido se convierten en 5 grupos de competencia (BLANCO, PRINCIPIANTE, INTERMEDIO, AVANZADO, NEGRO) | `dinamyt-combat`: `backend/app/models/competidor.py:20-43`, `backend/app/engine/`, `frontend/src/lib/api.ts:1030` |
| Textos de Campeonatos que dicen hapkido | Descripción, manifiesto, pie, pantalla del juez y encabezado de reportes («Global Hapkido Association»). Hoy son verdad: cambian en la fase 3 | `frontend/src/app/layout.tsx:58`, `public/manifest.webmanifest`, `components/PieDePagina.tsx:65`, `app/juez/page.tsx:166`, `backend/app/api/reportes.py:906` |
| Academy | **Ya es multiarte en su base**: `martial_arts` (con federación), `grades` (orden y `group_name`, el mismo grupo de Campeonatos) y `teacher_martial_arts` | `packages/academy-db/src/schema/artes.ts` |

## Fase 1 · El catálogo de artes y cinturones

Escrita. Las tablas, los permisos, lo que hace la migración y las rutas están
en `OPERAR.md` §4.26; esta parte se borra al desplegarla.

**Hecho cuando:** en producción existen las tablas y las plantillas
verificadas, el super admin las edita desde `/admin`, una federación publica
la suya, y los clubes de hoy no notan ninguna diferencia. La ficha del alumno
no se toca: es la fase 2.

## Fase 2 · Membresías

- **Cómo le llega el catálogo:** la lista del club por `/sync/club`, el aviso
  que ya lleva sus datos, y el cinturón de la persona por `/sync/persona`.
  **Sola, sin ecosistema**, trae las plantillas dentro y el maestro elige allí.
  Hoy el catálogo solo lo lee un gestor con sesión: falta una consulta por
  organización que no pida una persona.
- **Saber qué artes enseña un club** es mirar si tiene fila en
  `organization_arts`, no qué lista le toca: sin fila también le toca una, la
  plantilla en uso.
- **Un club usa una sola lista por arte.** Copia y ajusta la suya (orden,
  colores, grados de más o de menos) solo cuando es distinta de la de su
  federación. La API ya lo admite; falta la pantalla.
- **Al entrar el maestro dueño de un club sin artes:** «¿Qué artes enseña tu
  club?» (una o varias), y por cada una, su lista de cinturones (la de su
  federación, una plantilla o una copia propia). Igual al fundar el club en el
  portal (`/mi-organizacion`), que es donde nace el club cuando hay
  ecosistema. En Membresías sola, el club lo crea el super admin
  (`POST /orgs`) y el paso sale al primer ingreso del maestro.
- **Los clubes que ya existen** (P6: todos de hapkido GHA) quedaron en hapkido
  heredando, con la migración de la fase 1: siguen con su lista de siempre. Si
  para entonces su federación ya publicó la suya, sus fichas cambian de
  cinturones el día que esto se encienda: avisarle antes.
- **Un plan de pago cubre todas las artes del club** (P5b). Añadir otra arte
  al alumno no exige contratar otro plan por ese motivo.
- **La ficha del alumno:** en qué arte o artes entrena y su cinturón en cada
  una (P5). `users.belt` pasa a una tabla por arte; `lib/cinturones.ts` (API y
  web) deja de ser una constante y pasa a ser la lista del club.
- **El cinturón del alumno apunta al grado del catálogo**, y guarda además el
  nombre y el puesto que tenía al otorgarlo: editar una lista nunca reescribe
  la historia. Al migrar se enlazan solo las coincidencias exactas; lo demás
  conserva su texto para revisarlo. Hasta entonces **no se renombran los once
  grados de hapkido**, que son lo que empareja. Antes de escribirla, ver
  cuántas personas tienen más de una fila:

  ```sql
  SELECT user_id, count(*), array_agg(discipline || ':' || coalesce(current_grade, '-'))
  FROM ecosystem.user_disciplines GROUP BY user_id HAVING count(*) > 1;
  ```
- **Un club puede no usar cinturones** (lo traía la hoja de ruta): sin lista,
  el campo desaparece de la ficha y del carnet.
- **El carnet, los filtros y las estadísticas** con el cinturón de cada arte.
- **En el portal**, el perfil y la ficha del miembro eligen el cinturón de la
  lista del club, no de `CINTURONES_GRADO`. Se quita entonces la frase «Por
  ahora, las fichas de los alumnos siguen con los cinturones de siempre»
  (`catalog.descripcionOrg`).
- El pie («DINAMYT Membresías · Hapkido») y los textos, en el mismo cambio.

**Hecho cuando:** un club de taekwondo nace, elige su lista, da de alta un
alumno con un cinturón de taekwondo y el carnet lo imprime bien; y un club de
hapkido que ya existía no nota ninguna diferencia.

## Fase 3 · Campeonatos

**Al crear el campeonato se elige el arte, el reglamento y las modalidades**
(el «modo»), y no cambian después: los combates ya puntuados dejarían de
cuadrar. Hoy ya existen en datos las modalidades (la columna
`config_categorias` del campeonato: `{"modalidades": […]}`) y la puntuación de
cada categoría (`config_puntuacion`, en `categorias`); lo que falta es que el
reglamento entero sea un paquete elegible.

**Un paquete de reglamento declara**, en datos siempre que se pueda: sus
modalidades; por cada una, el área (tatami o ring), cuántos jueces y con qué
papel, rondas y duración, qué acciones dan puntos y cuántos, las faltas y qué
provocan (restar, dar puntos al rival, descalificar), cuándo se acaba antes
(diferencia, KO), cómo se desempata, cómo se suman los jueces, las categorías
(edad, peso, grupo de cinturón, género), el tipo de llave y los textos de los
impresos.

**El orden, sin saltos:**

1. Cubrir con pruebas el motor de hoy (`combate_engine.py`, 782 líneas;
   `sockets/combate_ns.py`, 1.830; `secciones_engine.py`, 236;
   `figuras_engine.py`, 573).
2. **Sacar «hapkido» como el primer paquete sin cambiar ni un comportamiento.**
   La prueba de que salió bien: un campeonato viejo, recalculado con el
   paquete, da exactamente los mismos resultados.
3. Taekwondo, con las referencias WT documentadas; concretar modalidades y
   sistema de puntuación del primer evento (P8).
4. Kickboxing, con las referencias WAKO y las modalidades de P9.
5. Karate y judo, con las referencias WKF e IJF; el orden entre los dos, por
   decidir.

Ojo: Hong, Chung, KyongGo y GamJeum son vocabulario común de hapkido y
taekwondo, pero eso no hace iguales los reglamentos. Nada de taekwondo se da
por igual al hapkido sin leer su reglamento.

**Los grupos de competencia no salen del color del cinturón.** Hapkido conserva
los cinco de hoy. Las fuentes de las demás artes no definen esa equivalencia:
la da el reglamento de cada una, y hasta entonces el grado queda sin grupo.

Los textos que hoy dicen «Hapkido» o «Global Hapkido Association» pasan a
salir del arte y del organizador de cada campeonato. **Al estrenar un
reglamento**, su arte pasa a `competition_enabled = true` en el catálogo y la
nota de la portada cambia sola.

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

- **P7.** ¿Un campeonato es de una sola arte, o hay eventos con varias?
- **P8.** Taekwondo: ¿combate (kyorugi) y formas (poomsae)? ¿Se puntúa con
  jueces desde el celular, como hoy, o con petos electrónicos?
- **P9.** Kickboxing: ¿qué modalidades (tatami: point fighting, light contact,
  kick light; ring: full contact, low kick, K1; formas musicales)?

Los pendientes de lectura técnica y las discrepancias de las fuentes están
en `docs/multiarte/referencias.md`; se resuelven durante el desarrollo, sin
volver a pedir al dueño los documentos cuya búsqueda ya delegó.
