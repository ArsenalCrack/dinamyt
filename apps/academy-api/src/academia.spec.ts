import { describe, expect, it } from 'vitest';
import { enMarcha, formulario, VIDEO } from './pruebas/academia';
import type { FigurasClient } from './lib/figuras-client';
import { _resetVentanaIngresos } from './lib/activity';

// Notificaciones, anuncios, tablero, fecha límite de tareas, bitácora y el
// módulo de figuras (con el microservicio SIMULADO).
type ConTipo = { type: string };

describe('academy-api — académico + figuras', () => {
  const figurasClient: FigurasClient = {
    extract: async () => ({ detectionRate: 93.5 }),
    compare: async () => ({
      overallScore: 78.25,
      qualityLabel: 'Bueno',
      detectionRate: 91.2,
      joints: { codo_derecho: { score: 0.8, avgDiff: 14.2, quality: 'Bueno' } },
      corrections: [
        {
          joint: 'codo_derecho',
          jointLabel: 'Codo derecho',
          message: 'Extiende más el codo derecho.',
          avgDiff: 14.2,
          momentos: [
            { time: 94, label: '01:34', image: 'figuras/resultados/x/corr_0.png', maxDiff: 38 },
          ],
        },
      ],
      reportImg: 'figuras/resultados/x/reporte.png',
      annotatedVideo: 'figuras/resultados/x/anotado.mp4',
    }),
  };

  /** Una tarea de una sola evidencia, para el cinturón blanco. */
  const tarea = (
    { hapkido, blanco }: Awaited<ReturnType<typeof enMarcha>>,
    title: string,
    dueAt?: Date,
  ) => ({
    martialArtId: hapkido.id,
    gradeId: blanco.id,
    title,
    kind: 'tarea',
    dueAt: dueAt?.toISOString(),
    preguntas: [{ type: 'evidencia', prompt: 'Sube tu video.', points: 2 }],
  });

  it('tarea con fecha límite + notificación + tablero del alumno y del maestro', async () => {
    const todo = await enMarcha();
    const maestro = todo.como(todo.gente.maestro);
    const alumno = todo.como(todo.gente.alumno);

    const maniana = new Date(Date.now() + 24 * 3600 * 1000);
    const crear = await maestro.post('/evaluations', tarea(todo, 'Video de caídas', maniana));
    expect(crear.estado).toBe(201);
    expect(crear.datos.kind).toBe('tarea');

    // El alumno recibió la notificación, con el club del que viene.
    const avisos = (await alumno.get('/notifications')).datos;
    expect(avisos.noLeidas).toBe(1);
    expect(avisos.notificaciones).toMatchObject([
      { type: 'tarea_nueva', clubId: todo.condor.id, clubName: 'Academia Cóndor' },
    ]);

    // Aparece en su bandeja de pendientes.
    const tablero = await alumno.get('/dashboard');
    expect(tablero.datos.pendientes).toMatchObject([
      { kind: 'tarea', arte: 'Hapkido', grado: 'Blanco' },
    ]);

    // Entrega → pasa a revisión y el maestro la ve en SU bandeja.
    await alumno.post(`/evaluations/${crear.datos.id}/attempts`, {
      respuestas: [
        { questionId: crear.datos.preguntas[0].id, evidenceUrl: 'https://youtu.be/x' },
      ],
    });
    expect((await maestro.get('/dashboard')).datos.porCalificar).toMatchObject([
      { estudiante: 'Alumno Cóndor' },
    ]);
    expect((await alumno.get('/dashboard')).datos).toMatchObject({
      pendientes: [],
      enRevision: [{ title: 'Video de caídas' }],
    });
    // Se enteran quien lo enseña y quien administra el club.
    for (const quien of [todo.gente.maestro, todo.gente.dueno])
      expect((await todo.como(quien).get('/notifications')).datos.notificaciones).toMatchObject([
        { type: 'por_revisar' },
      ]);

    // Marcar leídas deja el contador en 0.
    await alumno.post('/notifications/read', {});
    expect((await alumno.get('/notifications')).datos.noLeidas).toBe(0);
  });

  it('una tarea vencida no acepta entregas', async () => {
    const todo = await enMarcha();
    const ayer = new Date(Date.now() - 24 * 3600 * 1000);
    const crear = await todo
      .como(todo.gente.maestro)
      .post('/evaluations', tarea(todo, 'Vencida', ayer));
    const entrega = await todo
      .como(todo.gente.alumno)
      .post(`/evaluations/${crear.datos.id}/attempts`, { respuestas: [] });
    expect(entrega.estado).toBe(403);
    expect(entrega.datos.error).toMatch(/límite/);
  });

  it('anuncio del maestro → visible y notificado a los alumnos', async () => {
    const { como, gente, hapkido } = await enMarcha();
    const alumno = como(gente.alumno);
    const crear = await como(gente.maestro).post('/announcements', {
      martialArtId: hapkido.id,
      gradeId: null,
      title: 'Examen el sábado',
      body: 'Traer dobok.',
    });
    expect(crear.estado).toBe(201);
    expect((await alumno.get(`/announcements?martialArtId=${hapkido.id}`)).datos).toHaveLength(1);
    expect((await alumno.get('/dashboard')).datos.anuncios).toMatchObject([
      { title: 'Examen el sábado', arte: 'Hapkido' },
    ]);
    expect((await alumno.get('/notifications')).datos.notificaciones).toMatchObject([
      { type: 'anuncio' },
    ]);
  });

  it('historial del maestro: ingreso, contenido visto y entrega quedan en la bitácora', async () => {
    _resetVentanaIngresos(); // la ventana de sesión es global al proceso
    const todo = await enMarcha();
    const { hapkido, blanco } = todo;
    const maestro = todo.como(todo.gente.maestro);
    const alumno = todo.como(todo.gente.alumno);

    const unidad = await maestro.post('/contents', {
      martialArtId: hapkido.id,
      gradeId: blanco.id,
      title: 'Saludo tradicional',
      type: 'texto',
      body: 'Kyong-rye.',
    });
    const { datos: evaluacion } = await maestro.post('/evaluations', tarea(todo, 'Del saludo'));

    // El alumno ve la unidad DOS veces y entrega.
    await alumno.post(`/contents/${unidad.datos.id}/view`);
    await alumno.post(`/contents/${unidad.datos.id}/view`);
    await alumno.post(`/evaluations/${evaluacion.id}/attempts`, {
      respuestas: [{ questionId: evaluacion.preguntas[0].id, evidenceUrl: 'https://youtu.be/x' }],
    });

    const historial = `/historial?martialArtId=${hapkido.id}`;
    const res = await maestro.get(historial);
    expect(res.estado).toBe(200);
    const eventos = res.datos as { type: string; detail: string; fullName: string | null }[];
    // La vista repetida NO duplica el evento.
    expect(eventos.filter((e) => e.type === 'contenido_visto')).toHaveLength(1);
    expect(eventos.find((e) => e.type === 'entrega')!.detail).toContain('Del saludo');
    expect(eventos.find((e) => e.type === 'ingreso')!.fullName).toBe('Alumno Cóndor');

    // Filtro por tipo.
    const soloEntregas = (await maestro.get(`${historial}&type=entrega`)).datos;
    expect(soloEntregas.map((e: ConTipo) => e.type)).toEqual(['entrega']);

    // El alumno NO puede ver el historial.
    expect((await alumno.get(historial)).estado).toBe(403);
  });

  it('figuras: referencia del maestro → intento del alumno → resultado con momentos', async () => {
    const { app, como, gente, maestro, alumno, hapkido, blanco } = await enMarcha({
      figurasClient,
    });
    const subir = async (
      headers: Record<string, string>,
      url: string,
      campos: Record<string, string> = {},
      archivo = VIDEO,
    ) => {
      const cuerpo = formulario(campos, archivo);
      const res = await app.inject({
        method: 'POST',
        url,
        payload: cuerpo.payload,
        headers: { ...headers, ...cuerpo.headers },
      });
      return { estado: res.statusCode, datos: res.json() };
    };

    const referencia = await subir(maestro, '/figuras/references', {
      martialArtId: hapkido.id,
      gradeId: blanco.id,
      name: 'Figura 1 — Cóndor',
    });
    expect(referencia.estado).toBe(201);
    expect(parseFloat(referencia.datos.detectionRate)).toBe(93.5);

    // El alumno la ve (su cinturón es el primero) y sube su intento.
    const catalogo = await como(gente.alumno).get(
      `/figuras/references?martialArtId=${hapkido.id}`,
    );
    expect(catalogo.datos).toHaveLength(1);
    const intentos = `/figuras/references/${referencia.datos.id}/attempts`;
    const intentar = await subir(alumno, intentos);
    expect(intentar.estado).toBe(201);

    // El análisis (simulado) corre en segundo plano: esperar a que complete.
    let resultado;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 50));
      resultado = (await como(gente.alumno).get(`/figuras/attempts/${intentar.datos.id}`)).datos;
      if (resultado.status !== 'PROCESANDO') break;
    }
    expect(resultado.status).toBe('COMPLETADO');
    expect(parseFloat(resultado.score)).toBe(78.25);
    expect(resultado.resultJson.corrections[0].momentos[0].label).toBe('01:34');
    const avisos = (await como(gente.alumno).get('/notifications')).datos.notificaciones;
    expect(avisos.map((n: ConTipo) => n.type)).toContain('figura_lista');

    // ── Seguridad de subidas ──
    // 1) Un ejecutable renombrado a .mp4 (firma MZ) se rechaza por su contenido.
    const conFirmaFalsa = await subir(alumno, intentos, {}, {
      nombre: 'virus.mp4',
      contenido: 'MZ programa-malicioso',
    });
    expect(conFirmaFalsa.estado).toBe(422);
    expect(conFirmaFalsa.datos.error).toMatch(/seguridad/);

    // 2) Una extensión fuera de las permitidas (.svg puede llevar scripts) se rechaza.
    const extProhibida = await subir(alumno, '/uploads/evidencia', {}, {
      nombre: 'imagen.svg',
      contenido: '<svg onload="alert(1)"/>',
    });
    expect(extProhibida.estado).toBe(422);

    // 3) Una evidencia PDF legítima (firma %PDF) sí entra y devuelve su ruta.
    const pdfOk = await subir(alumno, '/uploads/evidencia', {}, {
      nombre: 'tarea.pdf',
      contenido: '%PDF-1.4 contenido de prueba',
    });
    expect(pdfOk.estado).toBe(201);
    expect(pdfOk.datos.url).toMatch(/^evidencias\//);
  });
});
