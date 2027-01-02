// A atualização do app: cada push na main vira uma versão nos Releases do GitHub, e o app instalado a procura, baixa e instala.
// Só sai do principal para a interface; nada daqui é entrada.

export type FaseAtualizacao =
  // Em desenvolvimento, ou num Mac com o app gerado em casa (sem a assinatura da Apple), não há como trocar o app sozinho.
  | 'indisponivel'
  // O repositório é privado: sem o token do GitHub não dá para ler as versões.
  | 'sem-github'
  | 'em-dia' | 'procurando' | 'baixando' | 'pronta' | 'erro';

export interface EstadoAtualizacao {
  fase: FaseAtualizacao;
  // A versão instalada e, quando há, a nova.
  versao: string;
  nova: string | null;
  pct: number;
  // Quando procurou pela última vez (ISO), para "procurou há 5 min".
  procurouEm: string | null;
  mensagem: string | null;
}
