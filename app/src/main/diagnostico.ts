// O registro local de erros (userData/logs/bedrock.log) e o texto do "Copiar diagnóstico".
// Tudo passa por tirarSegredos antes de gravar e de copiar: o texto vai para quem o usuário mandar.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { format } from 'node:util';
import { f, tm } from './i18n';
import { tirarSegredos } from './segredos';

export const LIMITE = 1024 * 1024;
export const LINHAS = 200;

export interface Registro { gravar: (texto: string) => void; ultimas: (n?: number) => string }

// Síncrono de propósito: um uncaughtException não espera uma promessa. Log que não grava nunca derruba o app.
export function criarRegistro(pasta: string, limite = LIMITE): Registro {
  const arquivo = join(pasta, 'bedrock.log');
  return {
    gravar(texto) {
      try {
        mkdirSync(pasta, { recursive: true });
        // shortcut: um só bedrock.old.log, o mais antigo se perde; guardar mais só se o beta pedir.
        try { if (statSync(arquivo).size > limite) renameSync(arquivo, join(pasta, 'bedrock.old.log')); } catch { /* ainda não existe */ }
        appendFileSync(arquivo, new Date().toISOString() + ' ' + tirarSegredos(texto).texto.replace(/\r?\n/g, '\n  ') + '\n');
      } catch { /* sem onde gravar, o erro original segue o seu caminho */ }
    },
    ultimas(n = LINHAS) {
      try { return readFileSync(arquivo, 'utf8').split('\n').filter(Boolean).slice(-n).join('\n'); } catch { return ''; }
    }
  };
}

export interface Ambiente { app: string; electron: string; node: string; sistema: string; canal: string; atualizador: string }

// Com `max`, o que se perde é o começo do log: as linhas mais recentes são o erro que a pessoa quer relatar.
export function montarDiagnostico(a: Ambiente, log: string, max = Infinity): string {
  const t = tm().diagnostico;
  const cabecalho = tirarSegredos([
    'Bedrock ' + a.app,
    'Electron ' + a.electron + ', Node ' + a.node,
    f(t.sistema, { sistema: a.sistema }),
    f(t.canal, { canal: a.canal }),
    f(t.atualizador, { atualizador: a.atualizador }),
    '', t.ultimasLinhas
  ].join('\n')).texto;
  const corpo = tirarSegredos(log || t.vazio).texto;
  const espaco = Math.max(0, max - cabecalho.length - 1);
  return cabecalho + '\n' + (corpo.length > espaco ? corpo.slice(corpo.length - espaco) : corpo);
}

// Liga o registro aos erros do processo, às janelas e processos filhos que morrem e ao console.error do principal.
export function ligarRegistro(r: Registro, app: Pick<import('electron').App, 'on'>): void {
  // uncaughtExceptionMonitor só observa: um 'uncaughtException' tiraria o diálogo de erro fatal do Electron e deixaria o processo vivo em estado ruim.
  process.on('uncaughtExceptionMonitor', (e, origem) => r.gravar(origem + ' ' + format(e)));
  // No principal do Electron 45 a rejeição sem tratamento já só avisa e o processo segue (testado); registrar não muda isso.
  process.on('unhandledRejection', e => r.gravar('unhandledRejection ' + format(e)));
  app.on('render-process-gone', (_e, _c, d) => r.gravar('render-process-gone ' + d.reason + ' (' + d.exitCode + ')'));
  app.on('child-process-gone', (_e, d) => r.gravar('child-process-gone ' + d.type + ' ' + d.reason + ' (' + d.exitCode + ')'));
  const original = console.error.bind(console);
  console.error = (...a: unknown[]) => { r.gravar('error ' + format(...a)); original(...a); };
}
