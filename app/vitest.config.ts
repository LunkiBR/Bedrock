import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@contrato': resolve('src/contrato'), '@': resolve('src/renderer/src') } },
  test: { environment: 'node', include: ['src/**/*.test.ts'], setupFiles: ['src/renderer/src/i18n/setup-teste.ts'] }
});
