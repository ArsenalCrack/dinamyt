import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { JwtPayload } from '@dinamyt/shared';
import { pendingUploads } from '@dinamyt/academy-db';
import { config } from './config';
import { barrerSubidas } from './lib/pendientes';
import { enDisco, enMarcha, formulario, persona, VIDEO, type Persona } from './pruebas/academia';

// Un archivo se le abre a quien ve aquello de lo que es, y a nadie más: ni la
// dirección ni haber entrado bastan.
const companero = persona('a5', 'Compañero Cóndor', [
  { art: 'hapkido', gradeId: null, name: null },
]);
const PDF = { nombre: 'certificado.pdf', contenido: '%PDF-1.7 certificado' };

let todo: Awaited<ReturnType<typeof enMarcha>>;
let archivos: Record<
  'deBlanco' | 'deVerde' | 'figura' | 'tarea' | 'certificado' | 'intento' | 'reporte',
  string
>;
/** Los pases que ya no valen. */
const vencidos = new Set<string>();

async function subir(quien: Persona, url: string, campos = {}, archivo = VIDEO) {
  const { payload, headers } = formulario(campos, archivo);
  const res = await todo.app.inject({
    method: 'POST',
    url,
    payload,
    headers: { ...todo.cabeceras(quien), ...headers },
  });
  expect(res.statusCode, `${url}: ${res.body}`).toBeLessThan(300);
  return res.json();
}

const para = (gradeId = todo.blanco.id) => ({ martialArtId: todo.hapkido.id, gradeId });
const publicarVideo = (gradeId?: string) =>
  subir(todo.gente.maestro, '/contents/upload', { ...para(gradeId), title: 'Video' });
const subirTarea = async (quien: Persona): Promise<string> =>
  (await subir(quien, '/uploads/evidencia')).url;
const publicarFigura = () =>
  subir(todo.gente.maestro, '/figuras/references', { ...para(), name: 'Figura' });

/** El maestro pone una tarea y esa persona entrega ese archivo. */
async function entregar(quien: Persona, evidenceUrl: string) {
  const { datos: tarea } = await todo.como(todo.gente.maestro).post('/evaluations', {
    ...para(),
    title: 'Tarea',
    preguntas: [{ type: 'evidencia', prompt: 'Tu video' }],
  });
  return todo.como(quien).post(`/evaluations/${tarea.id}/attempts`, {
    respuestas: [{ questionId: tarea.preguntas[0].id, evidenceUrl }],
  });
}

beforeAll(async () => {
  todo = await enMarcha({
    verifyToken: async (token) => {
      if (vencidos.has(token)) throw new Error('vencido');
      return JSON.parse(Buffer.from(token, 'base64url').toString()) as JwtPayload;
    },
    figurasClient: {
      extract: async (_video, angulos) => {
        await writeFile(angulos, 'ángulos');
        return { detectionRate: 90 };
      },
      compare: async ({ outDir }) => {
        await mkdir(outDir, { recursive: true });
        await writeFile(join(outDir, 'reporte.png'), 'reporte');
        throw new Error('con el reporte basta');
      },
    },
  });
  const { app, condor, como, gente, hapkido, matricula, portal } = todo;
  portal.personas.push(companero);
  condor.gente.set(companero, { role: 'student', gestiona: false });
  app.clubes.olvidar(condor.id);

  const tarea = await subirTarea(gente.alumno);
  expect((await entregar(gente.alumno, tarea)).estado).toBe(201);
  const figura = await publicarFigura();
  const intento = await subir(gente.alumno, `/figuras/references/${figura.id}/attempts`);
  const reporte = `figuras/resultados/${intento.id}/reporte.png`;
  await vi.waitUntil(() => enDisco(reporte));
  // Pasa de blanco a amarillo: lo del verde todavía no es para él.
  const { datos: ascenso } = await como(gente.maestro).post(
    `/enrollments/${matricula.id}/advance`,
    { toGradeId: hapkido.grados[1].id },
  );
  const { certificateUrl } = await subir(
    gente.maestro,
    `/avances/${ascenso.id}/certificado`,
    {},
    PDF,
  );
  archivos = {
    deBlanco: (await publicarVideo()).url,
    deVerde: (await publicarVideo(hapkido.grados[2].id)).url,
    figura: figura.videoPath,
    tarea,
    certificado: certificateUrl,
    intento: intento.videoPath,
    reporte,
  };
}, 60_000);

describe('los archivos de Academy', () => {
  it('se abren a quien ve aquello de lo que son', async () => {
    const abren: Record<string, string> = {};
    for (const [cual, archivo] of Object.entries(archivos)) {
      const quienes = [];
      for (const [quien, persona] of Object.entries({ ...todo.gente, companero })) {
        const { statusCode } = await todo.abrir(archivo, persona);
        expect([200, 403], `${cual}, ${quien}`).toContain(statusCode);
        if (statusCode === 200) quienes.push(quien);
      }
      abren[cual] = quienes.join(' ');
    }
    const delPrograma = 'dueno maestro alumno superAdmin companero';
    const delAlumno = 'dueno maestro alumno superAdmin';
    expect(abren).toEqual({
      deBlanco: delPrograma,
      deVerde: 'dueno maestro superAdmin',
      figura: delPrograma,
      tarea: delAlumno,
      certificado: delAlumno,
      intento: delAlumno,
      reporte: delAlumno,
    });
  });

  it('sin entrar no se abre ninguno, y desde una pestaña lleva a entrar', async () => {
    const { app, cabeceras, gente } = todo;
    for (const archivo of Object.values(archivos)) {
      const url = `/files/${archivo}`;
      expect((await app.inject({ url })).statusCode).toBe(401);
      const inventada = { academy_archivos: 'inventada' };
      expect((await app.inject({ url, cookies: inventada })).statusCode).toBe(401);
      expect((await app.inject({ url, headers: cabeceras(gente.dueno) })).statusCode).toBe(401);
      const enPestana = await app.inject({ url, headers: { accept: 'text/html,*/*' } });
      expect(enPestana.statusCode).toBe(302);
      expect(enPestana.headers.location).toMatch(/\/login\?motivo=Entra/);
    }
  });

  it('abierto en una pestaña, el «no» se lee', async () => {
    const { app, gente } = todo;
    for (const [quien, motivo] of [
      [companero, 'Ese archivo es de otra persona.'],
      [gente.alumnoSur, 'Ese archivo es de un club en el que no estás.'],
    ] as const) {
      const res = await app.inject({
        url: `/files/${archivos.tarea}`,
        cookies: await todo.alEntrar(quien),
        headers: { accept: 'text/html,*/*' },
      });
      expect([res.statusCode, res.body]).toEqual([403, motivo]);
      expect(res.headers['content-type']).toMatch(/^text\/plain/);
    }
  });

  it('ninguna copia se queda por el camino, tampoco la de un «no»', async () => {
    const { app, gente } = todo;
    const url = `/files/${archivos.deBlanco}`;
    const cookies = await todo.alEntrar(gente.alumno);
    const trozo = await app.inject({ url, cookies, headers: { range: 'bytes=4-7' } });
    expect([trozo.statusCode, trozo.body]).toEqual([206, 'ftyp']);
    const igual = { 'if-none-match': String(trozo.headers.etag) };
    const respuestas = [
      trozo,
      await app.inject({ url, cookies }),
      await app.inject({ url, cookies, headers: igual }),
      await app.inject({ url }),
      await app.inject({ url, headers: { accept: 'text/html' } }),
      await app.inject({ url: `/files/${archivos.deVerde}`, cookies }),
      await app.inject({ url: '/files/contenidos/no-esta.png', cookies }),
    ];
    expect(respuestas.map((r) => r.statusCode)).toEqual([206, 200, 304, 401, 302, 403, 404]);
    for (const { headers } of respuestas) {
      expect(headers['cache-control']).toBe('private, no-cache');
      expect(headers['content-security-policy']).toMatch(/sandbox/);
      expect(headers['x-content-type-options']).toBe('nosniff');
    }
    // Safari deja en blanco un PDF que venga con esa cabecera.
    const pdf = await app.inject({ url: `/files/${archivos.certificado}`, cookies });
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['cache-control']).toBe('private, no-cache');
    expect(pdf.headers['content-security-policy']).toBeUndefined();
  });

  it('la llave deja de abrir cuando se cierra su sesión, y solo la suya', async () => {
    const { app, condor, gente, portal } = todo;
    const url = `/files/${archivos.tarea}`;
    const celular = await todo.alEntrar(gente.alumno, { sesion: 'celular' });
    const equipo = await todo.alEntrar(gente.alumno, { sesion: 'equipo' });
    portal.cerradas.add('equipo');
    app.clubes.olvidar(condor.id); // pasó el minuto que vale lo que dijo el portal
    expect((await app.inject({ url, cookies: equipo })).statusCode).toBe(401);
    expect((await app.inject({ url, cookies: celular })).statusCode).toBe(200);
    // Al salir, sin esperar al portal.
    await app.inject({ method: 'DELETE', url: '/llave', cookies: celular });
    expect((await app.inject({ url, cookies: celular })).statusCode).toBe(401);
  });

  it('con el portal caído se abren igual, salvo los de un club que ya dejó', async () => {
    const { app, condor, gente, portal, sur } = todo;
    const url = `/files/${archivos.deBlanco}`;
    // Se cambia de club, y en la copia de Cóndor todavía sale.
    condor.gente.delete(companero);
    sur.gente.set(companero, { role: 'student', gestiona: false });
    const cookies = await todo.alEntrar(companero);
    portal.caido = true;
    app.clubes.olvidar(condor.id);
    const estados = [
      (await todo.abrir(archivos.deBlanco, gente.alumno)).statusCode,
      (await app.inject({ url, cookies })).statusCode,
    ];
    portal.caido = false;
    sur.gente.delete(companero);
    condor.gente.set(companero, { role: 'student', gestiona: false });
    app.clubes.olvidar(condor.id);
    expect(estados).toEqual([200, 403]);
  });

  it('al renovarse el pase sigue siendo la misma llave', async () => {
    const { app, cabeceras, gente } = todo;
    const url = `/files/${archivos.tarea}`;
    const cookies = await todo.alEntrar(gente.alumno);
    const estado = async () => (await app.inject({ url, cookies })).statusCode;
    vencidos.add(cabeceras(gente.alumno).authorization.slice(7));
    expect(await estado()).toBe(401);
    const headers = cabeceras(gente.alumno, { locale: 'es-CO' }); // otro pase, la misma sesión
    const me = await app.inject({ url: '/me', headers, cookies });
    expect(me.headers['set-cookie']).toBeUndefined();
    expect(await estado()).toBe(200);
    vencidos.clear();
  });

  it('lo que no se entregó ni se publicó no se abre ni a quien lo subió', async () => {
    const { gente } = todo;
    const sinEntregar = await subirTarea(gente.alumno);
    expect(enDisco(sinEntregar)).toBe(true);
    const angulos = `${archivos.figura}.npz`;
    expect(enDisco(angulos)).toBe(true);
    const carpeta = archivos.reporte.replace('/reporte.png', '');
    const rutas = [sinEntregar, angulos, carpeta, `${carpeta}/..%2f..%2f..%2f${sinEntregar}`, ''];
    for (const quien of [gente.alumno, gente.maestro, gente.superAdmin])
      for (const ruta of rutas)
        expect((await todo.abrir(ruta, quien)).statusCode, ruta).toBe(404);
  });

  it('con la ruta de un archivo ajeno nadie se lo abre', async () => {
    const { como, gente } = todo;
    const unidad = { ...para(), title: 'Suyo', type: 'video' };
    const propia = await publicarVideo();
    for (const url of [archivos.deVerde, archivos.tarea, '../fuera.mp4', '', null]) {
      expect((await como(gente.maestro).post('/contents', { ...unidad, url })).estado).toBe(422);
      const cambio = await como(gente.maestro).patch(`/contents/${propia.id}`, { url });
      expect(cambio.estado).toBe(422);
    }
    const sinEntregar = await subirTarea(gente.alumno);
    for (const url of [archivos.tarea, archivos.tarea.replace('.mp4', '.MP4'), sinEntregar])
      expect((await entregar(companero, url)).estado).toBe(422);
    // Quien las subió, sí: la que tenía sin entregar, y otra vez la de antes.
    for (const url of [sinEntregar, archivos.tarea])
      expect((await entregar(gente.alumno, url)).estado).toBe(201);
  });

  it('lo que se sube y no se entrega se borra al mes, y nada más', async () => {
    const { db, gente } = todo;
    const olvidada = await subirTarea(gente.alumno);
    const reciente = await subirTarea(gente.alumno);
    const entregada = await subirTarea(gente.alumno);
    const subidaHace = (dias: number, ...rutas: string[]) =>
      db
        .update(pendingUploads)
        .set({ createdAt: sql`now() - make_interval(days => ${dias})` })
        .where(inArray(pendingUploads.path, rutas));
    await subidaHace(31, olvidada, entregada);
    await subidaHace(29, reciente);
    expect((await entregar(gente.alumno, entregada)).estado).toBe(201);

    expect(await barrerSubidas(db, config.uploadsDir)).toBe(1);
    expect(enDisco(olvidada)).toBe(false);
    for (const queda of [reciente, entregada, ...Object.values(archivos)])
      expect(enDisco(queda), queda).toBe(true);

    // Su borrador todavía la nombra: se le dice, y la otra entra.
    const vencida = await entregar(gente.alumno, olvidada);
    expect([vencida.estado, vencida.datos.error]).toEqual([
      422,
      'Ese archivo ya no está. Súbelo otra vez.',
    ]);
    expect((await entregar(gente.alumno, reciente)).estado).toBe(201);
  });

  it('el archivo se va con la unidad o la figura, y no al cambiarle el título', async () => {
    const { como, gente } = todo;
    const maestro = como(gente.maestro);
    const unidad = await publicarVideo();
    const { id, url } = unidad;
    const igual = await maestro.patch(`/contents/${id}`, { title: 'Otro título', url });
    expect([igual.datos.title, igual.datos.url]).toEqual(['Otro título', url]);
    expect((await todo.abrir(url, gente.alumno)).statusCode).toBe(200);

    const conEnlace = await maestro.patch(`/contents/${id}`, { url: ' https://youtu.be/x ' });
    expect(conEnlace.datos.url).toBe('https://youtu.be/x');
    expect(enDisco(url)).toBe(false);

    const otra = await publicarVideo();
    await maestro.borrar(`/contents/${otra.id}`);
    expect(enDisco(otra.url)).toBe(false);
    expect((await todo.abrir(otra.url, gente.maestro)).json().error).toMatch(/ya se borró/);

    const { id: figura, videoPath, anglesPath } = await publicarFigura();
    expect([enDisco(videoPath), enDisco(anglesPath)]).toEqual([true, true]);
    await maestro.borrar(`/figuras/references/${figura}`);
    expect([enDisco(videoPath), enDisco(anglesPath)]).toEqual([false, false]);
  });
});
