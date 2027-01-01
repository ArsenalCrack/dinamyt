import { buildApp } from './app';
import { config } from './config';
import { barrerSubidas } from './lib/pendientes';

const UN_DIA = 24 * 60 * 60 * 1000;

async function main() {
  const app = buildApp();
  /** Lo que se subió para una tarea y nunca se entregó. Si falla, mañana otra vez. */
  const barrer = () =>
    barrerSubidas(app.db, config.uploadsDir).then(
      (borradas) => borradas && app.log.info(`Subidas sin entregar, borradas: ${borradas}`),
      (err) => app.log.error(err),
    );

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
    console.log(`DINAMYT Academy API en http://localhost:${config.port}`);
    void barrer();
    setInterval(barrer, UN_DIA).unref();
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

void main();
