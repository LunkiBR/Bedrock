// Os canais do IPC e a API mínima que o preload expõe em window.bedrock.
import type { Ajustes, Base, MudancaEntrada, ResultadoMudanca } from './base';
import type { AchadoAgente, AfirmacaoBusca } from './busca';
import type { ListaPendencias } from './pendencias';
import type { Chegada, Evento, Notificacao, PassoHistorico } from './registro';
import type { EdicaoPerfil, EstadoSessao, NovoPerfil } from './perfil';
import type { EstadoIa, Provedor, SalvarIa, TestarIa } from './ia';
import type { EstadoAtualizacao } from './atualizacao';
import type { Acesso, ConflitoNuvem, EscolhaConflito, EstadoNuvem, NovoAcesso, PainelNuvem, PedidoLigar, ResultadoLigar } from './nuvem';
import type { ResultadoDiagnostico } from './diagnostico';
import type { EnvioFeedback, EstadoFeedback, PayloadFeedback, ResultadoFeedback } from './feedback';
import type { EstadoGithub, InfoRepo, ListaPrs, PrDetalhe, PrLinha, ResultadoGithub } from './github';

export const CANAIS = {
  ler: 'base:ler',
  mudar: 'base:mudar',
  desfazer: 'base:desfazer',
  exemplo: 'base:exemplo',
  importarVault: 'base:importar-vault',
  exportar: 'base:exportar',
  apagarTudo: 'base:apagar-tudo',
  ingerir: 'fonte:ingerir',
  tirarFonte: 'fonte:tirar',
  lerAjustes: 'ajustes:ler',
  salvarAjustes: 'ajustes:salvar',
  testarLeitor: 'leitor:testar',
  escolherPasta: 'pasta:escolher',
  abrirPasta: 'pasta:abrir',
  copiarCaminho: 'pasta:copiar-caminho',
  abrirExterno: 'externo:abrir',
  githubEstado: 'github:estado',
  githubSalvarToken: 'github:salvar-token',
  githubTestar: 'github:testar',
  githubRepos: 'github:repos',
  githubRepo: 'github:repo',
  githubPrs: 'github:prs',
  githubPr: 'github:pr',
  githubPrLinha: 'github:pr-linha',
  iaEstado: 'ia:estado',
  iaSalvar: 'ia:salvar',
  iaTestar: 'ia:testar',
  iaRemover: 'ia:remover',
  nuvemEstado: 'nuvem:estado',
  nuvemLigar: 'nuvem:ligar',
  nuvemDesligar: 'nuvem:desligar',
  nuvemAgora: 'nuvem:agora',
  nuvemPainel: 'nuvem:painel',
  nuvemDarAcesso: 'nuvem:dar-acesso',
  nuvemRevogar: 'nuvem:revogar',
  nuvemDesfazer: 'nuvem:desfazer',
  nuvemConflitos: 'nuvem:conflitos',
  nuvemResolver: 'nuvem:resolver',
  nuvemReabrir: 'nuvem:reabrir',
  copiarTexto: 'texto:copiar',
  sessao: 'perfil:sessao',
  entrar: 'perfil:entrar',
  criarPerfil: 'perfil:criar',
  sair: 'perfil:sair',
  editarPerfil: 'perfil:editar',
  trocarSenha: 'perfil:trocar-senha',
  escolherFoto: 'perfil:escolher-foto',
  tirarFoto: 'perfil:tirar-foto',
  historico: 'base:historico',
  desdeOntem: 'base:desde-ontem',
  afirmacoes: 'busca:afirmacoes',
  buscarAgente: 'busca:agente',
  pendencias: 'base:pendencias',
  avisos: 'avisos:listar',
  marcarLidos: 'avisos:marcar-lidos',
  atualizacaoEstado: 'atualizacao:estado',
  atualizacaoProcurar: 'atualizacao:procurar',
  atualizacaoReiniciar: 'atualizacao:reiniciar',
  copiarDiagnostico: 'diagnostico:copiar',
  feedbackEstado: 'feedback:estado',
  feedbackPrevia: 'feedback:previa',
  feedbackEnviar: 'feedback:enviar',
  telaCheia: 'janela:tela-cheia',
  mudou: 'base:mudou',
  avisou: 'avisos:mudou',
  nuvemMudou: 'nuvem:mudou',
  atualizou: 'atualizacao:mudou'
} as const;

export interface ResumoImportacao { notas: number; pastas: number; ignorados: number }
export interface ResultadoTeste { ok: boolean; mensagem: string }

export interface ApiBedrock {
  // Perfis locais. Sem perfil aberto, só estas e os ajustes respondem.
  sessao(): Promise<EstadoSessao>;
  entrar(id: string, senha: string | null): Promise<EstadoSessao>;
  criarPerfil(p: NovoPerfil): Promise<EstadoSessao>;
  sair(): Promise<EstadoSessao>;
  editarPerfil(e: EdicaoPerfil): Promise<EstadoSessao>;
  // nova null tira a senha.
  trocarSenha(atual: string | null, nova: string | null): Promise<EstadoSessao>;
  // A foto é opcional: escolher abre o seletor de imagens (null se cancelou); tirar volta a não ter foto.
  escolherFoto(): Promise<EstadoSessao | null>;
  tirarFoto(): Promise<EstadoSessao>;
  ler(): Promise<Base>;
  mudar(m: MudancaEntrada): Promise<ResultadoMudanca>;
  desfazer(token: string): Promise<Base>;
  exemplo(): Promise<Base>;
  importarVault(): Promise<ResumoImportacao | null>;
  exportar(): Promise<string | null>;
  apagarTudo(): Promise<Base>;
  // Caminhos vêm de arquivos soltos na janela (webUtils no preload) ou do seletor de arquivos.
  ingerir(arquivos: string[] | null, entidade: string | null): Promise<string[]>;
  caminhoDe(arquivo: File): string;
  tirarFonte(id: string): Promise<Base>;
  lerAjustes(): Promise<Ajustes>;
  salvarAjustes(a: Partial<Ajustes>): Promise<Ajustes>;
  testarLeitor(url: string): Promise<ResultadoTeste>;
  // A pasta do Bedrock: trocar pelo seletor (null se cancelou) e abrir no Explorador.
  escolherPasta(): Promise<Ajustes | null>;
  abrirPasta(): Promise<void>;
  // Põe na área de transferência o caminho do arquivo ou da pasta de uma entidade e o devolve.
  copiarCaminho(id: string, absoluto: boolean): Promise<string>;
  abrirExterno(url: string): Promise<void>;
  // GitHub, só leitura. O token fica cifrado no principal; a interface só sabe se existe um.
  githubEstado(): Promise<EstadoGithub>;
  githubSalvarToken(token: string | null): Promise<EstadoGithub>;
  // Testa o token digitado (ou, com null, o guardado) e diz de quem é.
  githubTestar(token: string | null): Promise<ResultadoGithub>;
  githubRepos(): Promise<string[]>;
  githubRepo(repo: string): Promise<InfoRepo>;
  githubPrs(repo: string): Promise<ListaPrs>;
  githubPr(repo: string, numero: number): Promise<PrDetalhe>;
  githubPrLinha(repo: string, numero: number): Promise<PrLinha>;
  // O modelo de IA do Porteiro. A chave entra por iaSalvar e iaTestar e nunca volta.
  iaEstado(): Promise<EstadoIa>;
  iaSalvar(s: SalvarIa): Promise<EstadoIa>;
  iaTestar(t: TestarIa): Promise<ResultadoTeste>;
  iaRemover(provedor: Provedor): Promise<EstadoIa>;
  // O Bedrock na nuvem. A chave entra por nuvemLigar e nunca volta; nuvemAgora(true) confirma uma rodada que apagaria muito.
  nuvemEstado(): Promise<EstadoNuvem>;
  nuvemLigar(p: PedidoLigar): Promise<ResultadoLigar>;
  nuvemDesligar(): Promise<EstadoNuvem>;
  nuvemAgora(confirmarApagar: boolean): Promise<EstadoNuvem>;
  // Quem pode entrar e o que os agentes gravaram, lidos do servidor na hora.
  nuvemPainel(): Promise<PainelNuvem>;
  // Devolve a chave (ou a senha do agente) para mostrar uma vez; nada a guarda.
  nuvemDarAcesso(a: NovoAcesso): Promise<string>;
  nuvemRevogar(a: Pick<Acesso, 'nome' | 'pode'>): Promise<void>;
  nuvemDesfazer(gravacao: number): Promise<PainelNuvem>;
  // Os lugares que mudaram nos dois lados. Resolver devolve o que desfaz a escolha (nuvemReabrir).
  nuvemConflitos(): Promise<ConflitoNuvem[]>;
  nuvemResolver(e: EscolhaConflito): Promise<string>;
  nuvemReabrir(token: string): Promise<void>;
  aoMudarNuvem(cb: (e: EstadoNuvem) => void): () => void;
  copiarTexto(texto: string): Promise<void>;
  // A base mudou do lado do principal (uma fonte terminou de ler, a pasta, o agente). `chegada` diz quais entidades e de quem,
  // quando a mudança veio de fora; null quando foi o próprio app.
  aoMudar(cb: (b: Base, chegada: Chegada | null) => void): () => void;
  // O que aconteceu com uma entidade, do mais novo ao mais velho.
  historico(id: string): Promise<PassoHistorico[]>;
  // As mudanças desde o começo de ontem, de você, da pasta e do agente, para a faixa "Desde ontem" e o ponto de novo.
  desdeOntem(): Promise<Evento[]>;
  // A busca: as decisões e pendências dos estados de projeto, e o que o motor do agente achou (null sem daemon ou sem confiança).
  afirmacoes(): Promise<AfirmacaoBusca[]>;
  buscarAgente(pergunta: string): Promise<AchadoAgente[] | null>;
  // O que falta decidir, perguntar ou esperar em cada projeto, da base inteira (a tela Pendências).
  pendencias(): Promise<ListaPendencias>;
  // Os avisos dentro do app; null em marcarLidos marca todos.
  avisos(): Promise<Notificacao[]>;
  marcarLidos(ids: string[] | null): Promise<Notificacao[]>;
  aoAvisar(cb: (lista: Notificacao[]) => void): () => void;
  // A atualização do app (Configurações > Sobre): procurar devolve o estado depois de procurar; reiniciar instala a já baixada.
  atualizacaoEstado(): Promise<EstadoAtualizacao>;
  atualizacaoProcurar(): Promise<EstadoAtualizacao>;
  atualizacaoReiniciar(): Promise<void>;
  aoAtualizar(cb: (e: EstadoAtualizacao) => void): () => void;
  // Monta o diagnóstico (versões, sistema, atualizador e o fim do registro, sem segredos) e o copia; o texto não volta para a tela.
  copiarDiagnostico(): Promise<ResultadoDiagnostico>;
  // Camada de feedback explícito: estado do servidor configurado, prévia exata do JSON e envio por HTTPS.
  feedbackEstado(): Promise<EstadoFeedback>;
  feedbackPrevia(e: EnvioFeedback): Promise<PayloadFeedback>;
  feedbackEnviar(e: EnvioFeedback): Promise<ResultadoFeedback>;
  // Estado de tela cheia da janela (evita heurística por tamanho que falha com taskbar oculta ou Playwright).
  telaCheia(): Promise<boolean>;
  aoTelaCheia(cb: (cheia: boolean) => void): () => void;
}
