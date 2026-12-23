import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@contrato': resolve('src/contrato'), '@': resolve('src/renderer/src') } },
  // Um arquivo por worker: com cache frio e 30+ workers, testes de disco e scrypt passam de 5 s sem estar travados.
  test: { environment: 'node', testTimeout: 30_000, include: ['src/**/*.test.ts'], setupFiles: ['src/renderer/src/i18n/setup-teste.ts'] }
});
