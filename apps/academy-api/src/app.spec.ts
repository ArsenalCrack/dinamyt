import { describe, expect, it } from 'vitest';
import { enMarcha, montar } from './pruebas/academia';

// Un club por dentro: la puerta, los contenidos por cinturón, las evaluaciones
// ponderadas y el resumen de un alumno. Sin red y con PGlite.
describe('academy-api (integración con PGlite)', () => {
  it('GET /health es público', async () => {
    const { app } = await montar();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().service).toBe('academy-api');
  });

  it('401 sin token y 403 sin el scope academy (RF-ACA-01/02)', async () => {
    const { app, como, gente } = await montar();
    const sinToken = await app.inject({ method: 'GET', url: '/martial-arts' });
    expect(sinToken.statusCode).toBe(401);

    const sinPlan = await como(gente.alumno, { app_scopes: ['campeonatos'] }).get('/martial-arts');
    expect(sinPlan.estado).toBe(403);
    expect(sinPlan.datos.code).toBe('SIN_PLAN');
  });

  it('el navegador deja pasar lo que manda la web: el club en la cabecera y cualquier método', async () => {
    const { app } = await montar();
    const { headers } = await app.inject({
      method: 'OPTIONS',
      url: '/maestros/x/artes',
      headers: {
        origin: 'http://localhost:3008',
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'authorization,x-dinamyt-club',
      },
    });
    expect(headers['access-control-allow-origin']).toBe('http://localhost:3008');
    for (const metodo of ['PUT', 'PATCH', 'DELETE'])
      expect(headers['access-control-allow-methods']).toContain(metodo);
    expect(headers['access-control-allow-headers']).toContain('x-dinamyt-club');
  });

  it('contenidos: cada quien ve hasta su cinturón, y lo visto cuenta (RF-ACA-14/15/22)', async () => {
    const { como, gente, hapkido } = await enMarcha();
    const [blanco, amarillo] = hapkido.grados;
    const maestro = como(gente.maestro);
    const alumno = como(gente.alumno);

    const enBlanco = await maestro.post('/contents', {
      martialArtId: hapkido.id,
      gradeId: blanco.id,
      title: 'Caídas básicas',
      type: 'video',
      url: 'https://www.youtube.com/watch?v=nakbop',
    });
    expect(enBlanco.estado).toBe(201);
    const enAmarillo = await maestro.post('/contents', {
      martialArtId: hapkido.id,
      gradeId: amarillo.id,
      title: 'Patada circular',
      type: 'texto',
      body: 'Dollyo chagi.',
    });
    expect(enAmarillo.estado).toBe(201);

    // Solo ve Blanco; Amarillo queda bloqueado (RF-ACA-14).
    const contenidos = `/contents?martialArtId=${hapkido.id}`;
    const ve = await alumno.get(contenidos);
    expect(ve.estado).toBe(200);
    expect(ve.datos.gradosAccesibles).toMatchObject([{ name: 'Blanco' }]);
    expect(ve.datos.contenidos).toMatchObject([
      { title: 'Caídas básicas', gradoNombre: 'Blanco', visto: false },
    ]);

    // Marca la vista (idempotente) y aparece en el progreso (RF-ACA-15/22).
    const vista = `/contents/${enBlanco.datos.id}/view`;
    expect((await alumno.post(vista)).estado).toBe(200);
    expect((await alumno.post(vista)).estado).toBe(200);
    expect((await alumno.get('/progress/me')).datos[0].progresoContenido).toEqual({
      total: 1,
      vistos: 1,
      pct: 100,
    });

    // El de un cinturón superior no puede marcarse.
    expect((await alumno.post(`/contents/${enAmarillo.datos.id}/view`)).estado).toBe(403);

    // Lo borrado deja de salir, y ya no cuenta.
    expect((await maestro.borrar(`/contents/${enBlanco.datos.id}`)).estado).toBe(200);
    expect((await alumno.get(contenidos)).datos.contenidos).toEqual([]);
    expect((await alumno.get('/progress/me')).datos[0].progresoContenido.total).toBe(0);
  });

  it('evaluación ponderada: auto-calificación MC + evidencia del maestro (RF-ACA-17..21)', async () => {
    const { como, gente, hapkido, blanco } = await enMarcha();
    const maestro = como(gente.maestro);
    const alumno = como(gente.alumno);

    // 2 preguntas MC (1 pt) + 1 evidencia (2 pt); MC pesa 60%.
    const crear = await maestro.post('/evaluations', {
      martialArtId: hapkido.id,
      gradeId: blanco.id,
      title: 'Examen cinturón Blanco',
      maxAttempts: 1,
      mcWeight: 60,
      preguntas: [
        {
          type: 'opcion_multiple',
          prompt: '¿Qué significa Hapkido?',
          opciones: [
            { text: 'Camino de la energía coordinada', isCorrect: true },
            { text: 'Puño del sur', isCorrect: false },
          ],
        },
        {
          type: 'opcion_multiple',
          prompt: '¿Color del primer cinturón?',
          opciones: [
            { text: 'Negro', isCorrect: false },
            { text: 'Blanco', isCorrect: true },
          ],
        },
        { type: 'evidencia', prompt: 'Sube un video de tus caídas básicas.', points: 2 },
      ],
    });
    expect(crear.estado).toBe(201);
    const evaluacion = crear.datos;

    // El estudiante no ve cuál opción es correcta.
    const detalle = await alumno.get(`/evaluations/${evaluacion.id}`);
    expect(detalle.estado).toBe(200);
    for (const p of detalle.datos.preguntas) {
      for (const o of p.opciones) expect(o.isCorrect).toBeNull();
    }

    // Rinde: 1 correcta + 1 incorrecta + evidencia → MC 50, ENVIADO.
    const [primera, segunda, evidencia] = evaluacion.preguntas;
    const opcion = (pregunta: typeof primera, correcta: boolean) =>
      pregunta.opciones.find((o: { isCorrect: boolean }) => o.isCorrect === correcta).id;
    const intentos = `/evaluations/${evaluacion.id}/attempts`;
    const rendir = await alumno.post(intentos, {
      respuestas: [
        { questionId: primera.id, selectedOptionId: opcion(primera, true) },
        { questionId: segunda.id, selectedOptionId: opcion(segunda, false) },
        { questionId: evidencia.id, evidenceUrl: 'https://youtu.be/mi-video' },
      ],
    });
    expect(rendir.estado).toBe(201);
    const intento = rendir.datos;
    expect(intento.status).toBe('ENVIADO');
    expect(parseFloat(intento.mcScore)).toBe(50);

    // Sin intentos restantes (maxAttempts=1).
    expect((await alumno.post(intentos, { respuestas: [] })).estado).toBe(403);

    // El maestro revisa la evidencia: 1.5/2 (75%) → final 0.6·50 + 0.4·75 = 60.
    const revision = await maestro.get(`/attempts/${intento.id}`);
    const porRevisar = revision.datos.respuestas.find(
      (r: { evidenceUrl?: string }) => r.evidenceUrl,
    );
    const calificar = await maestro.post(`/attempts/${intento.id}/grade`, {
      calificaciones: [
        { answerId: porRevisar.id, score: 1.5, feedback: 'Buen control, mejora la caída lateral.' },
      ],
    });
    expect(calificar.estado).toBe(200);
    expect(calificar.datos.status).toBe('CALIFICADO');
    expect(parseFloat(calificar.datos.evidenceScore)).toBe(75);
    expect(parseFloat(calificar.datos.finalScore)).toBe(60);

    // El estudiante ve su mejor nota en la lista.
    const lista = await alumno.get(`/evaluations?martialArtId=${hapkido.id}`);
    expect(lista.datos).toMatchObject([{ mejorNota: 60, puedeIntentar: false }]);
  });

  it('un alumno no asciende a nadie, y su resumen lo ve él y quien enseña (RF-ACA-04/23)', async () => {
    const { como, gente, hapkido, matricula, condor } = await enMarcha();
    const avanzar = `/enrollments/${matricula.id}/advance`;
    const amarillo = { toGradeId: hapkido.grados[1].id };
    expect((await como(gente.alumno).post(avanzar, amarillo)).estado).toBe(403);
    expect((await como(gente.maestro).post(avanzar, amarillo)).estado).toBe(201);

    const resumen = `/users/${gente.alumno.id}/academy-summary`;
    const suyo = await como(gente.alumno).get(resumen);
    expect(suyo.datos.artes).toMatchObject([
      {
        arteMarcial: 'Hapkido',
        cinturonActual: 'Amarillo',
        ultimoAvanceDeGrado: expect.any(String),
      },
    ]);
    expect((await como(gente.maestro).get(resumen)).datos).toEqual(suyo.datos);

    // Un compañero, no.
    condor.gente.set(gente.alumnoSur, { role: 'student', gestiona: false });
    expect((await como(gente.alumnoSur, { club: condor }).get(resumen)).estado).toBe(403);
  });
});
