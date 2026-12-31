import { describe, expect, it, vi } from 'vitest';
import { PortalNoResponde } from './lib/portal';
import { enMarcha, formulario, lista, montar, uuid, VIDEO } from './pruebas/academia';

// Las artes y los cinturones son del portal: qué pasa aquí cuando el club
// cambia de lista, y cómo llega allí un ascenso dado en Academy.
describe('las listas de cinturones', () => {
  it('al cambiar de lista, lo que se llama igual pasa solo y el resto espera al maestro', async () => {
    const { como, gente, condor, app, hapkido, matricula } = await enMarcha();
    const [blanco, amarillo, verde] = hapkido.grados;
    const maestro = como(gente.maestro);
    await maestro.post(`/enrollments/${matricula.id}/advance`, { toGradeId: amarillo.id });
    for (const [title, gradeId] of [
      ['Para todos', null],
      ['De blanco', blanco.id],
      ['De verde', verde.id],
    ]) {
      const unidad = { martialArtId: hapkido.id, gradeId, title, type: 'texto', body: 'x' };
      expect((await maestro.post('/contents', unidad)).estado).toBe(201);
    }

    // El club copia la lista y la cambia: sus cinturones estrenan id, y verde ya no está.
    condor.arts[0].list = lista('e1', 'Blanco', 'Amarillo', 'Azul');
    app.clubes.olvidar(condor.id);

    const contenidos = `/contents?martialArtId=${hapkido.id}`;
    const deMaestro = (await maestro.get(contenidos)).datos.contenidos;
    const deQue = Object.fromEntries(
      deMaestro.map((c: { title: string; gradeId: string; gradoNombre: string }) => [
        c.title,
        [c.gradeId, c.gradoNombre],
      ]),
    );
    expect(deQue).toEqual({
      'Para todos': [null, null],
      'De blanco': [uuid('e101'), 'Blanco'],
      'De verde': [verde.id, 'Verde'],
    });

    // El alumno conserva su cinturón, con el id de la lista nueva.
    const suyo = (await como(gente.alumno).get('/me')).datos.matriculas[0];
    expect(suyo).toMatchObject({ cinturon: 'Amarillo', grado: { id: uuid('e102') } });
    const titulos = async () =>
      (await como(gente.alumno).get(contenidos)).datos.contenidos.map(
        (c: { title: string }) => c.title,
      );
    expect(await titulos()).toEqual(['Para todos', 'De blanco']);

    // El maestro lo ubica, y el alumno ya lo ve.
    const deVerde = deMaestro.find((c: { title: string }) => c.title === 'De verde');
    expect(
      (await maestro.patch(`/contents/${deVerde.id}`, { gradeId: verde.id })).estado,
    ).toBe(422);
    expect(
      (await maestro.patch(`/contents/${deVerde.id}`, { gradeId: uuid('e102') })).estado,
    ).toBe(200);
    expect(await titulos()).toEqual(['Para todos', 'De blanco', 'De verde']);
  });

  it('un cinturón que la lista del club no trae se enseña igual, y empieza por el primero', async () => {
    const { como, gente, condor, app, hapkido } = await enMarcha();
    gente.alumno.belts = [{ art: 'hapkido', gradeId: uuid('9999'), name: 'Rojo de su club anterior' }];
    app.clubes.olvidar(condor.id);
    const contenidos = await como(gente.alumno).get(`/contents?martialArtId=${hapkido.id}`);
    expect(contenidos.datos).toMatchObject({
      cinturon: 'Rojo de su club anterior',
      gradoActual: null,
      gradosAccesibles: [{ name: 'Blanco' }],
    });
  });

  it('un arte sin cinturones se enseña entera a quien la entrena', async () => {
    const { como, gente, condor, app, hapkido } = await enMarcha();
    condor.arts[0].list = null;
    app.clubes.olvidar(condor.id);
    const unidad = { martialArtId: hapkido.id, title: 'Rodar', type: 'texto', body: 'x' };
    expect(
      (await como(gente.maestro).post('/contents', { ...unidad, gradeId: null })).estado,
    ).toBe(201);
    const { datos } = await como(gente.alumno).get(`/contents?martialArtId=${hapkido.id}`);
    expect(datos.gradosAccesibles).toEqual([]);
    expect(datos.contenidos).toHaveLength(1);
  });

  it('un arte que el club deja de enseñar se guarda, y vuelve con lo suyo', async () => {
    const { como, gente, condor, app, hapkido } = await enMarcha();
    const unidad = { martialArtId: hapkido.id, gradeId: null, title: 'x', type: 'texto', body: 'x' };
    await como(gente.maestro).post('/contents', unidad);
    const contenidos = `/contents?martialArtId=${hapkido.id}`;

    const [arte] = condor.arts.splice(0, 1);
    app.clubes.olvidar(condor.id);
    expect((await como(gente.maestro).get('/martial-arts')).datos).toEqual([]);
    expect((await como(gente.maestro).get(contenidos)).estado).toBe(403);

    condor.arts.push(arte);
    app.clubes.olvidar(condor.id);
    expect((await como(gente.maestro).get(contenidos)).datos.contenidos).toHaveLength(1);
  });
});

describe('un club con dos artes', () => {
  async function conDosArtes(deps?: Parameters<typeof montar>[0]) {
    const todo = await montar(deps);
    const { como, gente } = todo;
    const artes = (await como(gente.duenoSur).get('/martial-arts')).datos;
    return { ...todo, hapkido: artes[0], taekwondo: artes[1] };
  }

  it('cada maestro da las suyas; sin elegir ninguna, todas', async () => {
    const { como, gente, hapkido, taekwondo } = await conDosArtes();
    const suyas = async () =>
      (await como(gente.maestroSur).get('/martial-arts')).datos.map(
        (a: { name: string }) => a.name,
      );
    expect(await suyas()).toEqual(['Hapkido', 'Taekwondo']);

    const artes = `/maestros/${gente.maestroSur.id}/artes`;
    const dueno = como(gente.duenoSur);
    expect((await dueno.put(artes, { artes: [] })).estado).toBe(422);
    expect((await dueno.put(artes, { artes: [uuid('1')] })).estado).toBe(422);
    expect((await dueno.put(artes, { artes: [taekwondo.id] })).estado).toBe(200);
    expect(await suyas()).toEqual(['Taekwondo']);
    expect((await dueno.get('/maestros')).datos).toMatchObject([
      { fullName: 'Maestro Sur', artes: [taekwondo.id] },
    ]);

    const unidad = { gradeId: null, title: 'x', type: 'texto', body: 'x' };
    const publicar = (arte: { id: string }) =>
      como(gente.maestroSur).post('/contents', { ...unidad, martialArtId: arte.id });
    expect((await publicar(taekwondo)).estado).toBe(201);
    expect((await publicar(hapkido)).estado).toBe(403);
    for (const ruta of ['/contents', '/evaluations', '/announcements', '/banco', '/historial'])
      expect(
        (await como(gente.maestroSur).get(`${ruta}?martialArtId=${hapkido.id}`)).estado,
      ).toBe(403);

    expect((await dueno.put(artes, { artes: null })).estado).toBe(200);
    expect(await suyas()).toEqual(['Hapkido', 'Taekwondo']);
  });

  it('lo publicado en una que no da no lo cambia ni lo borra; quien administra, sí', async () => {
    const { app, como, cabeceras, gente, hapkido, taekwondo } = await conDosArtes({
      figurasClient: {
        extract: async () => ({ detectionRate: 100 }),
        compare: () => new Promise(() => {}),
      },
    });
    const dueno = como(gente.duenoSur);
    await dueno.put(`/maestros/${gente.maestroSur.id}/artes`, { artes: [hapkido.id] });

    const title = 'De Taekwondo';
    const para = { martialArtId: taekwondo.id, gradeId: null, title };
    const preguntas = [{ type: 'evidencia', prompt: 'x' }];
    const publicar = async (ruta: string, cuerpo: object) =>
      (await dueno.post(ruta, { ...para, ...cuerpo })).datos.id;
    const unidad = await publicar('/contents', { type: 'texto', body: 'x' });
    const evaluacion = await publicar('/evaluations', { preguntas });
    const anuncio = await publicar('/announcements', {});
    const video = formulario({ martialArtId: taekwondo.id, gradeId: '', name: title }, VIDEO);
    const { id: figura } = (
      await app.inject({
        method: 'POST',
        url: '/figuras/references',
        payload: video.payload,
        headers: { ...cabeceras(gente.duenoSur), ...video.headers },
      })
    ).json();

    const loQueLeContesta = async (quien: ReturnType<typeof como>) =>
      Object.fromEntries(
        await Promise.all(
          Object.entries({
            contenido: () => quien.patch(`/contents/${unidad}`, { title }),
            evaluacion: () => quien.patch(`/evaluations/${evaluacion}`, { title }),
            entregas: () => quien.get(`/evaluations/${evaluacion}/attempts`),
            figura: () => quien.patch(`/figuras/references/${figura}`, { gradeId: null }),
          }).map(async ([que, pedir]) => [que, (await pedir()).estado]),
        ),
      );
    const alBorrar = async (quien: ReturnType<typeof como>) => ({
      contenido: (await quien.borrar(`/contents/${unidad}`)).estado,
      evaluacion: (await quien.borrar(`/evaluations/${evaluacion}`)).estado,
      anuncio: (await quien.borrar(`/announcements/${anuncio}`)).estado,
      figura: (await quien.borrar(`/figuras/references/${figura}`)).estado,
    });
    const todos = (estado: number, que: object) =>
      Object.fromEntries(Object.keys(que).map((k) => [k, estado]));

    const maestro = como(gente.maestroSur);
    const [toca, borra] = [await loQueLeContesta(maestro), await alBorrar(maestro)];
    expect(toca).toEqual(todos(403, toca));
    expect(borra).toEqual(todos(403, borra));
    expect(await loQueLeContesta(dueno)).toEqual(todos(200, toca));
    expect(await alBorrar(dueno)).toEqual(todos(200, borra));
  });

  it('si el club deja la única que daba un maestro, le quedan las demás', async () => {
    const { como, gente, condor, sur, app, taekwondo } = await conDosArtes();
    const dueno = como(gente.duenoSur);
    await dueno.put(`/maestros/${gente.maestroSur.id}/artes`, { artes: [taekwondo.id] });
    // Que la dé otro club no cuenta.
    condor.arts.push(sur.arts.pop()!);
    app.clubes.olvidar(condor.id);
    app.clubes.olvidar(sur.id);
    expect((await como(gente.dueno).get('/martial-arts')).datos).toHaveLength(2);
    expect((await como(gente.maestroSur).get('/martial-arts')).datos).toMatchObject([
      { name: 'Hapkido' },
    ]);
    expect((await dueno.get('/maestros')).datos).toMatchObject([{ artes: null }]);
  });

  it('un cinturón de otra arte no sirve para publicar en esta', async () => {
    const { como, gente, hapkido, taekwondo } = await conDosArtes();
    const deTaekwondo = { martialArtId: taekwondo.id, gradeId: hapkido.grados[0].id };
    const maestro = como(gente.maestroSur);
    const preguntas = [{ type: 'evidencia', prompt: 'x' }];
    for (const [ruta, cuerpo] of [
      ['/contents', { title: 'x', type: 'texto', body: 'x' }],
      ['/evaluations', { title: 'x', preguntas }],
      ['/announcements', { title: 'x' }],
    ] as const)
      expect((await maestro.post(ruta, { ...deTaekwondo, ...cuerpo })).estado).toBe(422);
  });

  it('quien no tiene arte no ve nada hasta que se la ponen, y se le pone en el portal', async () => {
    const { como, gente, taekwondo, hapkido } = await conDosArtes();
    gente.alumnoSur.belts = [];
    const alumna = como(gente.alumnoSur);
    expect((await alumna.get('/dashboard')).datos.sinArte).toBe(true);
    expect((await alumna.get('/martial-arts')).datos).toEqual([]);
    const dueno = como(gente.duenoSur);
    expect((await dueno.get('/dashboard')).datos.alumnosSinArte).toBe(1);

    const candidatos = `/enrollments/candidatos?martialArtId=${taekwondo.id}`;
    expect((await dueno.get(candidatos)).datos).toMatchObject([
      { fullName: 'Alumna Sur', entrena: [] },
    ]);
    const matricula = { martialArtId: taekwondo.id, studentUserId: gente.alumnoSur.id };
    // Quien no gestiona el club en el portal no puede.
    expect((await como(gente.maestroSur).post('/enrollments', matricula)).estado).toBe(403);
    expect((await dueno.post('/enrollments', matricula)).estado).toBe(201);

    expect(gente.alumnoSur.belts).toEqual([{ art: 'taekwondo', gradeId: null, name: null }]);
    expect((await dueno.get(candidatos)).datos).toEqual([]);
    const paraHapkido = await dueno.get(`/enrollments/candidatos?martialArtId=${hapkido.id}`);
    expect(paraHapkido.datos).toMatchObject([{ entrena: ['Taekwondo'] }]);
    expect((await alumna.get('/me')).datos.matriculas).toMatchObject([
      { arteNombre: 'Taekwondo' },
    ]);
    // Y de las dos del club, abre solo la suya.
    expect((await alumna.get('/martial-arts')).datos).toMatchObject([{ id: taekwondo.id }]);
  });
});

describe('ascender', () => {
  /** El primer club, con lo que hace falta para ascender y ver qué quedó. */
  async function porAscender() {
    const todo = await enMarcha();
    const { como, gente, hapkido, matricula } = todo;
    return {
      ...todo,
      ascender: (toGradeId: string = hapkido.grados[1].id) =>
        como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, { toGradeId }),
      loQueQuedo: async () => {
        const [{ cinturon, historial }] = (await como(gente.alumno).get('/progress/me')).datos;
        return {
          cinturon,
          historial: historial.map((h: { fromGradeName: string; toGradeName: string }) => [
            h.fromGradeName,
            h.toGradeName,
          ]),
        };
      },
    };
  }

  it('pone el cinturón en el portal y deja el ascenso escrito aquí', async () => {
    const { como, gente, portal, hapkido, matricula } = await enMarcha();
    const alPortal = vi.spyOn(portal, 'ponerCinturon');
    const [, amarillo] = hapkido.grados;
    const ascenso = await como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, {
      toGradeId: amarillo.id,
      notes: 'Examen aprobado.',
    });
    expect(ascenso.datos).toMatchObject({
      fromGradeName: null,
      toGradeName: 'Amarillo',
      approvedByName: 'Maestro Cóndor',
    });
    expect(gente.alumno.belts).toEqual([
      { art: 'hapkido', gradeId: amarillo.id, name: 'Amarillo' },
    ]);
    // El cinturón y nada más: «Entrena desde» es de cuando empezó.
    expect(alPortal.mock.calls.map(([cinturon]) => cinturon)).toEqual([
      { userId: gente.alumno.id, art: 'hapkido', gradeId: amarillo.id },
    ]);
    const [suyo] = (await como(gente.alumno).get('/progress/me')).datos;
    expect(suyo).toMatchObject({ cinturon: 'Amarillo', grado: { id: amarillo.id } });
  });

  it('si el portal dice que no, o no contesta, no hay ascenso', async () => {
    const { como, gente, condor, portal, hapkido, matricula } = await enMarcha();
    const ascender = () =>
      como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, {
        toGradeId: hapkido.grados[1].id,
      });
    portal.caido = true;
    expect((await ascender()).estado).toBe(503);
    portal.caido = false;
    condor.gente.set(gente.maestro, { role: 'teacher', gestiona: false });
    const no = await ascender();
    expect(no.estado).toBe(403);
    expect(no.datos.error).toBe('No gestionas ningún club de esa persona.');
    const [suyo] = (await como(gente.alumno).get('/progress/me')).datos;
    expect(suyo).toMatchObject({ cinturon: null, historial: [] });
  });

  it('ni el mismo, ni uno más bajo, ni uno de otra lista', async () => {
    const { como, gente, hapkido, matricula } = await enMarcha();
    const [blanco, amarillo] = hapkido.grados;
    const ascender = async (toGradeId?: string) =>
      (await como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, { toGradeId })).estado;
    expect(await ascender(amarillo.id)).toBe(201);
    expect(await ascender(amarillo.id)).toBe(409);
    expect(await ascender(blanco.id)).toBe(422);
    expect(await ascender(uuid('d102'))).toBe(422);
    expect(await ascender()).toBe(422);
  });

  it('dos clics seguidos son un solo ascenso', async () => {
    const { ascender, loQueQuedo } = await porAscender();
    const estados = (await Promise.all([ascender(), ascender()])).map((r) => r.estado);
    expect(estados.sort()).toEqual([201, 409]);
    expect((await loQueQuedo()).historial).toHaveLength(1);
  });

  it('si falla lo de aquí, no queda a medias y se puede repetir', async () => {
    const { db, ascender, loQueQuedo } = await porAscender();
    await ascender(uuid('9999')); // el maestro ya entró: lo próximo es el ascenso
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('se cayó la conexión'));
    expect((await ascender()).estado).toBe(500);
    expect((await ascender()).estado).toBe(201);
    expect(await loQueQuedo()).toEqual({ cinturon: 'Amarillo', historial: [[null, 'Amarillo']] });
  });

  it('si se pierde la respuesta del portal, al repetirlo queda escrito una vez', async () => {
    const { como, gente, portal, condor, app, ascender, loQueQuedo } = await porAscender();
    const deVerdad = portal.ponerCinturon.bind(portal);
    vi.spyOn(portal, 'ponerCinturon').mockImplementationOnce(async (...cinturon) => {
      await deVerdad(...cinturon);
      throw new PortalNoResponde();
    });
    expect((await ascender()).estado).toBe(503);
    // Alguien entra antes de que lo repita, y trae el cinturón ya puesto.
    app.clubes.olvidar(condor.id);
    await como(gente.dueno).get('/me');
    expect(await loQueQuedo()).toEqual({ cinturon: 'Amarillo', historial: [] });

    expect((await ascender()).estado).toBe(201);
    expect((await ascender()).estado).toBe(409);
    expect(await loQueQuedo()).toEqual({ cinturon: 'Amarillo', historial: [[null, 'Amarillo']] });
  });

  it('el que le pusieron en el portal se certifica desde el último que consta', async () => {
    const { como, gente, condor, app, hapkido, ascender, loQueQuedo } = await porAscender();
    await ascender();
    const verde = hapkido.grados[2];
    gente.alumno.belts = [{ art: 'hapkido', gradeId: verde.id, name: 'Verde' }];
    app.clubes.olvidar(condor.id);
    expect((await ascender(verde.id)).estado).toBe(201);
    expect(await loQueQuedo()).toEqual({
      cinturon: 'Verde',
      historial: [
        ['Amarillo', 'Verde'],
        [null, 'Amarillo'],
      ],
    });
    const bitacora = `/historial?martialArtId=${hapkido.id}&type=avance_grado`;
    expect(
      (await como(gente.maestro).get(bitacora)).datos.map((e: { detail: string }) => e.detail),
    ).toEqual(['Ascendió de Amarillo a Verde', 'Recibió el cinturón Amarillo']);
  });

  it('al cambiar de lista, el mismo cinturón no se certifica dos veces', async () => {
    const { condor, app, ascender } = await porAscender();
    expect((await ascender()).estado).toBe(201);
    condor.arts[0].list = lista('e1', 'Blanco', 'Amarillo', 'Azul');
    app.clubes.olvidar(condor.id);
    expect((await ascender(uuid('e102'))).estado).toBe(409);
  });

  it('a quien ya no entrena esa arte no se le asciende', async () => {
    const { gente, condor, app, ascender } = await porAscender();
    condor.gente.delete(gente.alumno);
    app.clubes.olvidar(condor.id);
    expect((await ascender()).estado).toBe(404);
  });

  it('el último ascenso sale con cada alumno: de él es el certificado', async () => {
    const { como, gente, hapkido, ascender } = await porAscender();
    const deEl = async () =>
      (await como(gente.maestro).get(`/progress/students?martialArtId=${hapkido.id}`)).datos[0]
        .ultimoAvance;
    expect(await deEl()).toBeNull();
    await ascender();
    const { id } = (await ascender(hapkido.grados[2].id)).datos;
    expect(await deEl()).toEqual({ id, fecha: expect.any(String) });
  });

  it('lo que se estaba trayendo del portal al ascender no devuelve el cinturón de antes', async () => {
    const { como, gente, portal, condor, app, hapkido, matricula } = await enMarcha();
    app.clubes.olvidar(condor.id);
    // El dueño entra y el portal tarda; mientras tanto, el maestro asciende.
    let soltar = () => {};
    const preguntado = new Promise<void>((yaPregunto) => {
      portal.antesDeContestar = () => {
        yaPregunto();
        return new Promise<void>((listo) => (soltar = listo));
      };
    });
    const entrando = como(gente.dueno).get('/me');
    await preguntado;
    portal.antesDeContestar = async () => undefined;
    const ascenso = await como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, {
      toGradeId: hapkido.grados[1].id,
    });
    expect(ascenso.estado).toBe(201);
    soltar();
    expect((await entrando).estado).toBe(200);
    portal.caido = true; // que nadie vuelva a copiar: lo que hay es lo que quedó
    app.clubes.olvidar(condor.id);
    const [suyo] = (await como(gente.alumno).get('/progress/me')).datos;
    expect(suyo.cinturon).toBe('Amarillo');
  });
});
