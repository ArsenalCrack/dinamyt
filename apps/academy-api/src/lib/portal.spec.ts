import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpPortal, PortalDijoQueNo, PortalNoResponde } from './portal';

// Lo que se le pide al portal por la red y qué se entiende de cada respuesta. En
// las demás pruebas el portal es de mentira y no pasa por aquí.
describe('hablar con el portal', () => {
  let servidor: Server;
  let direccion: string;
  let pedido: { metodo?: string; url?: string; pase?: string; cuerpo: string };
  let contesta = { estado: 200, cuerpo: '{}' };

  beforeAll(async () => {
    servidor = createServer((req, res) => {
      let cuerpo = '';
      req.on('data', (trozo) => (cuerpo += trozo));
      req.on('end', () => {
        const { method: metodo, url, headers } = req;
        pedido = { metodo, url, pase: headers.authorization, cuerpo };
        res.writeHead(contesta.estado).end(contesta.cuerpo);
      });
    });
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
    direccion = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    servidor.close();
    servidor.closeAllConnections();
  });

  const pedirClub = (estado: number, cuerpo: string) => {
    contesta = { estado, cuerpo };
    return createHttpPortal(direccion).club('c1', 'el-pase');
  };

  it('pide el club con el pase de la persona', async () => {
    await expect(pedirClub(200, '{"role":"student"}')).resolves.toEqual({ role: 'student' });
    expect(pedido).toEqual({
      metodo: 'GET',
      url: '/academy/clubs/c1',
      pase: 'Bearer el-pase',
      cuerpo: '',
    });
  });

  it('pone un cinturón, o solo el arte', async () => {
    contesta = { estado: 200, cuerpo: '{}' };
    const portal = createHttpPortal(direccion);
    await portal.ponerCinturon({ userId: 'u1', art: 'hapkido', gradeId: 'g1' }, 'el-pase');
    expect(pedido).toMatchObject({
      metodo: 'PUT',
      url: '/users/u1/disciplines',
      pase: 'Bearer el-pase',
    });
    expect(JSON.parse(pedido.cuerpo)).toEqual({ discipline: 'hapkido', gradeId: 'g1' });
    await portal.ponerCinturon({ userId: 'u1', art: 'hapkido' }, 'el-pase');
    expect(JSON.parse(pedido.cuerpo)).toEqual({ discipline: 'hapkido' });
  });

  it('un «no» llega con lo que dijo', async () => {
    for (const [estado, cuerpo, dice] of [
      [401, '{"message":"Cerraste la sesión."}', 'Cerraste la sesión.'],
      [403, '{"message":"No gestionas a esa persona."}', 'No gestionas a esa persona.'],
      [422, '{"message":["Falta el arte.","Falta el grado."]}', 'Falta el arte. Falta el grado.'],
      [404, 'no es JSON', 'El portal no lo permite.'],
    ] as const) {
      const no = await pedirClub(estado, cuerpo).catch((e: unknown) => e);
      expect(no).toBeInstanceOf(PortalDijoQueNo);
      expect(no).toMatchObject({ status: estado, message: dice });
    }
  });

  it('si no puede contestar, no se toma por un «no»', async () => {
    for (const [estado, cuerpo] of [
      [429, '{"message":"Demasiadas peticiones."}'],
      [500, '{}'],
      [502, '<html>'],
      [200, 'no es JSON'],
    ] as const)
      await expect(pedirClub(estado, cuerpo)).rejects.toBeInstanceOf(PortalNoResponde);
    const apagado = createHttpPortal('http://127.0.0.1:1');
    await expect(apagado.club('c1', 'el-pase')).rejects.toBeInstanceOf(PortalNoResponde);
  });
});
