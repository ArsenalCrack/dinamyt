# Multiarte · referencias para el catálogo y la competición

Consulta: **15 de noviembre de 2026**. El dueño autorizó buscar y escoger
fuentes oficiales, empezando por taekwondo WT (antes WTF), sin esperar a que
él aporte reglamentos. Se mantienen las cinco artes de `PLAN-MULTIARTE.md`.

Este documento fija las referencias para desarrollar las siguientes fases.
**Encontrar un reglamento no significa que su motor ya esté implementado.**
En producción, Campeonatos sigue teniendo únicamente el reglamento de hapkido.

## Referencias elegidas

| Arte | Competición | Plantilla de grados inicial | Alcance |
|---|---|---|---|
| Hapkido | GHA; conservar el comportamiento actual de DINAMYT | Lista local existente de los clubes GHA | Compatibilidad con los datos actuales; sus colores no son universales |
| Taekwondo | World Taekwondo: kyorugi y poomsae | DTU, edición 12-09-2026 | Referencia nacional alemana identificada; Kukkiwon se documenta aparte para Poom/Dan |
| Kickboxing | WAKO, por modalidad | Programa WAKO, actualización abril de 2025 | Programa internacional opcional |
| Karate | WKF: kumite y kata | IOGKF España, adaptación española de seis kyu | Referencia de esa asociación; no una lista universal de WKF |
| Judo | IJF: combate; kata con documento separado | Guía IJF 2026 y referencia IJF para colores Dan | Guía de referencia, adaptable por la federación o el club |

La entidad que publica un reglamento de competición y la que define una
graduación son datos distintos. Tampoco se presume que una referencia
extranjera sea obligatoria en Colombia. Cada plantilla debe mostrar su autor
y permitir que el club use la de su asociación o una copia propia.

## 1. Taekwondo · primera incorporación

### Reglamentos

- **Kyorugi:** [WT Competition Rules & Interpretation, en vigor desde el
  1-11-2026](https://www.taekwondobond.nl/wp-content/uploads/WT-Competition-Rules-and-Interpretation-November-1-2026.pdf).
  Documento WT alojado por Taekwondo Bond Nederland; la
  [publicación de la federación](https://www.taekwondobond.nl/gewijzigde-wt-wedstrijdreglementen/)
  confirma su entrada en vigor. Se verificaron portada, índice y artículos
  de puntuación. El artículo 13 distingue puntuación con PSS y con jueces
  manuales: no se debe asumir una integración con petos electrónicos.
- **Poomsae:** [WT Poomsae Competition Rules & Interpretation,
  30-09-2024](https://www.worldtaekwondo.org/att_file/documents/Poomsae%20Competition%20Rules%20and%20Interpretation%20%28In%20force%20as%20of%20September%2030%202024%29.pdf).
  Es la edición que sigue listando el
  [índice de Taekwondo Bond Nederland](https://www.taekwondobond.nl/documenten/)
  en la fecha de consulta. Requiere extracción completa antes de programar
  su motor; no se sustituye por las reglas de figuras de hapkido.

### Grados

Plantilla: **«Taekwondo · DTU · 12-09-2026»**. La correspondencia procede de
la página 4 de la [normativa oficial DTU](https://www.dtu.de/fileadmin/Downloads/Ordnungen/2026/10.1_PO_Stand_12.09.2026.pdf):

| Grado | Cinturón |
|---|---|
| 10.º kup | Blanco |
| 9.º kup | Blanco con franja amarilla |
| 8.º kup | Amarillo |
| 7.º kup | Amarillo con franja verde |
| 6.º kup | Verde |
| 5.º kup | Verde con franja azul |
| 4.º kup | Azul |
| 3.º kup | Azul con franja roja |
| 2.º kup | Rojo |
| 1.º kup | Rojo con franja negra |
| 1.º–3.º poom | Rojo/negro |
| 1.º–9.º dan | Negro |

Los programas posteriores de esa normativa también mencionan variantes con
marrón en lugar de rojo. La plantilla inicial usa la tabla general citada;
una variante se identifica como tal, sin cambiar grados ya concedidos.

[Kukkiwon](https://www.kukkiwon.or.kr/eng/contents/view?contentsNo=83&menuLevel=2&menuNo=84)
publica su sistema de **1.º–4.º Poom y 1.º–9.º Dan**. Ese alcance no coincide
exactamente con la tabla DTU: no mezclar ambas fuentes bajo la etiqueta
«cinturones oficiales WT». El 4.º Poom debe conservar su fuente Kukkiwon si
se incorpora en otra plantilla.

## 2. Kickboxing

### Reglamentos

[WAKO](https://www.wako.sport/kickboxing-today) distingue tatami (Point
Fighting, Light Contact, Kick Light, Musical Forms) y ring (Full Contact,
Low Kick, K1 Style). Cada modalidad necesita su configuración y pruebas.

El [índice de reglamentos WAKO](https://www.wako.sport/rules-overview)
rotula **25-10-2022, revisión 3** este
[PDF oficial de 190 páginas](https://www.wako.sport/_files/ugd/6445bf_4945eef1b6a649b7bf055956396dace0.pdf),
cuya portada imprime **04-05-2022, v2**. Se comprobó el enlace actual del
índice: la discrepancia está en la fuente oficial. Conservar ambos datos y
comprobar el contenido aplicable antes de implementar el motor. El
[Equipment Book, revisión 7, 12-09-2026](https://www.wako.sport/_files/ugd/6445bf_65bbab24b83c44d888d92ec918bb1a32.pdf)
es un documento complementario separado.

La [circular de WAKO Europe](https://kickboxingeurope.com/news/wako-rules-changes-and-updated-medical-forms/)
sitúa la entrada en vigor de los
[cambios de K1 anunciados en 2026](https://kickboxingeurope.com/wp-content/uploads/2026/04/Changes-of-rules-K1-Style.pdf)
en **1-01-2027**. Publicación y vigencia se guardan por separado; no aplicarlos
retroactivamente a un campeonato de 2026.

### Grados

Plantilla: **«Kickboxing · WAKO · abril 2025»**. La
[página oficial de graduación](https://www.wako.sport/black-belt-directory)
identifica la actualización y enlaza el
[programa de 43 páginas](https://www.wako.sport/_files/ugd/6445bf_cae3b433b30e4526b97928d02379485f.pdf).
El documento declara que su adopción es opcional.

Secuencia verificada: **blanco → amarillo → naranja → verde → azul →
marrón → negro (1.º Dan)**; continúa con 2.º–7.º Dan negros. Los avances
aparecen en las páginas 3, 7, 12, 17, 21, 25, 31, 36 y 41–43.
No asignar números kyu ni colores intermedios que esta secuencia no publica.

El [documento de certificación Dan](https://www.wako.sport/fr/_files/ugd/6445bf_848a509fa2724b8c81871f25014ae91a.pdf)
también trata 8.º–10.º Dan y concesiones especiales. Su procedimiento y
representación requieren revisión antes de ampliar la plantilla más allá
del programa comprobado.

## 3. Karate

### Reglamentos

El [índice WKF](https://www.wkf.net/documents) enlaza:

- [Kumite, versión 2026.01, archivo V13FINAL](https://www.wkf.net/files/pdf/documents/WKF_2026_Kumite_Competition_Rules_MASTER_COPY_V13FINAL.pdf):
  válida desde 1-01-2026, con ajustes identificados el 13-04-2026.
- [Kata, versión 2026.0, archivo V2](https://www.wkf.net/files/pdf/documents/WKF%20Kata%20Competition%20Rules%202026%20MASTER%20COPY_V2.pdf):
  válida desde 1-01-2026. La decisión usa mayoría de votos de los jueces
  a partir de sus comparaciones; no reutilizar una suma de notas de figuras.
- [Boletín de cambios 2026](https://www.wkf.net/files/pdf/documents/WKF%20Competition%20Rules%20Bulletin%202026_V2.pdf).

Los colores rojo/azul de los competidores no describen su grado marcial.

### Grados

Plantilla: **«Karate · IOGKF España · seis kyu»**. Su
[tabla de graduaciones](https://iogkfspain.com/graduaciones/) explica la
adaptación española y da esta correspondencia:

| Grado | Cinturón |
|---|---|
| 6.º kyu | Blanco |
| 5.º kyu | Amarillo |
| 4.º kyu | Naranja |
| 3.º kyu | Verde |
| 2.º kyu | Azul |
| 1.º kyu | Marrón |
| 1.º–10.º Dan | Negro |

Es la tabla de esa asociación. No atribuirla directamente a WKF, RFEK ni a
todos los estilos. RFEK publica sus
[colores e intermedios](https://rfek.es/para-karate/entornos-amigables/),
pero esa página no asigna números kyu. Su
[normativa de grados 2026, v1.2.1](https://rfek.es/wp-content/uploads/2025/01/NORMATIVA-DE-GRADOS-RFEK-2026-VERSION-1.2.1.pdf)
distingue cinturón negro juvenil y primer Dan; no convertir automáticamente
todo «negro» en 1.º Dan al migrar datos.

La [resolución colombiana de grados](https://www.fedecolkarate.com.co/wp-content/uploads/2024/04/RESOLUCION0020REGLAMENTACIONNACIONALDEGRADOS.pdf)
trata 9.º–1.º kyu, sin una tabla completa de colores: tampoco demuestra que
la plantilla española sea la usada por los clubes colombianos.

## 4. Judo

### Reglamentos

El [índice oficial IJF](https://ijf.org/inside-ijf/documents) publica el
[Sport and Organisation Rules, 14-08-2026](https://78884ca60822a34fb0e6-082b8fd5551e97bc65e327988b444396.ssl.cf3.rackcdn.com/up/2026/08/IJF_Sport_and_Organisation_Rul-1787430903.pdf).
Edición y enlace comprobados; queda pendiente la lectura técnica completa
del PDF para programar puntuación, penalizaciones y desempates.

Kata tiene sus [criterios de evaluación propios, enero de 2025, revisión 1
en español](https://78884ca60822a34fb0e6-082b8fd5551e97bc65e327988b444396.ssl.cf3.rackcdn.com/up/2026/05/IJF_KATA_EVALUATION_Jan_2025-E-1779348899.pdf),
publicados en el índice en mayo de 2026.

### Grados

Plantilla: **«Judo · referencia IJF 2026»**. La
[guía IJF 2026](https://78884ca60822a34fb0e6-082b8fd5551e97bc65e327988b444396.ssl.cf3.rackcdn.com/up/2026/03/BeltGradesGuide_2026v12-177270-1772700594.pdf)
documenta amarillo 5.º kyu, naranja 4.º, verde 3.º, azul 2.º y marrón 1.º.
El [texto explicativo IJF](https://ijf.org/news/towards-a-universal-reference-for-judo-grades)
describe un inicio en blanco y presenta una guía pedagógica, no un programa
obligatorio para cada profesor. El blanco inicial queda sin número kyu
hasta que la fuente de la plantilla lo establezca.

Para Dan, [IJF documenta los colores](https://ijf.org/news/the-belt-myth-and-reality-of-an-essential-symbol):
1.º–5.º negro; 6.º–8.º rojo/blanco en bandas alternas; 9.º–10.º rojo.
La fuente de los colores es ese artículo; el
[programa de ascensos de enero de 2026](https://78884ca60822a34fb0e6-082b8fd5551e97bc65e327988b444396.ssl.cf3.rackcdn.com/up/2026/01/Rules_for_the_awarding_of_IJF_-1768917849.pdf)
es otra referencia y no debe citarse como si se hubieran extraído de él.

FECOLJUDO mantiene una [Comisión de Ascensos](https://fecoljudo.org.co/comision-de-ascensos/)
y enlaza sus programas [Kyu y Dan](https://fecoljudo.org.co/el-judo/katas/).
Una futura plantilla colombiana debe basarse en esos documentos concretos;
no se incorpora por ahora una copia de un club sin contrastarla con ellos.

## 5. Hapkido · preservar lo existente

[GHA](https://ghahapkido.com/resources/korean-language-used-in-hapkido/)
publica 9.º–1.º gup y 1.º–9.º dan, y deja los colores al maestro o dueño de
la escuela. Por tanto, los once nombres que DINAMYT usa hoy no se convierten
automáticamente en los nueve gup de esa referencia.

La plantilla de migración **«Hapkido · lista local DINAMYT (clubes GHA)»**
conserva exactamente `CINTURONES_GRADO`, en
`apps/ecosystem-portal/src/lib/validacion.ts`: blanco, amarillo, naranja,
naranja/verde, verde, verde/azul, azul, rojo, marrón, marrón/negro y negro.
Se preservan los textos, el orden y los grupos de competición actuales.
No se inventan números gup ni danes individuales para esos datos históricos.

El sitio GHA publica [competición](https://ghahapkido.com/championship/) y
[combate libre](https://ghahapkido.com/championship/free-sparring/).
La primera extracción del motor sigue siendo el comportamiento probado de
DINAMYT; una diferencia con una referencia externa se estudia después, sin
cambiar retrospectivamente resultados.

### Otras organizaciones de hapkido · ampliación del 16 nov 2026

El dueño pidió buscar una alternativa internacional o nacional a GHA.
Estas son **candidatas adicionales**, todavía sin plantilla de grados ni
motor implementado en DINAMYT.

**Federación Colombiana de Hapkido — FEDECOLHAP.** El
[directorio del Comité Olímpico Colombiano](https://olimpicocol.co/web/federaciones/hapkido/)
la identifica como la federación nacional y describe su actividad de
organización de competencias y desarrollo deportivo. Es la referencia que
conviene priorizar para clubes y eventos del sistema deportivo colombiano.

Se localizó el [Instructivo de Competencia de Hapkido de los Juegos
Nacionales 2027, publicado por MinDeporte](https://www.mindeporte.gov.co/files/a08e3696-e1fe-4904-81fe-e05c6615aebd/a08e45ec-df85-4be0-9fa1-8f3e2d574f2f/Instructivo-competencia-JDN-2027-hapkido.pdf).
Se verificó su identificación en el índice de búsqueda; la descarga devolvió
403/502 y no se revisó íntegramente. Es un documento de ese evento de 2027,
no prueba de un reglamento técnico completo aplicable a cualquier torneo.
**No se encontró una tabla nacional completa de cinturones en una fuente
primaria pública verificable.** Esa plantilla queda pendiente de una fuente
propia; no se copian los colores de GHA ni los de otra asociación.

**International Hapkido Federation — IHF**
([sitio institucional](https://www.hapkido.or.kr/main.php)). Es una referencia
internacional con sede en Corea y actividad de campeonatos: su
[publicación oficial del mundial de 2024](https://hapkido.or.kr/bbs/board.php?bo_table=news&wr_id=17)
identifica las reglas modernas aprobadas por IHF para el evento de Tailandia.
La [asociación tailandesa organizadora](https://hkd.or.th/rules/) publica el
[Modern Hapkido Rules Book, revisión 1-06-2024](https://hkd.or.th/assets/files/World-IHF-Modern-Hapkido-Rules-Book-2024.pdf).
Su página distingue esas reglas de la revisión nacional tailandesa de 2026:
no son la misma edición ni tienen el mismo ámbito.

Para DINAMYT, IHF aporta otra referencia de competición documentada. La
graduación necesita su fuente específica: un reglamento de torneo no basta
para construir una lista de colores y grados.

**Recomendación de trabajo:** FEDECOLHAP como siguiente referencia nacional
e IHF como alternativa internacional. Se añaden como opciones diferenciadas
de GHA; no se presupone que compartan cinturones, categorías o puntuación.

## Consecuencias para la implementación

1. Cada plantilla conserva autor, ámbito, URL, edición y fecha de consulta.
   Cada reglamento conserva además fecha de vigencia. Las nuevas ediciones
   no alteran campeonatos ya iniciados ni grados ya otorgados.
2. Separar nombre, familia del grado (`kup`, `kyu`, `gup`, `poom`, `dan` o
   grado local), número cuando exista, orden y representación del cinturón.
   Admitir color liso, franja, punta, bicolor y bandas alternas; un segundo
   color no describe por sí solo todos esos casos.
3. Los cinco grupos actuales de competición son compatibilidad de hapkido.
   Las fuentes nuevas no proporcionan una equivalencia universal con ellos.
   No asignar grupos a otras artes por color o posición: la correspondencia
   se define por reglamento/categoría en la fase 3.
4. Migración aditiva: mantener el grado en texto como snapshot y registrar
   correspondencias verificadas. Un valor desconocido se conserva para
   revisión, sin asignarle arbitrariamente otro cinturón.
5. `user_disciplines.since` significa desde cuándo entrena, no cuándo obtuvo
   el cinturón. Academy conserva identificadores e historial propios hasta
   completar sus correspondencias con el catálogo central.
6. Decisión del dueño: **un plan de pago cubre todas las artes del club**.
   La inscripción del alumno a un arte y su grado se gestionan por separado
   de ese acceso económico.

## Qué falta antes de activar nuevos reglamentos

- Extraer cada reglamento completo a casos verificables de puntuación,
  sanciones, duración, categorías y desempates; esta búsqueda no sustituye
  esa implementación ni sus pruebas.
- Resolver la edición base WAKO señalada arriba y revisar ampliaciones de
  grados que todavía no están cubiertas por las plantillas elegidas.
- Concretar modalidades del primer evento, uso de petos o jueces manuales,
  y si un evento agrupa varias artes (preguntas de la fase 3 del plan).
