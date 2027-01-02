// A atualização do app instalado: procura nos Releases do GitHub (um Action publica uma versão estável a cada tag v*
// e uma beta, pre-release, a cada push na main), baixa sozinho e instala ao fechar o app, ou na hora por "Reiniciar e atualizar".
// Há dois feeds, escolhidos no build por MAIN_VITE_FEED: o público (LunkiBR/Bedrock, sem token, o padrão) e o de desenvolvimento
// (LunkiBR/bedrock-dev, privado), que só o build do repositório de desenvolvimento usa e baixa com o token do GitHub do perfil.
import { app } from 'electron';
import electronUpdater from 'electron-updater';
import type { EstadoAtualizacao } from '@contrato/atualizacao';
import { f, tm } from './i18n';

const { autoUpdater } = electronUpdater;
const HORA = 60 * 60 * 1000;

export type Feed = 'publico' | 'dev';
const FEED: Feed = import.meta.env.MAIN_VITE_FEED === 'dev' ? 'dev' : 'publico';

// Onde procurar. O de desenvolvimento é privado e precisa do token; sem ele não há onde procurar.
export function alvoDo(feed: Feed, token: string | null): Parameters<typeof autoUpdater.setFeedURL>[0] | null {
  if (feed === 'publico') return { provider: 'github', owner: 'LunkiBR', repo: 'Bedrock' };
  return token ? { provider: 'github', owner: 'LunkiBR', repo: 'bedrock-dev', private: true, token } : null;
}

interface Dependencias {
  // Só o feed de desenvolvimento usa o token do GitHub do perfil.
  token: () => string | null;
  feed?: Feed;
  macAssinado?: boolean;
  // O ajuste "receber versões beta" (Configurações > Sobre).
  beta: () => boolean;
  enviar: (e: EstadoAtualizacao) => void;
  // Uma versão nova achada: vira aviso em Avisos.
  achou: (versao: string) => void;
  // O registro local de erros (Copiar diagnóstico).
  registrar: (texto: string) => void;
}

// Troca o app sozinho quem veio dos Releases: o Windows e o Mac assinado pela Apple. O Mac recusa atualizar um app sem essa
// assinatura, então só o build do versao.yml, que assina, liga MAIN_VITE_MAC_ASSINADO. Em desenvolvimento o app roda do checkout.
const MAC_ASSINADO = import.meta.env.MAIN_VITE_MAC_ASSINADO === 'sim';
const motivo = (macAssinado: boolean): string | null =>
  !app.isPackaged ? tm().atualizacao.emDesenvolvimento
    : process.platform === 'win32' || (process.platform === 'darwin' && macAssinado) ? null
      : tm().atualizacao.noMac;

// Com o feed privado o electron-updater ignora o canal e só lê latest.yml (latest-mac.yml no Mac): o que separa beta de estável é a flag
// de pre-release do Release. Com allowPrerelease ele escolhe o pre-release mais novo mesmo havendo uma estável mais nova,
// então o beta olha antes só a estável (que só entra se for mais nova que a instalada) e depois os pre-releases.
// Não se usa autoUpdater.channel: ele liga allowDowngrade, e a estável rebaixaria quem está no beta.
export const passosDeBusca = (beta: boolean): boolean[] => beta ? [false, true] : [false];

// A frase para a tela, sem a pilha que o electron-updater põe na mensagem.
export function frase(e: unknown, feed: Feed = FEED): string {
  const m = e instanceof Error ? e.message : String(e);
  const t = tm().atualizacao;
  if (/\b(401|403|404)\b|Bad credentials|Not Found/i.test(m)) return feed === 'dev' ? t.tokenDev : t.semReleases;
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|net::ERR_/i.test(m)) return t.semConexao;
  if (/ERR_UPDATER_LATEST_VERSION_NOT_FOUND|ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/.test(m)) return t.semVersao;
  return f(t.falhou, { erro: (m.split('\n')[0] ?? m).slice(0, 200) });
}

export function criarAtualizacao(dep: Dependencias): { estado: () => EstadoAtualizacao; procurar: () => Promise<void>; reiniciar: () => void } {
  const feed = dep.feed ?? FEED, semTroca = (): string | null => motivo(dep.macAssinado ?? MAC_ASSINADO);
  let e: EstadoAtualizacao = { fase: 'em-dia', versao: app.getVersion(), nova: null, pct: 0, procurouEm: null, mensagem: null };
  if (semTroca()) e.fase = 'indisponivel';
  const mudar = (p: Partial<EstadoAtualizacao>): void => { e = { ...e, ...p }; dep.enviar(e); };

  // Beta desligado com uma -beta baixada (ou terminando de baixar): ela não pode instalar ao fechar o app.
  const descartarBeta = (): void => {
    autoUpdater.autoInstallOnAppQuit = false;
    mudar({ fase: 'em-dia', nova: null, pct: 0 });
  };

  if (e.fase !== 'indisponivel') {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    const reg = (n: string) => (...a: unknown[]): void => dep.registrar('updater ' + n + ' ' + a.map(String).join(' '));
    autoUpdater.logger = { info: reg('info'), warn: reg('warn'), error: reg('error'), debug: reg('debug') };
    autoUpdater.on('checking-for-update', () => mudar({ fase: 'procurando', mensagem: null }));
    autoUpdater.on('update-not-available', () => mudar({ fase: 'em-dia', nova: null, procurouEm: new Date().toISOString() }));
    autoUpdater.on('update-available', i => { autoUpdater.autoInstallOnAppQuit = true; mudar({ fase: 'baixando', nova: i.version, pct: 0, procurouEm: new Date().toISOString() }); dep.achou(i.version); });
    autoUpdater.on('download-progress', p => mudar({ fase: 'baixando', pct: Math.floor(p.percent) }));
    autoUpdater.on('update-downloaded', i => {
      if (!dep.beta() && i.version.includes('-')) descartarBeta();
      else mudar({ fase: 'pronta', nova: i.version, pct: 100 });
    });
    autoUpdater.on('error', err => mudar({ fase: 'erro', mensagem: frase(err, feed) }));
    setInterval(() => { void procurar(); }, HORA).unref();
  }

  async function buscarUma(beta: boolean): Promise<void> {
    if (e.fase === 'indisponivel' || e.fase === 'baixando' || e.fase === 'pronta') return;
    const alvo = alvoDo(feed, feed === 'dev' ? dep.token() : null);
    if (!alvo) { mudar({ fase: 'sem-github', mensagem: null }); return; }
    autoUpdater.setFeedURL(alvo);
    // O erro também chega pelo evento 'error', que já põe a frase no estado.
    for (const preRelease of passosDeBusca(beta)) {
      autoUpdater.allowPrerelease = preRelease;
      try { if ((await autoUpdater.checkForUpdates())?.isUpdateAvailable) return; } catch (err) { mudar({ fase: 'erro', mensagem: frase(err, feed) }); }
    }
  }

  // Uma busca por vez: chamadas durante uma busca esperam a mesma promessa, e se o ajuste "receber betas" mudou
  // nesse meio tempo ela roda de novo com o valor novo.
  let busca: Promise<void> | null = null;
  function procurar(): Promise<void> {
    return busca ??= (async () => {
      try {
        let beta: boolean;
        do {
          beta = dep.beta();
          // Beta desligado com uma -beta já baixada: ela não pode instalar ao fechar o app; volta a procurar só a estável.
          if (!beta && e.fase === 'pronta' && e.nova?.includes('-')) descartarBeta();
          await buscarUma(beta);
        } while (beta !== dep.beta());
      } finally { busca = null; }
    })();
  }

  return {
    estado: () => e.fase === 'indisponivel' ? { ...e, mensagem: semTroca() } : e,
    procurar,
    // Fecha, instala em silêncio e abre de novo.
    reiniciar: () => { if (e.fase === 'pronta') autoUpdater.quitAndInstall(true, true); }
  };
}
