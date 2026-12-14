// Textos de historico (português, a fonte). O inglês, em ../en/historico.ts, tem o mesmo formato.
export const historico = {
  campos: {
    titulo: 'título', frase: 'frase', conteudo: 'texto', filhos: 'o que tem dentro', itens: 'resumo', icone: 'ícone', cor: 'cor',
    casa: 'lugar', chefe: 'a quem responde', repo: 'repositório', hierarquia: 'hierarquia', conta: 'conta', atividade: 'atividade',
    arquivo: 'arquivo', tipo: 'tipo'
  } as Record<string, string>,
  titulo: 'Histórico',
  passos: { um: '{n} passo', outros: '{n} passos' },
  nada: 'nada ainda',
  menos: 'Ver menos',
  tudo: 'Ver tudo',
  vazio: 'O que mudar aqui, por você ou pelo agente, fica registrado nesta lista.'
};
