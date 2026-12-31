import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq, is, isNull } from 'drizzle-orm';
import { PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import * as base from '@dinamyt/academy-db';
import {
  formulario,
  lista,
  montar,
  persona,
  VIDEO,
  type Club,
  type Persona,
} from './pruebas/academia';

// Ningún club ve ni toca lo de otro. Los dos publican de todo y comparten lo
// más enredado: un arte con la misma lista de cinturones, y gente que está en
// los dos. Lo de Cóndor lleva SECRETO o «Cóndor» en el nombre: si sale en una
// respuesta a Sur, se escapó.
const DE_CONDOR = /SECRETO|Cóndor/;

/** Estas no dicen desde qué club: van sin pase, o con el del portal. Los archivos
 *  tienen sus pruebas en `archivos.spec.ts`. */
const SIN_CLUB = ['GET /health', 'GET /files/*', 'DELETE /llave', 'POST /sync/supresion'];

let todo: Awaited<ReturnType<typeof montar>>;
let hapkido: { id: string; grados: { id: string }[] };
let judo: typeof hapkido;
let taekwondo: typeof hapkido;
let enSur: Awaited<ReturnType<typeof publicarDeTodo>>;
let enCondor: typeof enSur;
/** Lo que se veía en Sur antes de que Cóndor hiciera nada. */
let antesEnSur: Awaited<ReturnType<typeof loQueSeVeEnSur>>;

const sinCinturon = (...artes: string[]) =>
  artes.map((art) => ({ art, gradeId: null, name: null }));
/** Está en los dos clubes, y solo entrena lo que da el otro. */
const deLosDos = persona('ab', 'Nuevo en los dos');
const soloSur = persona('b4', 'Alumno Sur', sinCinturon('hapkido', 'taekwondo'));
const sinArte = persona('a4', 'Sin arte en Cóndor');

/** Un club publica de todo, un alumno lo usa y a otro lo ascienden. */
async function publicarDeTodo(
  club: Club,
  title: string,
  quien: { gestor: Persona; maestro: Persona; alumno: Persona; asciende: Persona },
) {
  const { app, como, cabeceras } = todo;
  const gestiona = como(quien.gestor, { club });
  const da = como(quien.maestro, { club });
  const entrena = como(quien.alumno, { club });
  const [arte] = (await gestiona.get('/martial-arts')).datos;
  const para = { martialArtId: arte.id, gradeId: arte.grados[0].id };
  const subir = async (de: Persona, url: string, campos: Record<string, string>) => {
    const { payload, headers } = formulario(campos, VIDEO);
    const suyas = cabeceras(de, { club });
    return (
      await app.inject({ method: 'POST', url, payload, headers: { ...suyas, ...headers } })
    ).json();
  };

  const unidad = (await da.post('/contents', { ...para, title, type: 'texto', body: title })).datos;
  await entrena.post(`/contents/${unidad.id}/view`);
  const evaluacion = (
    await da.post('/evaluations', {
      ...para,
      title,
      maxAttempts: 2,
      dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      preguntas: [{ type: 'evidencia', prompt: title }],
    })
  ).datos;
  // Dos entregas: una calificada y otra por calificar.
  const entregar = async () =>
    (
      await entrena.post(`/evaluations/${evaluacion.id}/attempts`, {
        respuestas: [
          { questionId: evaluacion.preguntas[0].id, evidenceUrl: 'https://youtu.be/x' },
        ],
      })
    ).datos;
  const calificado = await entregar();
  const [respuesta] = (await da.get(`/attempts/${calificado.id}`)).datos.respuestas;
  await da.post(`/attempts/${calificado.id}/grade`, {
    calificaciones: [{ answerId: respuesta.id, score: 1 }],
  });
  const intento = await entregar();
  const anuncio = (await da.post('/announcements', { ...para, title })).datos;
  const pregunta = (await da.post('/banco', { ...para, type: 'evidencia', prompt: title })).datos;
  const figura = await subir(quien.maestro, '/figuras/references', { ...para, name: title });
  const intentoFigura = await subir(
    quien.alumno,
    `/figuras/references/${figura.id}/attempts`,
    {},
  );
  const alumnos = (await gestiona.get(`/progress/students?martialArtId=${arte.id}`)).datos;
  const matricula = alumnos.find(
    (a: { studentUserId: string }) => a.studentUserId === quien.asciende.id,
  );
  const ascenso = (
    await gestiona.post(`/enrollments/${matricula.id}/advance`, {
      toGradeId: arte.grados[1].id,
      notes: title,
    })
  ).datos;

  const publicado = {
    ...{ unidad, evaluacion, intento, anuncio, pregunta },
    ...{ figura, intentoFigura, matricula, ascenso },
  };
  for (const [que, fila] of Object.entries(publicado))
    expect(fila?.id, `${title}: ${que}`).toBeTruthy();
  return publicado;
}

/** Cada ruta de la API, con los ids de un club. `alumno`: la usa él. */
function llamadas(
  de: typeof enSur,
  suyos: { maestro: Persona; alumno: Persona },
  { id: martialArtId, grados }: typeof hapkido,
): Record<string, { url: string; cuerpo?: object; alumno?: boolean }> {
  const arte = `martialArtId=${martialArtId}`;
  const para = { martialArtId, gradeId: grados[0].id };
  const title = 'Del sur';
  const preguntas = [{ type: 'evidencia', prompt: 'x' }];
  const { unidad, evaluacion, intento, anuncio, pregunta, figura } = de;
  return {
    'GET /me': { url: '/me' },
    'GET /martial-arts': { url: '/martial-arts' },
    'GET /maestros': { url: '/maestros' },
    'PUT /maestros/:userId/artes': {
      url: `/maestros/${suyos.maestro.id}/artes`,
      cuerpo: { artes: [martialArtId] },
    },
    'GET /contents': { url: `/contents?${arte}` },
    'POST /contents': {
      url: '/contents',
      cuerpo: { ...para, title, type: 'texto', body: 'x' },
    },
    'POST /contents/upload': {
      url: '/contents/upload',
      cuerpo: formulario({ ...para, title }, VIDEO),
    },
    'PATCH /contents/:id': { url: `/contents/${unidad.id}`, cuerpo: { title } },
    'DELETE /contents/:id': { url: `/contents/${unidad.id}` },
    'POST /contents/:id/view': { url: `/contents/${unidad.id}/view`, alumno: true },
    'GET /evaluations': { url: `/evaluations?${arte}` },
    'POST /evaluations': { url: '/evaluations', cuerpo: { ...para, title, preguntas } },
    'GET /evaluations/:id': { url: `/evaluations/${evaluacion.id}` },
    'PATCH /evaluations/:id': { url: `/evaluations/${evaluacion.id}`, cuerpo: { title } },
    'DELETE /evaluations/:id': { url: `/evaluations/${evaluacion.id}` },
    'POST /evaluations/:id/attempts': {
      url: `/evaluations/${evaluacion.id}/attempts`,
      cuerpo: { respuestas: [] },
      alumno: true,
    },
    'GET /evaluations/:id/attempts': { url: `/evaluations/${evaluacion.id}/attempts` },
    'GET /attempts/:id': { url: `/attempts/${intento.id}` },
    'POST /attempts/:id/grade': {
      url: `/attempts/${intento.id}/grade`,
      cuerpo: { comentario: 'x' },
    },
    'GET /progress/me': { url: '/progress/me', alumno: true },
    'GET /progress/students': { url: `/progress/students?${arte}` },
    'GET /enrollments/candidatos': { url: `/enrollments/candidatos?${arte}` },
    'POST /enrollments': {
      url: '/enrollments',
      cuerpo: { martialArtId, studentUserId: suyos.alumno.id },
    },
    'POST /enrollments/:id/advance': {
      url: `/enrollments/${de.matricula.id}/advance`,
      cuerpo: { toGradeId: hapkido.grados[2].id },
    },
    'GET /notas': { url: '/notas', alumno: true },
    'GET /users/:id/academy-summary': { url: `/users/${suyos.alumno.id}/academy-summary` },
    'GET /admin/users': { url: '/admin/users' },
    'PATCH /admin/users/:userId': {
      url: `/admin/users/${suyos.alumno.id}`,
      cuerpo: { suspended: true },
    },
    'GET /admin/reports': { url: '/admin/reports' },
    'GET /notifications': { url: '/notifications' },
    'POST /notifications/read': { url: '/notifications/read', cuerpo: {} },
    'GET /announcements': { url: `/announcements?${arte}` },
    'POST /announcements': { url: '/announcements', cuerpo: { ...para, title } },
    'DELETE /announcements/:id': { url: `/announcements/${anuncio.id}` },
    'GET /dashboard': { url: '/dashboard' },
    'GET /historial': { url: `/historial?${arte}` },
    'POST /uploads/evidencia': {
      url: '/uploads/evidencia',
      cuerpo: formulario({}, VIDEO),
      alumno: true,
    },
    'GET /banco': { url: `/banco?${arte}` },
    'POST /banco': { url: '/banco', cuerpo: { ...para, type: 'evidencia', prompt: 'x' } },
    'DELETE /banco/:id': { url: `/banco/${pregunta.id}` },
    'GET /avances/:id': { url: `/avances/${de.ascenso.id}` },
    'POST /avances/:id/certificado': {
      url: `/avances/${de.ascenso.id}/certificado`,
      cuerpo: formulario({}, VIDEO),
    },
    'POST /figuras/references': {
      url: '/figuras/references',
      cuerpo: formulario({ ...para, name: title }, VIDEO),
    },
    'GET /figuras/references': { url: `/figuras/references?${arte}` },
    'PATCH /figuras/references/:id': {
      url: `/figuras/references/${figura.id}`,
      cuerpo: { gradeId: null },
    },
    'DELETE /figuras/references/:id': { url: `/figuras/references/${figura.id}` },
    'POST /figuras/references/:id/attempts': {
      url: `/figuras/references/${figura.id}/attempts`,
      cuerpo: formulario({}, VIDEO),
      alumno: true,
    },
    'GET /figuras/attempts/:id': { url: `/figuras/attempts/${de.intentoFigura.id}` },
    'GET /figuras/attempts': { url: `/figuras/attempts?${arte}` },
  };
}

const deCondor = (arte = hapkido) =>
  llamadas(enCondor, { maestro: todo.gente.maestro, alumno: todo.gente.alumno }, arte);

function llamar(
  ruta: string,
  { url, cuerpo }: ReturnType<typeof llamadas>[string],
  quien: Persona,
  club: Club,
) {
  const method = ruta.split(' ')[0] as 'GET';
  const suyas = todo.cabeceras(quien, { club });
  const archivo = cuerpo as Partial<ReturnType<typeof formulario>> | undefined;
  return todo.app.inject(
    archivo?.payload
      ? { method, url, payload: archivo.payload, headers: { ...suyas, ...archivo.headers } }
      : { method, url, payload: cuerpo, headers: suyas },
  );
}

/** Todo lo que se puede leer en Sur, cada quien con lo suyo. */
async function loQueSeVeEnSur() {
  const { gente, sur } = todo;
  const suyas = llamadas(enSur, { maestro: gente.maestroSur, alumno: gente.alumnoSur }, hapkido);
  const seVe: Record<string, unknown> = {};
  for (const quien of [gente.duenoSur, gente.maestroSur, gente.alumnoSur])
    for (const [ruta, llamada] of Object.entries(suyas)) {
      if (!ruta.startsWith('GET ')) continue;
      // El selector de clubes y la campana sí juntan los de la persona.
      const juntan = ruta === 'GET /me' || ruta === 'GET /notifications';
      if (juntan && quien !== gente.duenoSur) continue;
      const res = await llamar(ruta, llamada, quien, sur);
      seVe[`${quien.fullName}, ${ruta}`] = [res.statusCode, res.json()];
    }
  return seVe;
}

/** Todo lo de Cóndor en la base, incluido lo que cuelga de lo que publicó. */
async function loDeCondor() {
  const { attempts, answers, contentViews, figureAttempts, gradeAdvancements } = base;
  const cuelgan: PgTable[] = [attempts, answers, contentViews, figureAttempts, gradeAdvancements];
  const deSur = [enSur.evaluacion, enSur.unidad, enSur.figura, enSur.matricula].map((f) => f.id);
  const fotos = [];
  for (const [nombre, tabla] of Object.entries(base)) {
    if (!is(tabla, PgTable)) continue;
    const { clubId } = tabla as unknown as { clubId?: PgColumn };
    if (!clubId && !cuelgan.includes(tabla)) continue;
    const filas = await todo.db
      .select()
      .from(tabla)
      .where(clubId && eq(clubId, todo.condor.id));
    const suyas = filas.filter((f) => !Object.values(f).some((v) => deSur.includes(v)));
    fotos.push([nombre, suyas.map((f) => JSON.stringify(f)).sort()]);
  }
  return JSON.stringify(fotos, null, 2);
}

beforeAll(async () => {
  todo = await montar({
    figurasClient: {
      extract: async () => ({ detectionRate: 90 }),
      compare: () => new Promise(() => {}), // se queda procesando
    },
  });
  const { como, gente, portal, condor, sur } = todo;
  portal.personas.push(deLosDos, soloSur, sinArte);

  sur.gente.set(soloSur, { role: 'student', gestiona: false });
  sur.gente.set(deLosDos, { role: 'student', gestiona: false });
  enSur = await publicarDeTodo(sur, 'Del sur', {
    gestor: gente.duenoSur,
    maestro: gente.maestroSur,
    alumno: gente.alumnoSur,
    asciende: gente.alumnoSur,
  });
  [hapkido, taekwondo] = (await como(gente.duenoSur).get('/martial-arts')).datos;
  antesEnSur = await loQueSeVeEnSur();

  // El maestro y la alumna de Sur están también en Cóndor, y allí publican y
  // entregan lo mismo.
  condor.arts.push({ slug: 'judo', name: 'Judo', list: lista('e1', 'Blanco', 'Naranja') });
  gente.alumno.belts = sinCinturon('hapkido');
  deLosDos.belts = sinCinturon('judo');
  condor.gente.set(gente.maestroSur, { role: 'teacher', gestiona: false });
  for (const alumno of [gente.alumnoSur, deLosDos, sinArte])
    condor.gente.set(alumno, { role: 'student', gestiona: false });
  enCondor = await publicarDeTodo(condor, 'SECRETO', {
    gestor: gente.dueno,
    maestro: gente.maestroSur,
    alumno: gente.alumnoSur,
    asciende: gente.alumno,
  });
  [, judo] = (await como(gente.dueno).get('/martial-arts')).datos;
  await como(gente.dueno).put(`/maestros/${gente.maestroSur.id}/artes`, { artes: [hapkido.id] });
}, 60_000);

describe('un club no ve ni toca lo de otro', () => {
  it('ninguna ruta se queda sin probar', () => {
    expect([...Object.keys(deCondor()), ...SIN_CLUB].sort()).toEqual([...todo.rutas].sort());
  });

  it('lo que hace un club no cambia nada de lo que se ve en el otro', async () => {
    expect(await loQueSeVeEnSur()).toEqual(antesEnSur);
  });

  it('desde el otro, sus cosas no existen y nada suyo sale', async () => {
    const { gente, sur } = todo;
    const antes = await loDeCondor();
    expect(antes).toMatch(DE_CONDOR);
    for (const [ruta, llamada] of Object.entries(deCondor())) {
      const quien = llamada.alumno ? gente.alumnoSur : gente.duenoSur;
      const res = await llamar(ruta, llamada, quien, sur);
      expect(res.statusCode, `${ruta}: ${res.body}`).toBeLessThan(500);
      expect(res.body, ruta).not.toMatch(DE_CONDOR);
      // Un id suyo en la dirección: «no está». El resumen contesta vacío.
      if (ruta === 'GET /users/:id/academy-summary') expect(res.json().artes).toEqual([]);
      else if (ruta.includes(':'))
        expect(res.statusCode, `${ruta}: ${res.body}`).toBe(404);
    }
    const suAlumno = `/historial?martialArtId=${hapkido.id}&studentUserId=${gente.alumno.id}`;
    expect((await todo.como(gente.duenoSur).get(suAlumno)).estado).toBe(404);
    expect(await loDeCondor()).toBe(antes);
  });

  it('ni para quien lo publicó o lo entregó, mientras tenga abierto el otro', async () => {
    const { gente, sur } = todo;
    for (const quien of [gente.maestroSur, gente.alumnoSur])
      for (const [ruta, llamada] of Object.entries(deCondor())) {
        if (!ruta.startsWith('GET ') || !ruta.includes('/:id')) continue;
        if (ruta === 'GET /users/:id/academy-summary') continue;
        const res = await llamar(ruta, llamada, quien, sur);
        expect([403, 404], `${quien.fullName}, ${ruta}: ${res.body}`).toContain(res.statusCode);
      }
    const guardada = `/banco/${enCondor.pregunta.id}`;
    const { estado } = await todo.como(gente.maestroSur, { club: sur }).borrar(guardada);
    expect(estado).toBe(404);
  });

  it('un arte que solo enseña el otro no se abre ni para quien administra', async () => {
    const { gente, sur } = todo;
    for (const [ruta, llamada] of Object.entries(deCondor(judo))) {
      if (!JSON.stringify(llamada).includes(judo.id)) continue;
      const res = await llamar(ruta, llamada, gente.duenoSur, sur);
      expect([403, 404, 422], `${ruta}: ${res.body}`).toContain(res.statusCode);
    }
  });

  it('quien enseña en los dos, en cada uno enseña lo que le toca ahí', async () => {
    const { como, gente, condor, sur } = todo;
    const enseña = async (club: Club) =>
      (await como(gente.maestroSur, { club }).get('/martial-arts')).datos.map(
        (a: { name: string }) => a.name,
      );
    expect(await enseña(condor)).toEqual(['Hapkido']);
    expect(await enseña(sur)).toEqual(['Hapkido', 'Taekwondo']);

    // Una entrega de Taekwondo le avisa: en Cóndor no lo da, aquí sí.
    const { datos: tarea } = await como(gente.duenoSur).post('/evaluations', {
      martialArtId: taekwondo.id,
      gradeId: null,
      title: 'De Taekwondo',
      preguntas: [{ type: 'evidencia', prompt: 'x' }],
    });
    await como(soloSur).post(`/evaluations/${tarea.id}/attempts`, {
      respuestas: [{ questionId: tarea.preguntas[0].id, evidenceUrl: 'https://youtu.be/x' }],
    });
    const { notificaciones } = (await como(gente.maestroSur, { club: sur }).get('/notifications'))
      .datos;
    expect(notificaciones[0].title).toMatch(/De Taekwondo/);

    const enSuClub = `/maestros/${gente.maestroSur.id}/artes`;
    await como(gente.duenoSur).put(enSuClub, { artes: [taekwondo.id] });
    await como(gente.duenoSur).put(enSuClub, { artes: null });
    expect(await enseña(condor)).toEqual(['Hapkido']);
  });

  it('los avisos y la bitácora de un club son solo de su gente', async () => {
    const { clubMembers, notifications, activityLog } = base;
    for (const tabla of [notifications, activityLog]) {
      const ajenos = await todo.db
        .select({ club: tabla.clubId, persona: tabla.userId })
        .from(tabla)
        .leftJoin(
          clubMembers,
          and(eq(clubMembers.clubId, tabla.clubId), eq(clubMembers.userId, tabla.userId)),
        )
        .where(isNull(clubMembers.id));
      expect(ajenos).toEqual([]);
    }
  });

  it('un alumno no llega a lo de administrar ni a lo de enseñar', async () => {
    const { gente, condor } = todo;
    const deTodos = new Set([
      'GET /me',
      'GET /martial-arts',
      'GET /contents',
      'GET /evaluations',
      'GET /announcements',
      'GET /figuras/references',
      'GET /figuras/attempts',
      'GET /notifications',
      'POST /notifications/read',
      'GET /dashboard',
      'GET /evaluations/:id',
      'GET /avances/:id', // el suyo
      'GET /users/:id/academy-summary', // el suyo
    ]);
    await todo.como(gente.alumno).get('/me'); // su entrada queda anotada
    const antes = await loDeCondor();
    for (const [ruta, llamada] of Object.entries(deCondor())) {
      if (llamada.alumno || deTodos.has(ruta)) continue;
      const res = await llamar(ruta, llamada, gente.alumno, condor);
      expect(res.statusCode, `${ruta}: ${res.body}`).toBe(403);
    }
    expect(await loDeCondor()).toBe(antes);
  });
});
