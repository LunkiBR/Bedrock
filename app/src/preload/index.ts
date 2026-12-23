// A única ponte entre a interface e o sistema: funções nomeadas, nada de ipcRenderer cru.
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Base } from '@contrato/base';
import type { Chegada, Notificacao } from '@contrato/registro';
import type { EstadoAtualizacao } from '@contrato/atualizacao';
import type { EstadoNuvem } from '@contrato/nuvem';
import { CANAIS, type ApiBedrock } from '@contrato/ipc';

const api: ApiBedrock = {
  sessao: () => ipcRenderer.invoke(CANAIS.sessao),
  entrar: (id, senha) => ipcRenderer.invoke(CANAIS.entrar, id, senha),
  criarPerfil: p => ipcRenderer.invoke(CANAIS.criarPerfil, p),
  sair: () => ipcRenderer.invoke(CANAIS.sair),
  editarPerfil: e => ipcRenderer.invoke(CANAIS.editarPerfil, e),
  trocarSenha: (a, n) => ipcRenderer.invoke(CANAIS.trocarSenha, a, n),
  escolherFoto: () => ipcRenderer.invoke(CANAIS.escolherFoto),
  tirarFoto: () => ipcRenderer.invoke(CANAIS.tirarFoto),
  ler: () => ipcRenderer.invoke(CANAIS.ler),
  mudar: m => ipcRenderer.invoke(CANAIS.mudar, m),
  desfazer: t => ipcRenderer.invoke(CANAIS.desfazer, t),
  exemplo: () => ipcRenderer.invoke(CANAIS.exemplo),
  importarVault: () => ipcRenderer.invoke(CANAIS.importarVault),
  exportar: () => ipcRenderer.invoke(CANAIS.exportar),
  apagarTudo: () => ipcRenderer.invoke(CANAIS.apagarTudo),
  ingerir: (arquivos, entidade) => ipcRenderer.invoke(CANAIS.ingerir, arquivos, entidade),
  caminhoDe: f => webUtils.getPathForFile(f),
  tirarFonte: id => ipcRenderer.invoke(CANAIS.tirarFonte, id),
  lerAjustes: () => ipcRenderer.invoke(CANAIS.lerAjustes),
  salvarAjustes: a => ipcRenderer.invoke(CANAIS.salvarAjustes, a),
  testarLeitor: url => ipcRenderer.invoke(CANAIS.testarLeitor, url),
  escolherPasta: () => ipcRenderer.invoke(CANAIS.escolherPasta),
  abrirPasta: () => ipcRenderer.invoke(CANAIS.abrirPasta),
  copiarCaminho: (id, absoluto) => ipcRenderer.invoke(CANAIS.copiarCaminho, id, absoluto),
  abrirExterno: url => ipcRenderer.invoke(CANAIS.abrirExterno, url),
  githubEstado: () => ipcRenderer.invoke(CANAIS.githubEstado),
  githubSalvarToken: t => ipcRenderer.invoke(CANAIS.githubSalvarToken, t),
  githubTestar: t => ipcRenderer.invoke(CANAIS.githubTestar, t),
  githubRepos: () => ipcRenderer.invoke(CANAIS.githubRepos),
  githubRepo: r => ipcRenderer.invoke(CANAIS.githubRepo, r),
  githubPrs: r => ipcRenderer.invoke(CANAIS.githubPrs, r),
  githubPr: (r, n) => ipcRenderer.invoke(CANAIS.githubPr, r, n),
  githubPrLinha: (r, n) => ipcRenderer.invoke(CANAIS.githubPrLinha, r, n),
  iaEstado: () => ipcRenderer.invoke(CANAIS.iaEstado),
  iaSalvar: s => ipcRenderer.invoke(CANAIS.iaSalvar, s),
  iaTestar: t => ipcRenderer.invoke(CANAIS.iaTestar, t),
  iaRemover: p => ipcRenderer.invoke(CANAIS.iaRemover, p),
  nuvemEstado: () => ipcRenderer.invoke(CANAIS.nuvemEstado),
  nuvemLigar: p => ipcRenderer.invoke(CANAIS.nuvemLigar, p),
  nuvemDesligar: () => ipcRenderer.invoke(CANAIS.nuvemDesligar),
  nuvemAgora: confirmar => ipcRenderer.invoke(CANAIS.nuvemAgora, confirmar),
  nuvemPainel: () => ipcRenderer.invoke(CANAIS.nuvemPainel),
  nuvemDarAcesso: a => ipcRenderer.invoke(CANAIS.nuvemDarAcesso, a),
  nuvemRevogar: a => ipcRenderer.invoke(CANAIS.nuvemRevogar, a),
  nuvemDesfazer: n => ipcRenderer.invoke(CANAIS.nuvemDesfazer, n),
  nuvemConflitos: () => ipcRenderer.invoke(CANAIS.nuvemConflitos),
  nuvemResolver: e => ipcRenderer.invoke(CANAIS.nuvemResolver, e),
  nuvemReabrir: t => ipcRenderer.invoke(CANAIS.nuvemReabrir, t),
  aoMudarNuvem: cb => {
    const f = (_: unknown, e: EstadoNuvem) => cb(e);
    ipcRenderer.on(CANAIS.nuvemMudou, f);
    return () => ipcRenderer.off(CANAIS.nuvemMudou, f);
  },
  copiarTexto: t => ipcRenderer.invoke(CANAIS.copiarTexto, t),
  aoMudar: cb => {
    const f = (_: unknown, b: Base, c: Chegada | null) => cb(b, c ?? null);
    ipcRenderer.on(CANAIS.mudou, f);
    return () => ipcRenderer.off(CANAIS.mudou, f);
  },
  historico: id => ipcRenderer.invoke(CANAIS.historico, id),
  desdeOntem: () => ipcRenderer.invoke(CANAIS.desdeOntem),
  afirmacoes: () => ipcRenderer.invoke(CANAIS.afirmacoes),
  buscarAgente: pergunta => ipcRenderer.invoke(CANAIS.buscarAgente, pergunta),
  pendencias: () => ipcRenderer.invoke(CANAIS.pendencias),
  avisos: () => ipcRenderer.invoke(CANAIS.avisos),
  marcarLidos: ids => ipcRenderer.invoke(CANAIS.marcarLidos, ids),
  aoAvisar: cb => {
    const f = (_: unknown, l: Notificacao[]) => cb(l);
    ipcRenderer.on(CANAIS.avisou, f);
    return () => ipcRenderer.off(CANAIS.avisou, f);
  },
  atualizacaoEstado: () => ipcRenderer.invoke(CANAIS.atualizacaoEstado),
  atualizacaoProcurar: () => ipcRenderer.invoke(CANAIS.atualizacaoProcurar),
  atualizacaoReiniciar: () => ipcRenderer.invoke(CANAIS.atualizacaoReiniciar),
  copiarDiagnostico: () => ipcRenderer.invoke(CANAIS.copiarDiagnostico),
  feedbackEstado: () => ipcRenderer.invoke(CANAIS.feedbackEstado),
  feedbackPrevia: e => ipcRenderer.invoke(CANAIS.feedbackPrevia, e),
  feedbackEnviar: e => ipcRenderer.invoke(CANAIS.feedbackEnviar, e),
  telaCheia: () => ipcRenderer.invoke(CANAIS.telaCheia),
  aoTelaCheia: cb => {
    const f = (_: unknown, cheia: boolean) => cb(cheia);
    ipcRenderer.on(CANAIS.telaCheia, f);
    return () => ipcRenderer.off(CANAIS.telaCheia, f);
  },
  aoAtualizar: cb => {
    const f = (_: unknown, e: EstadoAtualizacao) => cb(e);
    ipcRenderer.on(CANAIS.atualizou, f);
    return () => ipcRenderer.off(CANAIS.atualizou, f);
  }
};

const devPreload = Object.values(
  import.meta.glob<{ exporDev?: () => void }>('../dev/preload.ts', { eager: true })
)[0];

contextBridge.exposeInMainWorld('bedrock', api);
devPreload?.exporDev?.();
