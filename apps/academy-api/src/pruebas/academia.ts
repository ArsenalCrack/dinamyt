import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createTestDb } from '@dinamyt/academy-db/testing';
import type { Db } from '@dinamyt/academy-db';
import {
  CABECERA_CLUB,
  type AcademyRole,
  type ArteParaAcademy,
  type ClubParaAcademy,
  type JwtPayload,
  type PersonaParaAcademy,
} from '@dinamyt/shared';
import { buildApp, type BuildAppDeps } from '../app';
import { config } from '../config';
import { PortalDijoQueNo, PortalNoResponde, type Portal } from '../lib/portal';

// Academy entera contra un portal de mentira, para las pruebas. El portal
// guarda los clubes en memoria y contesta con las reglas del de verdad
// (`ecosystem-api/src/modules/academy`): un alumno solo se recibe a sí mismo, y
// los cinturones los pone quien gestiona el club.

/** Un UUID que se reconoce al leerlo: `uuid('a1')` → `…0000000000a1`. */
export const uuid = (fin: string) => `00000000-0000-4000-8000-${fin.padStart(12, '0')}`;

export type Lista = NonNullable<ArteParaAcademy['list']>;

/** Una lista de cinturones. El id de cada uno sale del de la lista. */
export const lista = (id: string, ...nombres: string[]): Lista => ({
  id: uuid(`${id}00`),
  name: `Lista ${id}`,
  grades: nombres.map((name, i) => ({
    id: uuid(`${id}0${i + 1}`),
    name,
    sortOrder: i + 1,
    color: '#ffffff',
    secondaryColor: null,
    pattern: 'solid',
  })),
});

export interface Persona {
  id: string;
  fullName: string;
  superAdmin?: boolean;
  belts: PersonaParaAcademy['belts'];
}

export interface Club {
  id: string;
  name: string;
  arts: ArteParaAcademy[];
  /** Quién está y qué es en Academy. `gestiona`: puede dar cinturones. */
  gente: Map<Persona, { role: AcademyRole; gestiona: boolean }>;
}

/** El pase va sin firmar: en las pruebas no se prueba `jose`. */
const firmar = (pase: JwtPayload) => Buffer.from(JSON.stringify(pase)).toString('base64url');
const leer = (token: string) =>
  JSON.parse(Buffer.from(token, 'base64url').toString()) as JwtPayload;

export class PortalDeMentira implements Portal {
  /** `true`: no contesta nada. Un club: falla solo al preguntar por él. */
  caido: boolean | Club = false;
  /** Sesiones cerradas en el portal, aunque su pase siga sin vencer. */
  readonly cerradas = new Set<string>();
  /** Cuántas veces se le ha preguntado por un club. */
  consultas = 0;
  /** Se espera antes de contestar por un club: para que algo pase mientras. */
  antesDeContestar: () => Promise<unknown> = async () => undefined;

  constructor(
    readonly clubes: Club[],
    readonly personas: Persona[],
  ) {}

  async club(clubId: string, token: string): Promise<ClubParaAcademy> {
    this.consultas++;
    const { quien, club, papel } = this.entrar(clubId, token);
    const soloEl = papel.role === 'student';
    const contesta: ClubParaAcademy = {
      club: { id: club.id, name: club.name, logoUrl: null },
      role: papel.role,
      canPromote: papel.gestiona,
      arts: club.arts,
      people: [...club.gente]
        .filter(([persona]) => !soloEl || persona === quien)
        .map(([persona, { role }]) => ({
          id: persona.id,
          fullName: persona.fullName,
          email: `${persona.id.slice(-4)}@dinamyt.com`,
          avatarUrl: null,
          role,
          belts: persona.belts,
        })),
      everyone: !soloEl,
    };
    const copia = structuredClone(contesta);
    await this.antesDeContestar();
    return copia;
  }

  async ponerCinturon(
    { userId, art, gradeId }: Parameters<Portal['ponerCinturon']>[0],
    token: string,
  ): Promise<void> {
    if (this.caido === true) throw new PortalNoResponde();
    const gestor = this.personas.find((p) => p.id === leer(token).sub);
    const persona = this.personas.find((p) => p.id === userId);
    const suyos = this.clubes.filter((c) => persona && c.gente.has(persona));
    if (!persona || !suyos.some((c) => gestor && c.gente.get(gestor)?.gestiona))
      throw new PortalDijoQueNo(403, 'No gestionas ningún club de esa persona.');

    const listas = suyos.flatMap((c) => c.arts.filter((a) => a.slug === art && a.list));
    const grado = listas.flatMap((a) => a.list!.grades).find((g) => g.id === gradeId);
    if (gradeId && !grado) throw new PortalDijoQueNo(422, 'Ese cinturón no está en la lista.');
    const antes = persona.belts.find((b) => b.art === art);
    persona.belts = [
      ...persona.belts.filter((b) => b !== antes),
      grado
        ? { art, gradeId: grado.id, name: grado.name }
        : (antes ?? { art, gradeId: null, name: null }),
    ];
  }

  private entrar(clubId: string, token: string) {
    const club = this.clubes.find((c) => c.id === clubId);
    if (this.caido === true || (club && this.caido === club)) throw new PortalNoResponde();
    const pase = leer(token);
    if (pase.jti && this.cerradas.has(pase.jti))
      throw new PortalDijoQueNo(401, 'Cerraste la sesión desde otro dispositivo.');
    if (!club) throw new PortalDijoQueNo(404, 'Ese club no existe.');
    const quien = this.personas.find((p) => p.id === pase.sub)!;
    const papel = quien.superAdmin
      ? { role: 'admin' as const, gestiona: true }
      : club.gente.get(quien);
    if (!papel) throw new PortalDijoQueNo(403, 'Ya no tienes papel en ese club.');
    return { quien, club, papel };
  }
}

export const persona = (
  id: string,
  fullName: string,
  belts: Persona['belts'] = [],
): Persona => ({ id: uuid(id), fullName, belts });

/**
 * Dos clubes que enseñan Hapkido con la misma lista, como dos afiliados de la
 * misma federación. El segundo enseña además Taekwondo.
 */
export async function montar(deps: BuildAppDeps = {}) {
  const gente = {
    dueno: persona('a1', 'Dueño Cóndor'),
    maestro: persona('a2', 'Maestro Cóndor'),
    alumno: persona('a3', 'Alumno Cóndor'),
    duenoSur: persona('b1', 'Dueña Sur'),
    maestroSur: persona('b2', 'Maestro Sur'),
    alumnoSur: persona('b3', 'Alumna Sur'),
    superAdmin: { ...persona('f1', 'Soporte'), superAdmin: true },
  };
  const hapkido = (): ArteParaAcademy => ({
    slug: 'hapkido',
    name: 'Hapkido',
    list: lista('c1', 'Blanco', 'Amarillo', 'Verde'),
  });
  const condor: Club = {
    id: uuid('aa'),
    name: 'Academia Cóndor',
    arts: [hapkido()],
    gente: new Map([
      [gente.dueno, { role: 'admin', gestiona: true }],
      [gente.maestro, { role: 'teacher', gestiona: true }],
      [gente.alumno, { role: 'student', gestiona: false }],
    ]),
  };
  const sur: Club = {
    id: uuid('bb'),
    name: 'Dojang Sur',
    arts: [
      hapkido(),
      { slug: 'taekwondo', name: 'Taekwondo', list: lista('d1', 'Blanco', 'Azul') },
    ],
    gente: new Map([
      [gente.duenoSur, { role: 'admin', gestiona: true }],
      [gente.maestroSur, { role: 'teacher', gestiona: false }],
      [gente.alumnoSur, { role: 'student', gestiona: false }],
    ]),
  };
  gente.alumnoSur.belts = [{ art: 'hapkido', gradeId: null, name: null }];

  const portal = new PortalDeMentira([condor, sur], Object.values(gente));
  const db = (await createTestDb()) as unknown as Db;
  const app = buildApp({ db, portal, verifyToken: async (token) => leer(token), ...deps });
  /** Todas las que hay, para que ninguna se quede sin probar: `GET /me`. */
  const rutas: string[] = [];
  app.addHook('onRoute', ({ method, url }) => {
    for (const m of [method].flat())
      if (m !== 'HEAD' && m !== 'OPTIONS') rutas.push(`${m} ${url}`);
  });

  /** Las cabeceras de una persona. Sin club, el que abra su pase. */
  const cabeceras = (
    quien: Persona,
    { club, sesion, ...pase }: Partial<JwtPayload> & { club?: Club; sesion?: string } = {},
  ) => {
    const suyos = portal.clubes.filter((c) => c.gente.has(quien));
    return {
      authorization: `Bearer ${firmar({
        sub: quien.id,
        email: `${quien.id.slice(-4)}@dinamyt.com`,
        fullName: quien.fullName,
        org_id: suyos[0]?.id ?? null,
        app_scopes: ['academy'],
        role_academy: suyos[0]?.gente.get(quien)?.role ?? null,
        academy_clubs: suyos.map(({ id, name }) => ({ id, name })),
        role_campeonatos: null,
        role_membresias: null,
        is_super_admin: quien.superAdmin ?? false,
        jti: sesion ?? quien.id,
        ...pase,
      })}`,
      ...(club && { [CABECERA_CLUB]: club.id }),
    };
  };

  /** Pide como esa persona: `await como(gente.alumno).get('/me')`. */
  const como = (...quien: Parameters<typeof cabeceras>) => {
    const headers = cabeceras(...quien);
    const pedir = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE') =>
      async (url: string, payload?: object) => {
        const res = await app.inject({ method, url, headers, payload });
        return { estado: res.statusCode, datos: res.json() };
      };
    return {
      get: pedir('GET'),
      post: pedir('POST'),
      put: pedir('PUT'),
      patch: pedir('PATCH'),
      borrar: pedir('DELETE'),
    };
  };

  /** Las cookies que le dejan al entrar, como las guarda el navegador. */
  const alEntrar = async (...quien: Parameters<typeof cabeceras>) => {
    const { cookies } = await app.inject({ url: '/me', headers: cabeceras(...quien) });
    return Object.fromEntries(cookies.map(({ name, value }) => [name, value]));
  };

  /** Pide un archivo como lo hace una `<img>`: con cookies y sin cabeceras. */
  const abrir = async (archivo: string, ...quien: Parameters<typeof cabeceras>) =>
    app.inject({ url: `/files/${archivo}`, cookies: await alEntrar(...quien) });

  return { app, db, portal, gente, condor, sur, cabeceras, como, alEntrar, abrir, rutas };
}

/** ¿Sigue ese archivo en el almacén? */
export const enDisco = (archivo: string) => existsSync(join(config.uploadsDir, archivo));

/** Un formulario con un archivo, tal como lo manda el navegador. */
export function formulario(
  campos: Record<string, string>,
  { nombre, contenido }: { nombre: string; contenido: string },
) {
  const corte = '----prueba';
  const partes = Object.entries(campos).map(
    ([campo, valor]) =>
      `--${corte}\r\nContent-Disposition: form-data; name="${campo}"\r\n\r\n${valor}\r\n`,
  );
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${corte}` },
    payload:
      partes.join('') +
      `--${corte}\r\nContent-Disposition: form-data; name="archivo"; filename="${nombre}"\r\n` +
      `Content-Type: application/octet-stream\r\n\r\n${contenido}\r\n--${corte}--\r\n`,
  };
}

/** Un «video» que pasa la revisión: lleva la firma de un MP4 de verdad. */
export const VIDEO = {
  nombre: 'figura.mp4',
  contenido: '\0\0\0\x20ftypmp42 video de prueba',
};

/** El primer club ya en marcha: lo que hace falta para publicar y entregar. */
export async function enMarcha(deps?: BuildAppDeps) {
  const academia = await montar(deps);
  const { cabeceras, como, gente } = academia;
  const [hapkido] = (await como(gente.dueno).get('/martial-arts')).datos;
  const [matricula] = (await como(gente.alumno).get('/me')).datos.matriculas;
  return {
    ...academia,
    admin: cabeceras(gente.dueno),
    maestro: cabeceras(gente.maestro),
    alumno: cabeceras(gente.alumno),
    hapkido,
    blanco: hapkido.grados[0],
    matricula,
  };
}
