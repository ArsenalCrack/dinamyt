import { attempts } from '@dinamyt/academy-db';
import { describe, expect, it, vi } from 'vitest';
import { enDisco, enMarcha, formulario } from './pruebas/academia';

// Lo que las otras pruebas no tocan: banco de preguntas, libreta de notas,
// reportes, certificado de avance y la resiliencia de entregas (gracia,
// respuestas duplicadas y evidencias que no lo son).
type Todo = Awaited<ReturnType<typeof enMarcha>>;

const TEORIA = {
  title: 'Teoría básica',
  preguntas: [
    {
      type: 'opcion_multiple',
      prompt: '¿Qué significa Hapkido?',
      opciones: [
        { text: 'Camino de la energía en armonía', isCorrect: true },
        { text: 'Puño del norte', isCorrect: false },
      ],
    },
  ],
};
const EVIDENCIA = {
  title: 'Con evidencia',
  kind: 'tarea',
  maxAttempts: 9,
  preguntas: [{ type: 'evidencia', prompt: 'Sube tu video.', points: 1 }],
};

/** Publica una evaluación para el cinturón blanco. */
async function publicar({ como, gente, hapkido, blanco }: Todo, evaluacion: object) {
  const { estado, datos } = await como(gente.maestro).post('/evaluations', {
    martialArtId: hapkido.id,
    gradeId: blanco.id,
    ...evaluacion,
  });
  expect(estado).toBe(201);
  return datos;
}

const entregar = ({ como, gente }: Todo, { id }: { id: string }, respuestas: object[]) =>
  como(gente.alumno).post(`/evaluations/${id}/attempts`, { respuestas });

/** El alumno la rinde y acierta. */
async function rendirTeoria(todo: Todo) {
  const evaluacion = await publicar(todo, TEORIA);
  const [pregunta] = evaluacion.preguntas;
  const correcta = pregunta.opciones.find((o: { isCorrect: boolean }) => o.isCorrect);
  const entrega = await entregar(todo, evaluacion, [
    { questionId: pregunta.id, selectedOptionId: correcta.id },
  ]);
  expect(entrega.estado).toBe(201);
}

const ascenderA = ({ como, gente, hapkido, matricula }: Todo, cual: number) =>
  como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, {
    toGradeId: hapkido.grados[cual].id,
  });

describe('academy-api — banco, notas, reportes y entregas', () => {
  it('banco de preguntas: guardar, listar (solo propias) y borrar', async () => {
    const { como, gente, hapkido } = await enMarcha();
    const maestro = como(gente.maestro);
    const banco = `/banco?martialArtId=${hapkido.id}`;

    const guardar = await maestro.post('/banco', {
      martialArtId: hapkido.id,
      type: 'opcion_multiple',
      prompt: '¿Color del primer cinturón?',
      opciones: [
        { text: 'Blanco', isCorrect: true },
        { text: 'Negro', isCorrect: false },
      ],
    });
    expect(guardar.estado).toBe(201);
    expect((await maestro.get(banco)).datos).toHaveLength(1);

    // El banco es PERSONAL: quien administra el club no ve las del maestro.
    const dueno = como(gente.dueno);
    expect((await dueno.get(banco)).datos).toHaveLength(0);
    expect((await dueno.borrar(`/banco/${guardar.datos.id}`)).estado).toBe(404);

    expect((await maestro.borrar(`/banco/${guardar.datos.id}`)).estado).toBe(200);
    expect((await maestro.get(banco)).datos).toHaveLength(0);
  });

  it('libreta de notas del alumno: refleja el intento calificado', async () => {
    const todo = await enMarcha();
    await rendirTeoria(todo);
    const notas = await todo.como(todo.gente.alumno).get('/notas');
    expect(notas.estado).toBe(200);
    expect(notas.datos.evaluaciones).toMatchObject([
      { evaluacion: 'Teoría básica', status: 'CALIFICADO', arteNombre: 'Hapkido' },
    ]);
    expect(parseFloat(notas.datos.evaluaciones[0].finalScore)).toBe(100);
  });

  it('reportes: totales del club, completadas y avances del período', async () => {
    const todo = await enMarcha();
    await rendirTeoria(todo);
    expect((await ascenderA(todo, 1)).estado).toBe(201);

    const reporte = await todo.como(todo.gente.dueno).get('/admin/reports?dias=7');
    expect(reporte.estado).toBe(200);
    expect(reporte.datos).toEqual({
      periodoDias: 7,
      usuariosPorArte: { Hapkido: 1 },
      evaluacionesCompletadas: 1,
      avancesDeGrado: 1,
      tasaAvance: 100,
      totales: { usuarios: 3, matriculas: 1, contenidos: 0, evaluaciones: 1 },
    });
  });

  it('al cambiar el certificado, el de antes deja de abrirse', async () => {
    const todo = await enMarcha();
    const { app, como, gente } = todo;
    const { id } = (await ascenderA(todo, 1)).datos;
    const subir = async (nombre: string, contenido: string) => {
      const { payload, headers } = formulario({}, { nombre, contenido });
      const res = await app.inject({
        method: 'POST',
        url: `/avances/${id}/certificado`,
        payload,
        headers: { ...todo.maestro, ...headers },
      });
      return res.json().certificateUrl as string;
    };
    const seAbre = async (archivo: string) =>
      (await todo.abrir(archivo, gente.alumno)).statusCode;

    const primero = await subir('certificado.pdf', '%PDF-1.7 el primero');
    expect(await seAbre(primero)).toBe(200);
    // Uno que no es lo que dice ser se rechaza, y el que había se queda.
    expect(await subir('certificado.pdf', 'esto no es un PDF')).toBeUndefined();
    expect(await seAbre(primero)).toBe(200);

    const segundo = await subir('corregido.pdf', '%PDF-1.7 el corregido');
    expect((await como(gente.alumno).get(`/avances/${id}`)).datos.certificateUrl).toBe(segundo);
    expect([await seAbre(primero), await seAbre(segundo)]).toEqual([404, 200]);
    expect([enDisco(primero), enDisco(segundo)]).toEqual([false, true]);
  });

  it('certificado de avance: lo ven su dueño y su maestro; un compañero no', async () => {
    const todo = await enMarcha();
    const { como, gente, condor } = todo;
    const certificado = `/avances/${(await ascenderA(todo, 1)).datos.id}`;

    const propio = await como(gente.alumno).get(certificado);
    expect(propio.estado).toBe(200);
    expect(propio.datos).toMatchObject({
      toGradeName: 'Amarillo',
      estudianteNombre: 'Alumno Cóndor',
      club: { name: 'Academia Cóndor' },
    });
    expect((await como(gente.maestro).get(certificado)).estado).toBe(200);

    condor.gente.set(gente.alumnoSur, { role: 'student', gestiona: false });
    const companera = como(gente.alumnoSur, { club: condor });
    expect((await companera.get(certificado)).estado).toBe(403);
  });

  it('entrega con gracia: pocos minutos tras el vencimiento aún entra', async () => {
    const todo = await enMarcha();
    // Venció hace 2 minutos: dentro de la gracia de 5 (conexión caída al enviar).
    const dueAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const evaluacion = await publicar(todo, { ...EVIDENCIA, dueAt });
    const entrega = await entregar(todo, evaluacion, [
      {
        questionId: evaluacion.preguntas[0].id,
        evidenceUrl: 'evidencias/0b0e7a52-5c3e-4f3c-9d1a-2a7f3c1e9b10.mp4',
      },
    ]);
    expect(entrega.estado).toBe(201);
  });

  it('una evidencia que no es enlace ni archivo subido → 422', async () => {
    // «evidencias» a secas es la carpeta de todos: el día que se borrara la
    // cuenta de quien la entregó, se la llevaría entera.
    const todo = await enMarcha();
    const evaluacion = await publicar(todo, EVIDENCIA);
    const [{ id: questionId }] = evaluacion.preguntas;
    for (const evidenceUrl of [
      'evidencias',
      'figuras/x.mp4',
      '../evidencias/a.mp4',
      'javascript:alert(1)',
    ]) {
      const entrega = await entregar(todo, evaluacion, [{ questionId, evidenceUrl }]);
      expect(entrega.estado, evidenceUrl).toBe(422);
    }
  });

  it('la misma entrega dos veces a la vez: entra una, y a la otra se le dice → 409', async () => {
    const todo = await enMarcha();
    const { db, gente } = todo;
    const evaluacion = await publicar(todo, TEORIA);
    const [pregunta] = evaluacion.preguntas;
    // La primera se guarda cuando esta ya contó los intentos.
    const guardar = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementationOnce(async (...args) => {
      await db
        .insert(attempts)
        .values({ evaluationId: evaluacion.id, studentUserId: gente.alumno.id, attemptNumber: 1 });
      return guardar(...args);
    });
    const entrega = await entregar(todo, evaluacion, [
      { questionId: pregunta.id, selectedOptionId: pregunta.opciones[0].id },
    ]);
    expect(entrega.estado).toBe(409);
    expect(await db.select().from(attempts)).toHaveLength(1);
  });

  it('dos respuestas a la misma pregunta → 422 (no un 500)', async () => {
    const todo = await enMarcha();
    const evaluacion = await publicar(todo, TEORIA);
    const [pregunta] = evaluacion.preguntas;
    const respuesta = { questionId: pregunta.id, selectedOptionId: pregunta.opciones[0].id };
    const entrega = await entregar(todo, evaluacion, [respuesta, respuesta]);
    expect(entrega.estado).toBe(422);
  });
});
