import { resolve } from 'node:path';
import babel from '@rolldown/plugin-babel';
import tailwind from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const contrato = { '@contrato': resolve('src/contrato') };

// CSP no build (no dev o Vite injeta script inline para o recarregamento). Sem unsafe-inline em lugar nenhum.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
const csp = {
  name: 'bedrock-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string): string => html.replace('<head>', '<head>\n<meta http-equiv="Content-Security-Policy" content="' + CSP + '">')
};

export default defineConfig({
  main: { resolve: { alias: contrato } },
  preload: { resolve: { alias: contrato }, build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {
    resolve: { alias: { ...contrato, '@': resolve('src/renderer/src') } },
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwind(), csp]
  }
});
