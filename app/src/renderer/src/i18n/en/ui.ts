// Textos de ui em inglês: o mesmo formato do português (../pt/ui.ts).
import type { ui as ptTextos } from '../pt/ui';

export const ui: typeof ptTextos = {
  markdown: {
    feita: 'Done',
    falta: 'missing',
    faltaNuance: "I don't know yet. I'll ask once and save it with the date."
  },
  previa: {
    mudou: 'changed {quando}',
    abrir: 'Enter to open',
    fecha: 'Esc closes'
  }
};
