import { describe, expect, it } from 'vitest';
import { enMarcha, montar, type Club } from './pruebas/academia';

// De dónde sale lo que Academy sabe de un club: del portal, cada vez que
// alguien entra (`lib/clubes.ts`, `lib/copiar-club.ts`, `plugins/auth.ts`).
describe('entrar a un club', () => {
  it('abre el del pase, y trae de una vez sus artes, su gente y qué entrena cada quien', async () => {
    const { como, gente, condor } = await enMarcha();
    const yo = await como(gente.alumno).get('/me');
    expect(yo.datos).toMatchObject({
      club: { id: condor.id, name: 'Academia Cóndor' },
      rol: 'student',
      puedeAscender: false,
      // Con un solo arte en el club no hace falta decir cuál entrena.
      matriculas: [{ arteNombre: 'Hapkido', cinturon: null, grado: null }],
    });
    const personas = await como(gente.dueno).get('/admin/users');
    expect(personas.datos.map((p: { fullName: string }) => p.fullName)).toEqual([
      'Alumno Cóndor',
      'Dueño Cóndor',
      'Maestro Cóndor',
    ]);
  });

  it('quien está en dos clubes es lo que sea en cada uno', async () => {
    const { como, gente, condor, sur } = await enMarcha();
    sur.gente.set(gente.alumno, { role: 'admin', gestiona: true });

    const enCondor = await como(gente.alumno, { club: condor }).get('/me');
    expect(enCondor.datos.rol).toBe('student');
    // El otro sale con su nombre aunque nadie lo haya abierto todavía.
    expect(enCondor.datos.clubes).toEqual([
      { id: condor.id, name: 'Academia Cóndor' },
      { id: sur.id, name: 'Dojang Sur' },
    ]);
    const enSur = await como(gente.alumno, { club: sur }).get('/me');
    expect(enSur.datos).toMatchObject({ rol: 'admin', club: { name: 'Dojang Sur' } });
    expect((await como(gente.alumno, { club: condor }).get('/admin/users')).estado).toBe(403);
    expect((await como(gente.alumno, { club: sur }).get('/admin/users')).estado).toBe(200);
  });

  it('un club que no es suyo no se abre, ni existe para él', async () => {
    const { como, gente, sur } = await enMarcha();
    const ajeno = await como(gente.dueno, { club: sur }).get('/me');
    expect(ajeno.estado).toBe(403);
    expect(ajeno.datos.code).toBe('CLUB_AJENO');
  });

  it('si el principal ya no le abre, entra al siguiente; pedido, dice que no', async () => {
    const { app, cabeceras, gente, condor, sur, portal } = await enMarcha();
    sur.gente.set(gente.alumno, { role: 'student', gestiona: false });
    const abre = async (club?: Club) => {
      // El principal va de último en el pase, y aun así es el primero que se abre.
      const headers = cabeceras(gente.alumno, {
        club,
        org_id: sur.id,
        academy_clubs: [condor, sur].map(({ id, name }) => ({ id, name })),
      });
      const res = await app.inject({ method: 'GET', url: '/me', headers });
      return res.json().club?.name ?? res.json().code;
    };
    expect(await abre()).toBe('Dojang Sur');

    portal.clubes.splice(portal.clubes.indexOf(sur), 1); // lo desactivan en el portal
    app.clubes.olvidar(sur.id);
    expect(await abre()).toBe('Academia Cóndor');
    expect(await abre(sur)).toBe('CLUB_AJENO');
  });

  it('si no abre ninguno, vale lo que diga el principal', async () => {
    const { app, cabeceras, gente, condor, sur } = await enMarcha();
    sur.gente.set(gente.alumno, { role: 'student', gestiona: false });
    const headers = cabeceras(gente.alumno);
    await cierra(condor);
    sur.gente.delete(gente.alumno);
    const res = await app.inject({ method: 'GET', url: '/me', headers });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'SUSPENDIDO', club: 'Academia Cóndor' });

    async function cierra(club: Club) {
      const [url, payload] = [`/admin/users/${gente.alumno.id}`, { suspended: true }];
      await app.inject({ method: 'PATCH', url, payload, headers: cabeceras(gente.dueno, { club }) });
    }
  });

  it('sin papel en ningún club, lo dice en vez de enseñar una pantalla vacía', async () => {
    const { como, gente, condor } = await enMarcha();
    condor.gente.delete(gente.alumno);
    const nadie = await como(gente.alumno).get('/me');
    expect(nadie.estado).toBe(403);
    expect(nadie.datos.code).toBe('SIN_CLUB');
  });

  it('el super admin, antes de que entre nadie, sabe que aún no hay clubes', async () => {
    const { como, gente } = await montar();
    expect((await como(gente.superAdmin).get('/me')).datos.code).toBe('SIN_CLUBES');
  });

  it('el super admin entra a cualquiera, como quien lo administra', async () => {
    const { como, gente, sur } = await enMarcha();
    const soporte = await como(gente.superAdmin, { club: sur, app_scopes: [] }).get('/me');
    expect(soporte.datos).toMatchObject({ rol: 'admin', club: { name: 'Dojang Sur' } });
    // Sin pedir ninguno, el primero que haya. Y puede pasar a cualquiera.
    const yo = (await como(gente.superAdmin).get('/me')).datos;
    expect(yo.club.name).toBe('Academia Cóndor');
    expect(yo.clubes.map((c: { name: string }) => c.name)).toEqual([
      'Academia Cóndor',
      'Dojang Sur',
    ]);
  });

  it('el super admin tampoco se queda en la puerta si cierran el primero', async () => {
    const { app, como, gente, condor, sur, portal } = await enMarcha();
    await como(gente.duenoSur, { club: sur }).get('/me');
    portal.clubes.splice(portal.clubes.indexOf(condor), 1);
    app.clubes.olvidar(condor.id);
    expect((await como(gente.superAdmin).get('/me')).datos.club.name).toBe('Dojang Sur');
  });
});

describe('lo que cambia en el portal', () => {
  it('a quien le quitan el papel deja de ser maestro aunque su pase lo diga', async () => {
    const { como, cabeceras, gente, condor, app, hapkido } = await enMarcha();
    const conSuPase = cabeceras(gente.maestro);
    condor.gente.set(gente.maestro, { role: 'student', gestiona: false });
    app.clubes.olvidar(condor.id);
    const publicar = await app.inject({
      method: 'POST',
      url: '/contents',
      headers: conSuPase,
      payload: { martialArtId: hapkido.id, gradeId: null, title: 'x', type: 'texto', body: 'x' },
    });
    expect(publicar.statusCode).toBe(403);
    expect((await como(gente.maestro).get('/me')).datos.rol).toBe('student');
  });

  it('quien sale del club deja de salir en él, y su historia se guarda', async () => {
    const { como, cabeceras, gente, condor, app, hapkido, matricula } = await enMarcha();
    const verde = hapkido.grados[2].id;
    await como(gente.maestro).post(`/enrollments/${matricula.id}/advance`, { toGradeId: verde });
    const conSuPase = cabeceras(gente.alumno);
    condor.gente.delete(gente.alumno);
    app.clubes.olvidar(condor.id);

    expect((await como(gente.dueno).get('/admin/users')).datos).toHaveLength(2);
    const estudiantes = `/progress/students?martialArtId=${hapkido.id}`;
    expect((await como(gente.maestro).get(estudiantes)).datos).toEqual([]);
    const fuera = await app.inject({ method: 'GET', url: '/me', headers: conSuPase });
    expect(fuera.statusCode).toBe(403);
    expect(fuera.json().code).toBe('CLUB_AJENO');

    // Vuelve al club: con su cinturón y su ascenso.
    condor.gente.set(gente.alumno, { role: 'student', gestiona: false });
    app.clubes.olvidar(condor.id);
    const [suyo] = (await como(gente.alumno).get('/progress/me')).datos;
    expect(suyo).toMatchObject({ cinturon: 'Verde', historial: [{ toGradeName: 'Verde' }] });
  });

  it('una sesión cerrada en el portal no entra aquí, y no saca a la otra', async () => {
    const { como, gente, portal } = await enMarcha();
    const celular = como(gente.alumno, { sesion: 'celular' });
    const equipo = como(gente.alumno, { sesion: 'equipo' });
    expect((await celular.get('/me')).estado).toBe(200);
    portal.cerradas.add('equipo');
    const cerrada = await equipo.get('/me');
    expect(cerrada.estado).toBe(401);
    expect(cerrada.datos.error).toMatch(/cerraste la sesión/i);
    expect((await celular.get('/me')).estado).toBe(200);
  });

  it('con el portal caído se trabaja con lo último que se supo', async () => {
    const { como, gente, portal, condor, sur, app } = await enMarcha();
    portal.caido = true;
    app.clubes.olvidar(condor.id);
    expect((await como(gente.maestro).get('/me')).datos.rol).toBe('teacher');
    // De un club que nunca se ha abierto no se sabe nada: se dice, sin inventar.
    expect((await como(gente.duenoSur, { club: sur }).get('/me')).estado).toBe(503);
  });

  it('que falle al preguntar por un club no deja a los demás con lo de antes', async () => {
    const { app, como, gente, portal, condor, sur } = await enMarcha();
    expect((await como(gente.maestroSur).get('/me')).datos.rol).toBe('teacher');
    portal.caido = condor;
    app.clubes.olvidar(condor.id);
    expect((await como(gente.maestro).get('/me')).estado).toBe(200);
    sur.gente.set(gente.maestroSur, { role: 'admin', gestiona: true });
    app.clubes.olvidar(sur.id);
    expect((await como(gente.maestroSur).get('/me')).datos.rol).toBe('admin');
  });

  it('un dato nuevo en la respuesta del portal no le cierra Academy a nadie', async () => {
    const { como, gente, portal, sur } = await montar();
    const deVerdad = portal.club.bind(portal);
    portal.club = async (...pide) => {
      const datos = await deVerdad(...pide);
      const nuevo = <T>(fila: T) => ({ ...fila, nuevo: 'x' });
      return {
        ...nuevo(datos),
        club: nuevo(datos.club),
        people: datos.people.map(nuevo),
        arts: datos.arts.map((a) => ({
          ...nuevo(a),
          list: a.list && { ...nuevo(a.list), grades: a.list.grades.map(nuevo) },
        })),
      };
    };
    const yo = await como(gente.duenoSur, { club: sur }).get('/me');
    expect(yo.estado).toBe(200);
    expect(yo.datos.club).toEqual({ id: sur.id, name: 'Dojang Sur', logoUrl: null });
  });

  it('un fallo nuestro no enseña lo que se estaba guardando', async () => {
    const { como, gente, condor, app } = await enMarcha();
    // Un papel que la base no admite: el error trae el correo y el nombre de todos.
    condor.gente.set(gente.alumno, { role: 'maestro' as never, gestiona: false });
    app.clubes.olvidar(condor.id);
    const fallo = await como(gente.dueno).get('/me');
    expect(fallo.estado).toBe(500);
    expect(fallo.datos).toEqual({
      error: 'Algo falló en Academy. Inténtalo de nuevo en un momento.',
    });
  });

  it('no se le pregunta al portal en cada petición', async () => {
    const { como, gente, portal } = await enMarcha();
    await como(gente.maestro).get('/me');
    const antes = portal.consultas;
    for (let i = 0; i < 5; i++) await como(gente.maestro).get('/dashboard');
    expect(portal.consultas).toBe(antes);
  });
});

describe('suspender', () => {
  it('cierra Academy en ese club y en ningún otro', async () => {
    const { como, gente, condor, sur } = await enMarcha();
    sur.gente.set(gente.alumno, { role: 'student', gestiona: false });
    const suspender = (suspended: boolean) =>
      como(gente.dueno).patch(`/admin/users/${gente.alumno.id}`, { suspended });
    expect((await suspender(true)).estado).toBe(200);
    const fuera = await como(gente.alumno, { club: condor }).get('/me');
    expect(fuera.estado).toBe(403);
    expect(fuera.datos).toMatchObject({ code: 'SUSPENDIDO', club: condor.name });
    // Sin elegir club tampoco se queda en la puerta: entra al otro.
    expect((await como(gente.alumno).get('/me')).datos.club.id).toBe(sur.id);
    expect((await suspender(false)).estado).toBe(200);
    expect((await como(gente.alumno, { club: condor }).get('/me')).estado).toBe(200);
  });

  it('no vale para quien administra el club, que no podría volver a entrar', async () => {
    const { como, gente } = await enMarcha();
    const respuesta = await como(gente.dueno).patch(`/admin/users/${gente.dueno.id}`, {
      suspended: true,
    });
    expect(respuesta.estado).toBe(422);
  });
});
