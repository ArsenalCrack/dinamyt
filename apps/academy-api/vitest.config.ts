import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // El primer test de cada archivo carga fastify + PGlite en frío: sin este
    // margen, los specs son flaky en máquinas lentas (mismo gotcha que
    // campeonatos-api).
    testTimeout: 20000,
    hookTimeout: 20000,
    // Lo que suben las pruebas, lejos de lo que sube la gente.
    env: { ACADEMY_UPLOADS_DIR: join(tmpdir(), 'academy-pruebas') },
  },
});
