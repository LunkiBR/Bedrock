// Processo principal: dono dos dados e da rede. A interface só fala por IPC, com payload validado.
import { release } from 'node:os';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, nativeTheme, screen, session, shell, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { Ajustes, Base, Mudanca, type Fonte } from '@contrato/base';
import { CANAIS } from '@contrato/ipc';
import { Armazem, baseVazia } from './armazem';
import { EXTENSOES, ingerir, testarLeitor } from './ingestao';
import { exportar, importarVault } from './vault';
import { Avisos, historicoDe } from './registro';
import { avisoDoAgente, desdeOntem } from './atividade';
import { afirmacoes, buscarNoAgente, ligarDaemon } from './busca';
import { pendenciasDaBase } from './pendencias';
import { Pergunta } from '@contrato/busca';
import { Perfis } from './perfis';
import type { NovaNotificacao } from '@contrato/registro';
import exemplo from './exemplo.json';
import icone from '../../resources/icone.png?asset';
import { gravarLugar, lerLugar, lugarInicial, MINIMO } from './janela';
import { NomeRepo, TokenGithub } from '@contrato/github';
import { criarGithub } from './github';
import { carregarToken, guardarToken, tokenAtual } from './github-token';
import { Provedor, SalvarIa, TestarIa } from '@contrato/ia';
import { estadoIa, removerChave, salvarIa, testarIa } from './ia';
import { gravarCartoes, lerCartoes } from './chat';
import { EscolhaConflito, NovoAcesso, PedidoLigar, PodeAcesso } from '@contrato/nuvem';
import { Nuvem } from './nuvem';
import { criarMotor } from './nuvem/motor';
import { criarAtualizacao } from './atualizacao';
import { criarRegistro, ligarRegistro, montarDiagnostico, type Ambiente } from './diagnostico';
import { ResultadoDiagnostico } from '@contrato/diagnostico';
import { EnvioFeedback, EstadoFeedback } from '@contrato/feedback';
import { enviarFeedback, montarPayloadFeedback, urlFeedback, type ContextoFeedback } from './feedback';
import { configurarIdioma, f as fmt, localeMain, plural, tm, validacaoTraduzida } from './i18n';

// Os dados são do perfil aberto: nada é lido nem gravado antes de entrar num perfil.
// Cada perfil tem a sua pasta do Bedrock (as notas em .md) e, no userData, a senha e o token do GitHub.
const perfis = new Perfis(app.getPath('userData'));
interface Sessao { id: string; armazem: Armazem; avisos: Avisos; nuvem: Nuvem }
let sessao: Sessao | null = null;
const aberta = (): Sessao => { if (!sessao) throw new Error(tm().index.perfilPrimeiro); return sessao; };
const arquivoAjustes = join(app.getPath('userData'), 'ajustes.json');
const arquivoJanela = join(app.getPath('userData'), 'janela.json');
let ajustes: Ajustes = Ajustes.parse({});
let janela: BrowserWindow | null = null;

// O Windows agrupa a janela, o atalho do Iniciar e as notificações por este id (o mesmo appId do instalador).
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('com.lunkibr.bedrock');

const DEV = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL;

// Só a nossa própria página chama o IPC.
function daJanela(e: IpcMainInvokeEvent): void {
  const url = e.senderFrame?.url ?? '';
  const ok = DEV ? url.startsWith(process.env.ELECTRON_RENDERER_URL ?? '\0') : url.startsWith('file://');
  if (!ok || e.sender !== janela?.webContents) throw new Error('IPC de origem desconhecida');
}

function lidar<A extends unknown[], R>(canal: string, f: (...a: A) => Promise<R> | R): void {
  ipcMain.handle(canal, async (e, ...a) => {
    daJanela(e);
    // Um erro de validação chega à tela como a frase da primeira falha, não como o JSON do zod.
    try { return await f(...(a as A)); } catch (erro) {
      if (erro instanceof z.ZodError) throw new Error(validacaoTraduzida(erro.issues[0]?.message ?? tm().validacao.invalidos));
      throw erro;
    }
  });
}

// Uma leitura que termina depois de trocar de perfil grava no perfil dela, mas não mostra nada na tela do outro.
function avisar(s: Sessao, b: Base): void { if (sessao === s) janela?.webContents.send(CANAIS.mudou, b, null); }

// A pasta do Bedrock do primeiro perfil; os outros ganham "<ela> <nome>". Em desenvolvimento, BEDROCK_PASTA a troca
// (scripts/ver.mjs usa uma pasta descartável). Uma pasta já escolhida nos ajustes de antes dos perfis vale para o primeiro.
let pastaDeAntes = '';
const pastaPadrao = (): string => (!app.isPackaged && process.env.BEDROCK_PASTA) || pastaDeAntes || join(app.getPath('home'), 'Bedrock');

// Abre a pasta do Bedrock de um perfil: o armazém vigia a pasta e os avisos moram em .bedrock.
// A pasta de dados antiga do perfil (base.json) é convertida uma vez.
async function abrirArmazem(id: string, pasta: string): Promise<Omit<Sessao, 'id'>> {
  // O que chegou por fora vai à interface com os ids e a origem; o que o agente gravou vira também um aviso que abre a entidade.
  const armazem: Armazem = new Armazem(pasta, (b, chegou) => {
    const s = sessao;
    if (s?.armazem !== armazem) return;
    janela?.webContents.send(CANAIS.mudou, b, chegou ? { ids: chegou.ids, origem: chegou.origem } : null);
    if (chegou?.linhas.length) notificar(s, avisoDoAgente(chegou.linhas, b)).catch((e: unknown) => console.error('Bedrock: não consegui avisar', e));
  });
  await armazem.abrir(join(perfis.pastaDe(id), 'dados'));
  // O daemon do MCP demora a carregar o índice: liga já, para a primeira busca o encontrar.
  ligarDaemon(pasta).catch((e: unknown) => console.error('Bedrock: não consegui ligar o daemon do MCP', e));
  const avisos = new Avisos(join(armazem.interna, 'avisos.json'));
  await avisos.abrir();
  // Carregado à parte: num arquivo próprio, o cliente nunca se confunde com o programa que o Electron abriu e não roda a linha de comando dele.
  const { dirDaNuvem } = await import('../../../nuvem/cliente.mjs');
  const daqui = (): Sessao | null => (sessao?.armazem === armazem ? sessao : null);
  const nuvem = new Nuvem({
    armazem, dir: dirDaNuvem(pasta), motor: criarMotor(),
    aoMudar: e => { if (daqui()) janela?.webContents.send(CANAIS.nuvemMudou, e); },
    avisar: n => { const s = daqui(); if (s) notificar(s, n).catch((e: unknown) => console.error('Bedrock: não consegui avisar', e)); }
  });
  return { armazem, avisos, nuvem };
}

const devMod = Object.values(
  import.meta.glob<{ registrarDev?: (cfg: { lidar: <A extends unknown[], R>(c: string, f: (...a: A) => Promise<R> | R) => void; urlFeedback: () => string | null; pastaPerfil: () => string | null }) => void }>('../dev/main.ts', { eager: true })
)[0];

// A pasta é do perfil e os cartões moram onde o MCP lê (chat.ts): o arquivo de ajustes não guarda nenhum dos dois.
async function gravarAjustes(): Promise<void> { await writeFile(arquivoAjustes, JSON.stringify({ ...ajustes, pasta: '', cartoesEscrita: undefined }, null, 1), 'utf8'); }

// Um aviso para o usuário, guardado e mostrado em Avisos, na barra.
async function notificar(s: Sessao, n: NovaNotificacao): Promise<void> {
  const lista = await s.avisos.adicionar(n);
  if (sessao === s) janela?.webContents.send(CANAIS.avisou, lista);
}

async function lerAjustes(): Promise<void> {
  try { ajustes = Ajustes.parse(JSON.parse(await readFile(arquivoAjustes, 'utf8'))); } catch { ajustes = Ajustes.parse({}); }
  ajustes = { ...ajustes, cartoesEscrita: await lerCartoes() };
}

const fonteDoTema = (): 'system' | 'light' | 'dark' => ajustes.tema === 'sistema' ? 'system' : ajustes.tema === 'rasa' ? 'light' : 'dark';
const fundoDaJanela = (): string => nativeTheme.shouldUseDarkColors ? '#0b0b15' : '#f4f4f9';
// Os botões do sistema ficam na barra superior da janela (.janela-barra), com a mesma cor do chão do app.
const barraDaJanela = (): Electron.TitleBarOverlayOptions => ({ color: fundoDaJanela(), symbolColor: nativeTheme.shouldUseDarkColors ? '#eaeaf3' : '#191928', height: 32 });

// Capturas de teste (scripts/ver.mjs): a janela abre fora da tela, sem barra de tarefas e sem roubar o foco.
const OCULTA = !app.isPackaged && process.env.BEDROCK_OCULTA === '1';
// Fora da tela, o Windows daria a janela por coberta e o Chromium pararia de pintar.
if (OCULTA) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

async function criarJanela(): Promise<void> {
  // A principal primeiro: é nela que a janela abre quando o lugar salvo não existe mais.
  const telas = [screen.getPrimaryDisplay(), ...screen.getAllDisplays().filter(d => d.id !== screen.getPrimaryDisplay().id)].map(d => d.workArea);
  const lugar = OCULTA ? null : lugarInicial(await lerLugar(arquivoJanela), telas);
  janela = new BrowserWindow({
    ...(lugar ? { x: lugar.x, y: lugar.y, width: lugar.width, height: lugar.height } : { x: -32000, y: -32000, width: 1320, height: 900, skipTaskbar: true }),
    minWidth: MINIMO.width, minHeight: MINIMO.height, show: false,
    title: 'Bedrock', icon: icone,
    backgroundColor: fundoDaJanela(),
    autoHideMenuBar: true,
    // A barra de título é a do app (.janela-barra); os botões do sistema ficam por cima, à direita no Windows.
    // No Mac os semáforos ficam à esquerda, no centro da linha da barra do painel (8 + 19 px), e o logo da lateral abre espaço para eles.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 16, y: 20 } } : { titleBarOverlay: barraDaJanela() }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
      spellcheck: true, devTools: !app.isPackaged
    }
  });
  janela.once('ready-to-show', () => {
    if (!janela) return;
    if (OCULTA) { janela.showInactive(); return; }
    if (lugar?.maximizada) janela.maximize();
    janela.show();
    if (lugar?.cheia) janela.setFullScreen(true);
  });
  // Ao voltar para a janela, confere na hora se algo mudou na pasta do Bedrock por fora.
  janela.on('focus', () => {
    const s = sessao;
    if (s) void s.armazem.sincronizar().catch((e: unknown) => console.error('Bedrock: erro ao sincronizar no foco', e));
  });
  // Ao fechar, guarda o tamanho normal (o de antes de maximizar) e se estava maximizada ou em tela cheia.
  janela.on('close', () => {
    if (!janela || OCULTA) return;
    const b = janela.getNormalBounds();
    gravarLugar(arquivoJanela, { ...b, maximizada: janela.isMaximized(), cheia: janela.isFullScreen() });
  });
  // F11 alterna a tela cheia, como num navegador.
  janela.on('enter-full-screen', () => janela?.webContents.send(CANAIS.telaCheia, true));
  janela.on('leave-full-screen', () => janela?.webContents.send(CANAIS.telaCheia, false));
  janela.webContents.on('before-input-event', (ev, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.control && !input.alt && !input.meta) {
      ev.preventDefault();
      janela?.setFullScreen(!janela.isFullScreen());
    }
  });
  // Nada abre dentro do app: link externo vai para o navegador, e a janela nunca navega para fora.
  janela.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' }; });
  janela.webContents.on('will-navigate', (e, url) => { if (url !== janela?.webContents.getURL()) e.preventDefault(); });
  if (DEV) void janela.loadURL(process.env.ELECTRON_RENDERER_URL as string);
  else void janela.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

const registro = criarRegistro(join(app.getPath('userData'), 'logs'));
ligarRegistro(registro, app);
const github = criarGithub({ token: tokenAtual });
// A versão nova vira um aviso no perfil aberto, uma vez por versão.
const atualizacao = criarAtualizacao({
  token: tokenAtual,
  beta: () => ajustes.receberBeta,
  enviar: e => janela?.webContents.send(CANAIS.atualizou, e),
  registrar: registro.gravar,
  achou: versao => {
    const s = sessao, titulo = fmt(tm().index.novaVersao, { versao });
    if (!s || s.avisos.todos().some(n => n.tipo === 'atualizacao' && n.titulo === titulo)) return;
    notificar(s, { tipo: 'atualizacao', titulo, detalhe: tm().index.novaVersaoDetalhe })
      .catch((e: unknown) => console.error('Bedrock: não consegui avisar', e));
  }
});
const numeroPr = z.number().int().positive();

async function entrar(id: string): Promise<void> {
  await sair();
  const pasta = await perfis.pastaBedrock(id, pastaPadrao());
  const s: Sessao = { id, ...(await abrirArmazem(id, pasta)) };
  await carregarToken(join(perfis.pastaDe(id), 'github.token'));
  github.limpar();
  sessao = s;
  ajustes = { ...ajustes, pasta };
  // A tela não espera a nuvem: o que ela souber chega por nuvemMudou.
  s.nuvem.abrir().catch((e: unknown) => console.error('Bedrock: não consegui abrir a nuvem', e));
  // O token do perfil é o que baixa as versões novas.
  void atualizacao.procurar();
}

async function sair(): Promise<void> {
  const s = sessao;
  sessao = null;
  ajustes = { ...ajustes, pasta: '' };
  s?.nuvem.fechar();
  await s?.armazem.fechar();
  await carregarToken(null);
  github.limpar();
}

const ingerindo = new Map<string, Promise<Fonte>>();

function registrar(): void {
  // Perfis: entrar, criar, sair e mudar o próprio perfil. Errar a senha recusa e faz esperar depois de várias vezes.
  const idPerfil = z.string().min(1).max(100);
  const senhaOuNada = z.string().max(200).nullable();
  lidar(CANAIS.sessao, () => perfis.estado(sessao?.id ?? null));
  lidar(CANAIS.entrar, async (id: unknown, senha: unknown) => {
    const i = idPerfil.parse(id);
    await perfis.entrar(i, senhaOuNada.parse(senha));
    await entrar(i);
    return perfis.estado(i);
  });
  lidar(CANAIS.criarPerfil, async (novo: unknown) => {
    const id = await perfis.criar(novo);
    await entrar(id);
    return perfis.estado(id);
  });
  lidar(CANAIS.sair, async () => { await perfis.esquecer(); await sair(); return perfis.estado(null); });
  lidar(CANAIS.editarPerfil, async (e: unknown) => { const s = aberta(); await perfis.editar(s.id, e); return perfis.estado(s.id); });
  // A foto: o recorte quadrado do meio da imagem escolhida, em 256 px, como JPEG. Sem foto, não há avatar.
  lidar(CANAIS.escolherFoto, async () => {
    const s = aberta();
    if (!janela) return null;
    const r = await dialog.showOpenDialog(janela, { title: tm().index.dialogoFoto, properties: ['openFile'], filters: [{ name: tm().index.filtroImagens, extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }] });
    const arquivo = r.filePaths[0];
    if (r.canceled || !arquivo) return null;
    const img = nativeImage.createFromPath(arquivo);
    const { width, height } = img.getSize();
    if (img.isEmpty() || !width || !height) throw new Error(tm().index.imagemNaoAbriu);
    const lado = Math.min(width, height);
    const quadrada = img.crop({ x: Math.floor((width - lado) / 2), y: Math.floor((height - lado) / 2), width: lado, height: lado }).resize({ width: 256, height: 256, quality: 'best' });
    await perfis.definirFoto(s.id, 'data:image/jpeg;base64,' + quadrada.toJPEG(88).toString('base64'));
    return perfis.estado(s.id);
  });
  lidar(CANAIS.tirarFoto, async () => { const s = aberta(); await perfis.definirFoto(s.id, null); return perfis.estado(s.id); });
  lidar(CANAIS.trocarSenha, async (atual: unknown, nova: unknown) => {
    const s = aberta();
    await perfis.trocarSenha(s.id, senhaOuNada.parse(atual), nova);
    return perfis.estado(s.id);
  });

  lidar(CANAIS.ler, () => aberta().armazem.atual());
  lidar(CANAIS.mudar, (m: unknown) => aberta().armazem.mudar(Mudanca.parse(m)));
  lidar(CANAIS.desfazer, (t: unknown) => aberta().armazem.desfazer(z.uuid().parse(t)));
  lidar(CANAIS.exemplo, () => aberta().armazem.trocarTudo(Base.parse(exemplo), tm().index.rotuloExemplo));
  lidar(CANAIS.apagarTudo, () => aberta().armazem.trocarTudo(baseVazia(), tm().index.rotuloApagou));

  lidar(CANAIS.importarVault, async () => {
    const s = aberta();
    if (!janela) return null;
    const r = await dialog.showOpenDialog(janela, { title: tm().index.dialogoVault, properties: ['openDirectory'] });
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta) return null;
    const imp = await importarVault(pasta, s.armazem.atual());
    await s.armazem.trocarTudo(imp.base, fmt(tm().index.rotuloVault, { pasta }));
    avisar(s, s.armazem.atual());
    await notificar(s, { tipo: 'importacao', titulo: fmt(tm().index.avisoVault, { nome: basename(pasta) }), detalhe: fmt(tm().index.vaultDetalhe, { notas: plural(imp.notas, tm().index.nota), pastas: plural(imp.pastas, tm().index.pasta) }) });
    return { notas: imp.notas, pastas: imp.pastas, ignorados: imp.ignorados };
  });

  lidar(CANAIS.exportar, async () => {
    const s = aberta();
    if (!janela) return null;
    const r = await dialog.showOpenDialog(janela, { title: tm().index.dialogoExportar, properties: ['openDirectory', 'createDirectory'] });
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta) return null;
    return (await exportar(s.armazem.atual(), pasta)).pasta;
  });

  lidar(CANAIS.ingerir, async (lista: unknown, ent: unknown) => {
    let caminhos = z.array(z.string().min(1).max(4000)).max(200).nullable().parse(lista);
    const entidade = z.string().max(200).nullable().parse(ent);
    const s = aberta();
    if (entidade !== null && !s.armazem.atual().entidades[entidade]) throw new Error(fmt(tm().index.entidadeNaoExiste, { id: entidade }));
    if (caminhos === null) {
      if (!janela) return [];
      const r = await dialog.showOpenDialog(janela, { title: tm().index.dialogoFontes, properties: ['openFile', 'multiSelections'], filters: [{ name: tm().index.filtroFontes, extensions: EXTENSOES }] });
      if (r.canceled) return [];
      caminhos = r.filePaths;
    }
    const ids: string[] = [];
    for (const c of caminhos) {
      // Lê em segundo plano; a interface acompanha pelas mudanças da base.
      const p = ingerir(c, entidade, s.armazem.pastaFontes, ajustes.leitorUrl, async f => {
        const antes = s.armazem.atual().fontes[f.id]?.estado;
        avisar(s, await s.armazem.guardarFonte(f));
        if (f.estado !== 'lendo' && f.estado !== antes) {
          const ok = f.estado === 'pronta';
          await notificar(s, { tipo: 'fonte', titulo: fmt(ok ? tm().index.leu : tm().index.naoLeu, { nome: f.nome }), detalhe: f.erro ?? plural(f.paginas, tm().index.paginas), ...(f.entidade ? { entidade: f.entidade } : {}), ...(ok ? {} : { erro: true }) });
        }
      }, s.armazem.atual().fontes)
        .catch(async (e: Error) => {
          await notificar(s, { tipo: 'fonte', titulo: fmt(tm().index.naoAdicionou, { nome: basename(c) }), detalhe: e.message.replace(basename(c) + ': ', ''), erro: true, ...(entidade ? { entidade } : {}) });
          throw e;
        });
      ingerindo.set(c, p);
      void p.finally(() => ingerindo.delete(c)).catch(() => undefined);
      ids.push(c);
    }
    return ids;
  });
  lidar(CANAIS.tirarFonte, (id: unknown) => aberta().armazem.tirarFonte(z.string().max(200).parse(id)));

  lidar(CANAIS.lerAjustes, () => ajustes);
  lidar(CANAIS.salvarAjustes, async (parcial: unknown) => {
    // Só o que veio muda: o partial() do zod 4 aplicaria os padrões de tudo que faltou e apagaria o resto.
    // A pasta só muda pelo seletor (escolherPasta).
    const novos = Ajustes.parse({ ...ajustes, ...z.record(z.string(), z.unknown()).parse(parcial), pasta: ajustes.pasta });
    // Os cartões primeiro: se o arquivo do MCP não gravar, nada muda e a tela mostra o erro.
    if (novos.cartoesEscrita !== ajustes.cartoesEscrita) await gravarCartoes(novos.cartoesEscrita);
    const mudouBeta = novos.receberBeta !== ajustes.receberBeta;
    ajustes = novos;
    nativeTheme.themeSource = fonteDoTema();
    if (process.platform !== 'darwin') janela?.setTitleBarOverlay(barraDaJanela());
    janela?.setBackgroundColor(fundoDaJanela());
    await gravarAjustes();
    if (mudouBeta) void atualizacao.procurar();
    return ajustes;
  });
  // Trocar a pasta do perfil: abre a outra pasta (o que estiver nela vira a base) e fecha a de antes.
  lidar(CANAIS.escolherPasta, async () => {
    const s = aberta();
    if (!janela) return null;
    const r = await dialog.showOpenDialog(janela, { title: tm().index.dialogoPasta, defaultPath: ajustes.pasta, properties: ['openDirectory', 'createDirectory'] });
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta || !isAbsolute(pasta) || pasta === ajustes.pasta) return null;
    perfis.conferirPasta(s.id, pasta);
    const novo = await abrirArmazem(s.id, pasta);
    const { armazem: velho, nuvem: nuvemVelha } = s;
    Object.assign(s, novo);
    nuvemVelha.fechar();
    await velho.fechar();
    await perfis.definirPasta(s.id, pasta);
    ajustes = { ...ajustes, pasta };
    avisar(s, s.armazem.atual());
    janela.webContents.send(CANAIS.avisou, s.avisos.todos());
    await s.nuvem.abrir();
    return ajustes;
  });
  lidar(CANAIS.abrirPasta, async () => {
    const erro = await shell.openPath(aberta().armazem.raiz);
    if (erro) throw new Error(fmt(tm().index.naoAbriuPasta, { erro }));
  });
  // Copiar caminho (botão direito na árvore): relativo à pasta do Bedrock, com /, ou o absoluto do sistema.
  lidar(CANAIS.copiarCaminho, (id: unknown, absoluto: unknown) => {
    const a = aberta().armazem, abs = a.caminhoDe(z.string().min(1).max(200).parse(id));
    if (!abs) throw new Error(tm().index.semArquivo);
    const texto = z.boolean().parse(absoluto) ? abs : relative(a.raiz, abs).split(sep).join('/');
    clipboard.writeText(texto);
    return texto;
  });
  lidar(CANAIS.testarLeitor, (url: unknown) => testarLeitor(z.url({ protocol: /^https?$/ }).parse(url)));
  lidar(CANAIS.abrirExterno, async (url: unknown) => { await shell.openExternal(z.url({ protocol: /^https$/ }).parse(url)); });

  lidar(CANAIS.historico, (id: unknown) => historicoDe(aberta().armazem.historico, z.string().min(1).max(200).parse(id)));
  lidar(CANAIS.desdeOntem, () => desdeOntem(aberta().armazem.historico));
  lidar(CANAIS.afirmacoes, () => afirmacoes(aberta().armazem.interna));
  lidar(CANAIS.buscarAgente, (pergunta: unknown) => {
    const a = aberta().armazem;
    return buscarNoAgente(a.raiz, Pergunta.parse(pergunta), rel => a.idDoCaminho(rel));
  });
  lidar(CANAIS.pendencias, () => { const a = aberta().armazem; return pendenciasDaBase(a.interna, a.atual(), rel => a.idDoCaminho(rel)); });
  lidar(CANAIS.avisos, () => aberta().avisos.todos());
  lidar(CANAIS.marcarLidos, (ids: unknown) => aberta().avisos.marcarLidos(z.array(z.string().max(100)).max(500).nullable().parse(ids)));

  // GitHub, só leitura. O token nunca sai do principal.
  lidar(CANAIS.githubEstado, () => ({ conectado: tokenAtual() !== null }));
  lidar(CANAIS.githubSalvarToken, async (t: unknown) => {
    aberta();
    await guardarToken(z.union([TokenGithub, z.null()]).parse(t));
    github.limpar();
    void atualizacao.procurar();
    return { conectado: tokenAtual() !== null };
  });
  lidar(CANAIS.githubTestar, (t: unknown) => github.testar(z.union([TokenGithub, z.null()]).parse(t)));
  lidar(CANAIS.githubRepos, () => github.repos());
  lidar(CANAIS.githubRepo, (r: unknown) => github.repo(NomeRepo.parse(r)));
  lidar(CANAIS.githubPrs, (r: unknown) => github.prs(NomeRepo.parse(r)));
  lidar(CANAIS.githubPr, (r: unknown, n: unknown) => github.pr(NomeRepo.parse(r), numeroPr.parse(n)));
  lidar(CANAIS.githubPrLinha, (r: unknown, n: unknown) => github.prLinha(NomeRepo.parse(r), numeroPr.parse(n)));

  // A atualização do app: o estado, procurar agora e instalar a versão já baixada (fecha e abre de novo).
  lidar(CANAIS.atualizacaoEstado, () => atualizacao.estado());
  lidar(CANAIS.atualizacaoProcurar, async () => { await atualizacao.procurar(); return atualizacao.estado(); });
  lidar(CANAIS.atualizacaoReiniciar, () => atualizacao.reiniciar());
  const ambienteAtual = (): Ambiente => {
    const u = atualizacao.estado();
    return {
      app: app.getVersion(), electron: process.versions.electron, node: process.versions.node,
      sistema: process.platform + ' ' + process.arch + ' ' + release(), canal: ajustes.receberBeta ? tm().diagnostico.beta : tm().diagnostico.estavel,
      atualizador: u.fase + (u.nova ? fmt(tm().diagnostico.nova, { versao: u.nova }) : '') + (u.mensagem ? ', ' + u.mensagem : '')
    };
  };
  const contextoFeedback = (): ContextoFeedback => ({
    ambiente: ambienteAtual(),
    idioma: localeMain(),
    tema: ajustes.tema,
    log: registro.ultimas()
  });
  const destinoFeedback = (): string | null => urlFeedback(import.meta.env.MAIN_VITE_FEEDBACK_URL, process.env.BEDROCK_FEEDBACK_URL, app.isPackaged);
  lidar(CANAIS.copiarDiagnostico, () => {
    clipboard.writeText(montarDiagnostico(ambienteAtual(), registro.ultimas()));
    return ResultadoDiagnostico.parse({ ok: true });
  });
  lidar(CANAIS.feedbackEstado, () => {
    const destino = destinoFeedback();
    return EstadoFeedback.parse({ disponivel: destino !== null, destino });
  });
  lidar(CANAIS.feedbackPrevia, (e: unknown) => montarPayloadFeedback(EnvioFeedback.parse(e), contextoFeedback()));
  lidar(CANAIS.feedbackEnviar, async (e: unknown) => {
    const entrada = EnvioFeedback.parse(e);
    const destino = destinoFeedback();
    if (!destino) return { ok: false, erro: tm().feedback.semServidor };
    return enviarFeedback(destino, montarPayloadFeedback(entrada, contextoFeedback()));
  });

  // O estado real de tela cheia da janela, para o CSS esconder o espaço dos botões do sistema só em F11.
  lidar(CANAIS.telaCheia, () => janela?.isFullScreen() ?? false);

  // O modelo de IA do Porteiro. A chave vai do campo direto para o cofre do Windows e não volta para a tela.
  lidar(CANAIS.iaEstado, () => { aberta(); return estadoIa(); });
  lidar(CANAIS.iaSalvar, (s: unknown) => { aberta(); return salvarIa(SalvarIa.parse(s)); });
  lidar(CANAIS.iaTestar, (t: unknown) => { aberta(); return testarIa(TestarIa.parse(t)); });
  lidar(CANAIS.iaRemover, (p: unknown) => { aberta(); return removerChave(Provedor.parse(p)); });

  // O Bedrock na nuvem. A chave vai do campo para o cofre e não volta para a tela; o segredo de um acesso novo passa por ela uma vez.
  lidar(CANAIS.nuvemEstado, () => aberta().nuvem.estado());
  lidar(CANAIS.nuvemLigar, (p: unknown) => aberta().nuvem.ligar(PedidoLigar.parse(p)));
  lidar(CANAIS.nuvemDesligar, () => aberta().nuvem.desligar());
  lidar(CANAIS.nuvemAgora, (c: unknown) => aberta().nuvem.agora(z.boolean().parse(c)));
  lidar(CANAIS.nuvemPainel, () => aberta().nuvem.painel());
  lidar(CANAIS.nuvemDarAcesso, (a: unknown) => aberta().nuvem.darAcesso(NovoAcesso.parse(a)));
  lidar(CANAIS.nuvemRevogar, (a: unknown) => aberta().nuvem.revogar(z.object({ nome: z.string().min(1).max(200), pode: PodeAcesso }).parse(a)));
  lidar(CANAIS.nuvemDesfazer, (n: unknown) => aberta().nuvem.desfazer(z.number().int().positive().parse(n)));
  lidar(CANAIS.nuvemConflitos, () => aberta().nuvem.conflitos());
  lidar(CANAIS.nuvemResolver, async (e: unknown) => {
    const s = aberta(), token = await s.nuvem.resolver(EscolhaConflito.parse(e));
    avisar(s, s.armazem.atual());
    return token;
  });
  lidar(CANAIS.nuvemReabrir, async (t: unknown) => { const s = aberta(); await s.nuvem.reabrir(z.uuid().parse(t)); avisar(s, s.armazem.atual()); });
  lidar(CANAIS.copiarTexto, (t: unknown) => { clipboard.writeText(z.string().min(1).max(4000).parse(t)); });

  if (!app.isPackaged || import.meta.env.MAIN_VITE_FEED === 'dev') {
    devMod?.registrarDev?.({ lidar, urlFeedback: destinoFeedback, pastaPerfil: () => (sessao ? perfis.pastaDe(sessao.id) : null) });
  }
}

// Uma instância só: a segunda janela traz a primeira para a frente.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
  app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', ev => ev.preventDefault()));
  void app.whenReady().then(async () => {
    // O idioma vem dos ajustes (lidos a cada uso, pois a variável é trocada ao salvar) ou, em "sistema", do Windows.
    configurarIdioma(() => ajustes.idioma, () => app.getLocale());
    // Nenhuma permissão do navegador (câmera, notificações, localização...).
    session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    await lerAjustes();
    pastaDeAntes = ajustes.pasta;
    ajustes = { ...ajustes, pasta: '' };
    nativeTheme.themeSource = fonteDoTema();
    // O sistema trocou de claro para escuro (ou o usuário escolheu um tema): a barra e o fundo da janela acompanham.
    nativeTheme.on('updated', () => { if (process.platform !== 'darwin') janela?.setTitleBarOverlay(barraDaJanela()); janela?.setBackgroundColor(fundoDaJanela()); });
    // Quem usou por último entra direto, a não ser que tenha senha e tenha clicado em Sair; senão o app abre na escolha de perfil.
    await perfis.abrir();
    const direto = perfis.entradaDireta();
    if (direto) await entrar(direto);
    registrar();
    await criarJanela();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { sessao?.nuvem.fechar(); void sessao?.armazem.fechar(); });
}
