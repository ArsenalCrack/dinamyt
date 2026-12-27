import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { orgs, userBelts, users, type Arte, type Db } from '@dinamyt/membresias-db';
import { config } from './config';
import { asegurarFicha } from './lib/aprovisionar';
import { alDia } from './lib/cinturones';
import {
  arteDe,
  crearEscenario,
  gradoDe,
  ponerCinturon,
  type Escenario,
} from './testing/escenario';

/**
 * Las artes del club y el cinturón por arte: lo que manda el portal, lo que
 * edita el maestro y lo que enseñan las listas, las estadísticas y la sesión.
 */

const JWKS = 'https://id.ejemplo.invalid/auth/jwks';
const SECRETO = 'secreto-del-espejo-para-las-pruebas';
const ECO_ORG = '00000000-0000-4000-8000-0000000000bb';
const ECO_MAESTRO = '00000000-0000-4000-8000-0000000000cc';
const ECO_ALUMNO = '00000000-0000-4000-8000-0000000000aa';

const jwksOriginal = config.ecosystemJwksUrl;
const secretoOriginal = process.env.ECOSYSTEM_SYNC_SECRET;
let e: Escenario;

beforeEach(async () => {
  process.env.ECOSYSTEM_SYNC_SECRET = SECRETO;
  e = await crearEscenario();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  config.ecosystemJwksUrl = jwksOriginal;
  if (secretoOriginal === undefined) delete process.env.ECOSYSTEM_SYNC_SECRET;
  else process.env.ECOSYSTEM_SYNC_SECRET = secretoOriginal;
  await e.app.close();
});

/** El club, su maestro y su alumno, con su cuenta del portal. */
async function enlazar() {
  config.ecosystemJwksUrl = JWKS;
  await e.db.update(orgs).set({ ecoOrgId: ECO_ORG }).where(eq(orgs.id, e.orgId));
  await e.db.update(users).set({ ecoSub: ECO_MAESTRO }).where(eq(users.id, e.ids.owner));
  await e.db.update(users).set({ ecoSub: ECO_ALUMNO }).where(eq(users.id, e.ids.alumno));
}

const pedir = (
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  url: string,
  payload?: Record<string, unknown>,
  quien = e.ids.owner,
) => e.app.inject({ method, url, headers: e.auth(quien), payload });

const aviso = (ruta: string, payload: Record<string, unknown>) =>
  e.app.inject({
    method: 'POST',
    url: `/sync/${ruta}`,
    headers: { 'x-dinamyt-sync': SECRETO },
    payload,
  });

const ensena = (...arts: Arte[]) =>
  e.db.update(orgs).set({ arts }).where(eq(orgs.id, e.orgId));

const suyos = (userId: string) =>
  e.db
    .select({
      art: userBelts.art,
      gradeId: userBelts.gradeId,
      name: userBelts.name,
      sortOrder: userBelts.sortOrder,
      color: userBelts.color,
    })
    .from(userBelts)
    .where(eq(userBelts.userId, userId))
    .orderBy(userBelts.art);

/** La misma lista, copiada por el club: los grados estrenan id. */
const copiaDe = (slug: string, cambia: Partial<Record<string, string>> = {}): Arte => {
  const arte = arteDe(slug);
  return {
    ...arte,
    grades: arte.grades!.map((g, i) => ({
      ...g,
      id: `d0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      sortOrder: g.sortOrder + 1,
      color: cambia[g.name] ?? g.color,
    })),
  };
};

describe('dar de alta a un alumno desde aquí, con portal', () => {
  const alumno = {
    email: 'nuevo@club.com',
    fullName: 'Alumno Nuevo',
    phone: '3001234567',
    birthDate: '2015-05-05',
    trainsSince: '2024-02-01',
    belts: [{ art: 'taekwondo', gradeId: gradoDe('taekwondo', '8.º kup') }],
  };

  /** El portal contesta el alta; `antes` es lo que pasa mientras contesta. */
  function portal(antes?: () => Promise<unknown>) {
    const pedidas: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const cuerpo = JSON.parse(String(init.body));
      pedidas.push(cuerpo);
      await antes?.();
      return Response.json({
        ecoSub: '00000000-0000-4000-8000-0000000000dd',
        cuenta: 'nueva',
        invitacion: null,
        belts: [
          {
            art: 'taekwondo',
            gradeId: gradoDe('taekwondo', '8.º kup'),
            name: '8.º kup',
            sortOrder: 3,
            color: '#f5d020',
            secondaryColor: null,
            pattern: 'solid',
          },
        ],
        trainsSince: '2024-02-01',
      });
    });
    return pedidas;
  }

  beforeEach(async () => {
    await enlazar();
    await ensena(arteDe('taekwondo'));
  });

  it('el portal recibe sus cinturones y quién lo inscribe, con su cuenta de allí', async () => {
    const pedidas = portal();

    const r = await pedir('POST', '/users', alumno);

    expect(r.statusCode).toBe(201);
    expect(r.json().belts).toMatchObject([
      { art: 'taekwondo', name: '8.º kup', color: '#f5d020' },
    ]);
    expect(pedidas[0]).toMatchObject({
      belts: alumno.belts,
      trainsSince: '2024-02-01',
      // Con el id de aquí el portal rechaza el alta: esa cuenta allí no existe.
      invitadoPor: ECO_MAESTRO,
    });
  });

  it('si el aviso del portal llegó antes y ya creó la ficha, la completa', async () => {
    // El aviso entra por otra conexión mientras esta petición espera la
    // respuesta. Aquí se hace dentro de la misma transacción, que es la única
    // conexión que tiene la base de las pruebas.
    let peticion: { db: Db } | undefined;
    e.app.addHook('preHandler', async (req) => {
      peticion = req;
    });
    portal(() =>
      asegurarFicha(peticion!.db, {
        ecoSub: '00000000-0000-4000-8000-0000000000dd',
        clubId: e.orgId,
        email: alumno.email,
        fullName: alumno.fullName,
        role: 'student',
      }),
    );

    const r = await pedir('POST', '/users', alumno);

    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({
      phone: '3001234567',
      birthDate: '2015-05-05',
      belts: [{ art: 'taekwondo', name: '8.º kup' }],
    });
    const fichas = await e.db.select().from(users).where(eq(users.email, alumno.email));
    expect(fichas).toHaveLength(1);
  });

  it('y si llega después, la reconoce en vez de crear otra', async () => {
    portal();
    await pedir('POST', '/users', alumno);

    const r = await aviso('pertenencia', {
      ecoSub: '00000000-0000-4000-8000-0000000000dd',
      ecoOrgId: ECO_ORG,
      activo: true,
      email: alumno.email,
      role: 'student',
    });

    expect(r.json()).toMatchObject({ aplicado: true, creada: false });
    const [ficha] = await e.db.select().from(users).where(eq(users.email, alumno.email));
    expect(await suyos(ficha.id)).toMatchObject([{ name: '8.º kup' }]);
  });
});

describe('lo que manda el portal', () => {
  beforeEach(enlazar);

  it('las artes del club se reemplazan enteras, y viajan con la sesión', async () => {
    const r = await aviso('club', {
      ecoOrgId: ECO_ORG,
      arts: [arteDe('taekwondo'), { slug: 'judo', name: 'Judo', grades: null }],
    });
    expect(r.json()).toEqual({ encontrado: true, aplicados: ['arts'], rechazados: [] });

    const yo = await pedir('GET', '/auth/me');
    expect(yo.json().club.arts.map((a: Arte) => [a.slug, a.grades?.length ?? null])).toEqual([
      ['taekwondo', 22],
      ['judo', null],
    ]);
  });

  it('unas artes mal formadas no tocan las que había, ni tumban lo demás', async () => {
    const mala = { ...arteDe('taekwondo'), grades: [{ name: 'sin color' }] };
    const r = await aviso('club', { ecoOrgId: ECO_ORG, city: 'Cali', arts: [mala] });
    expect(r.json()).toMatchObject({ aplicados: ['city'], rechazados: [{ campo: 'arts' }] });

    const plan = await aviso('plan', { ecoOrgId: ECO_ORG, alDia: true, arts: 'hapkido' });
    expect(plan.json()).toMatchObject({ encontrado: true, bloqueado: false });

    const [club] = await e.db.select().from(orgs).where(eq(orgs.id, e.orgId));
    expect(club.arts.map((a) => a.slug)).toEqual(['hapkido']);
  });

  it('un club nace con sus artes, y el aviso de cada mañana las repone', async () => {
    const nuevo = '00000000-0000-4000-8000-0000000000ee';
    const cuerpo = {
      ecoOrgId: nuevo,
      alDia: true,
      name: 'Club de Taekwondo',
      arts: [arteDe('taekwondo')],
    };
    expect((await aviso('plan', cuerpo)).json()).toMatchObject({ creado: true });
    const artes = async () => {
      const [c] = await e.db.select().from(orgs).where(eq(orgs.ecoOrgId, nuevo));
      return c.arts.map((a) => a.slug);
    };
    expect(await artes()).toEqual(['taekwondo']);

    await e.db.update(orgs).set({ arts: [] }).where(eq(orgs.ecoOrgId, nuevo));
    await aviso('plan', cuerpo);
    expect(await artes()).toEqual(['taekwondo']);

    // El portal de antes no las manda: no es que no enseñe nada.
    await aviso('plan', { ecoOrgId: nuevo, alDia: true, name: 'Club de Taekwondo' });
    expect(await artes()).toEqual(['taekwondo']);
  });

  it('con una lista nueva, los cinturones puestos toman su puesto y su color', async () => {
    await ponerCinturon(e.db, e.ids.alumno, 'hapkido', 'Azul');
    await ponerCinturon(e.db, e.ids.alumno2, 'hapkido', 'Rojo');

    // El club copia la lista de su federación y cambia el tono del azul.
    const copia = copiaDe('hapkido', { Azul: '#0044cc' });
    await aviso('club', { ecoOrgId: ECO_ORG, arts: [copia] });

    expect(await suyos(e.ids.alumno)).toEqual([
      {
        art: 'hapkido',
        gradeId: copia.grades!.find((g) => g.name === 'Azul')!.id,
        name: 'Azul',
        sortOrder: 8,
        color: '#0044cc',
      },
    ]);

    // Y si en la copia cambia el nombre de un grado, quien ya lo llevaba
    // conserva el que se ganó.
    const renombrada = {
      ...copia,
      grades: copia.grades!.map((g) => (g.name === 'Rojo' ? { ...g, name: '1.º kup' } : g)),
    };
    await aviso('club', { ecoOrgId: ECO_ORG, arts: [renombrada] });
    expect(await suyos(e.ids.alumno2)).toMatchObject([
      { name: 'Rojo', gradeId: copia.grades!.find((g) => g.name === 'Rojo')!.id },
    ]);
  });

  it('los de una persona llegan todos, y con los de su club', async () => {
    await ponerCinturon(e.db, e.ids.alumno, 'hapkido', 'Azul');
    const copia = copiaDe('taekwondo');
    await ensena(arteDe('hapkido'), copia);
    const deAlla = (name: string) => ({
      ...alDia([arteDe('taekwondo')], {
        art: 'taekwondo',
        gradeId: gradoDe('taekwondo', name),
        name,
        sortOrder: null,
        color: null,
        secondaryColor: null,
        pattern: null,
      }),
    });

    // Ya no entrena hapkido. El portal guarda el id de la plantilla; el club
    // tiene su copia, y el filtro busca por el id de la copia.
    await aviso('persona', { ecoSub: ECO_ALUMNO, belts: [deAlla('4.º kup')] });

    expect(await suyos(e.ids.alumno)).toEqual([
      {
        art: 'taekwondo',
        gradeId: copia.grades!.find((g) => g.name === '4.º kup')!.id,
        name: '4.º kup',
        sortOrder: 8,
        color: '#2266ff',
      },
    ]);
  });

  it('el portal de antes manda solo el nombre, y es de hapkido', async () => {
    await aviso('persona', { ecoSub: ECO_ALUMNO, belt: 'Verde/Azul' });
    expect(await suyos(e.ids.alumno)).toMatchObject([
      { art: 'hapkido', name: 'Verde/Azul', gradeId: gradoDe('hapkido', 'Verde/Azul') },
    ]);

    await aviso('persona', { ecoSub: ECO_ALUMNO, belt: null });
    expect(await suyos(e.ids.alumno)).toEqual([]);
  });

  it('quien entra al club trae los que ya tenía', async () => {
    await aviso('pertenencia', {
      ecoSub: '00000000-0000-4000-8000-0000000000dd',
      ecoOrgId: ECO_ORG,
      activo: true,
      email: 'llega@club.com',
      role: 'student',
      belts: [{ art: 'hapkido', gradeId: gradoDe('hapkido', 'Rojo'), name: 'Rojo' }],
      trainsSince: '2020-01-15',
    });

    const [ficha] = await e.db.select().from(users).where(eq(users.email, 'llega@club.com'));
    expect(ficha.trainsSince).toBe('2020-01-15');
    expect(await suyos(ficha.id)).toMatchObject([{ name: 'Rojo', color: '#e8002a' }]);
  });
});

describe('lo que edita el maestro', () => {
  const editar = (belts: unknown) => pedir('PATCH', `/users/${e.ids.alumno}`, { belts });

  beforeEach(() => ensena(arteDe('hapkido'), arteDe('taekwondo')));

  it('un cinturón en cada arte, en el orden del club', async () => {
    await editar([{ art: 'taekwondo', gradeId: gradoDe('taekwondo', '1.º dan') }]);
    const r = await editar([{ art: 'hapkido', gradeId: gradoDe('hapkido', 'Azul') }]);
    expect(r.json().belts.map((b: { name: string }) => b.name)).toEqual(['Azul', '1.º dan']);

    const sin = await editar([
      { art: 'hapkido', gradeId: null },
      { art: 'taekwondo', remove: true },
    ]);
    // Entrena hapkido y aún no tiene cinturón; taekwondo ya no lo entrena.
    expect(sin.json().belts).toMatchObject([{ art: 'hapkido', name: null }]);
  });

  it('solo de las listas de su club', async () => {
    const deOtraLista = await editar([
      { art: 'hapkido', gradeId: gradoDe('taekwondo', '1.º dan') },
    ]);
    expect(deOtraLista.statusCode).toBe(422);
    const deOtroArte = await editar([{ art: 'judo', gradeId: gradoDe('judo', 'Blanco') }]);
    expect(deOtroArte.statusCode).toBe(422);
    expect(await suyos(e.ids.alumno)).toEqual([]);
  });

  it('dejar de enseñar un arte lo esconde sin borrar nada', async () => {
    await ponerCinturon(e.db, e.ids.alumno, 'taekwondo', '1.º dan');
    const vistos = async () =>
      (await pedir('GET', `/users/${e.ids.alumno}`)).json().belts as unknown[];

    await ensena(arteDe('hapkido'));
    expect(await vistos()).toEqual([]);
    await ensena(arteDe('hapkido'), { ...arteDe('taekwondo'), grades: null });
    // Sin cinturones en ese arte solo cuenta que lo entrena.
    expect(await vistos()).toMatchObject([{ art: 'taekwondo', name: null, color: null }]);
    await ensena(arteDe('hapkido'), arteDe('taekwondo'));
    expect(await vistos()).toMatchObject([{ art: 'taekwondo', name: '1.º dan' }]);
  });
});

describe('listas y estadísticas con dos artes', () => {
  beforeEach(async () => {
    await ensena(arteDe('hapkido'), arteDe('taekwondo'));
    await ponerCinturon(e.db, e.ids.alumno, 'hapkido', 'Azul');
    await ponerCinturon(e.db, e.ids.alumno, 'taekwondo', '10.º kup');
    await ponerCinturon(e.db, e.ids.alumno2, 'taekwondo', '1.º dan');
  });

  const nombres = async (url: string) =>
    (await pedir('GET', url)).json().items.map((i: { fullName: string }) => i.fullName);

  it('filtran por arte y por cinturón, y ordenan por el arte que se mira', async () => {
    for (const lista of ['/users', '/memberships']) {
      const q = (s: string) => nombres(`${lista}?role=student&${s}`);
      expect(await q('art=hapkido')).toEqual(['Alumno Uno']);
      expect(await q('art=taekwondo')).toEqual(['Alumno Dos', 'Alumno Uno']);
      expect(await q(`grade=${gradoDe('taekwondo', '1.º dan')}`)).toEqual(['Alumno Dos']);
      // Sin filtro ordena por hapkido, el primero del club; en taekwondo el
      // orden de los dos es el contrario.
      expect(await q('orden=cinturon_desc')).toEqual(['Alumno Uno', 'Alumno Dos']);
      expect(await q('orden=cinturon_desc&art=taekwondo')).toEqual([
        'Alumno Dos',
        'Alumno Uno',
      ]);
    }
  });

  it('las estadísticas cuentan cada cinturón en su arte', async () => {
    const r = await pedir('GET', '/reports/estadisticas');
    expect(r.json().cinturones).toHaveLength(3);
    expect(r.json().cinturones).toContainEqual({
      art: 'taekwondo',
      name: '10.º kup',
      color: '#f3f1e8',
      secondaryColor: null,
      pattern: 'solid',
      alumnos: 1,
    });
  });

  it('un club que no usa cinturones ordena por nombre y no cuenta ninguno', async () => {
    await ensena({ ...arteDe('hapkido'), grades: null });
    expect(await nombres('/users?role=student&orden=cinturon_desc')).toEqual([
      'Alumno Dos',
      'Alumno Uno',
    ]);
    const r = await pedir('GET', '/reports/estadisticas');
    expect(r.json().cinturones).toEqual([]);
  });

  it('eliminar a alguien del club se lleva también sus cinturones', async () => {
    await pedir('POST', '/checkin', { identifier: { type: 'manual', value: e.ids.alumno } });
    const r = await pedir('POST', `/users/${e.ids.alumno}/eliminar`);
    expect(r.json()).toMatchObject({ resultado: 'anonimizada' });
    expect(await suyos(e.ids.alumno)).toEqual([]);
  });
});

describe('un club sin portal elige sus artes aquí', () => {
  const elegir = (arts: unknown, quien = e.ids.owner) =>
    pedir('PUT', '/mi-club/artes', { arts }, quien);

  it('entre las plantillas, con cinturones o sin ellos', async () => {
    await ponerCinturon(e.db, e.ids.alumno, 'hapkido', 'Azul');

    const r = await elegir([{ slug: 'taekwondo' }, { slug: 'hapkido', belts: false }]);
    expect(r.statusCode).toBe(200);
    // En el orden del catálogo, se pidan como se pidan.
    expect(r.json().arts.map((a: Arte) => [a.slug, a.grades?.length ?? null])).toEqual([
      ['hapkido', null],
      ['taekwondo', 22],
    ]);

    // Volver a usarlos los devuelve: no se había borrado nada.
    await elegir([{ slug: 'hapkido', belts: true }]);
    const ficha = await pedir('GET', `/users/${e.ids.alumno}`);
    expect(ficha.json().belts).toMatchObject([{ name: 'Azul' }]);
  });

  it('al menos una, y solo el maestro', async () => {
    expect((await elegir([])).statusCode).toBe(422);
    expect((await elegir([{ slug: 'esgrima' }])).statusCode).toBe(422);
    expect((await elegir([{ slug: 'judo' }], e.ids.staff)).statusCode).toBe(403);
  });

  it('con portal se eligen allí', async () => {
    await enlazar();
    expect((await elegir([{ slug: 'judo' }])).statusCode).toBe(403);
  });
});
