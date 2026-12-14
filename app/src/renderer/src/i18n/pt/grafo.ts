// Textos de grafo (português, a fonte). O inglês, em ../en/grafo.ts, tem o mesmo formato.
export const grafo = {
  vazio: 'Nenhuma frente ainda. Crie uma frente e os projetos dela aparecem aqui, ligados entre si.',
  titulo: 'Como o seu contexto se liga',
  projetosSoltos: 'Projetos',
  projetos: { um: '{n} projeto', outros: '{n} projetos' },
  notas: { um: '{n} nota', outros: '{n} notas' },
  links: { um: '{n} link', outros: '{n} links' },
  mencoes: { um: '{n} menção', outros: '{n} menções' },
  e: ' e ',
  deTotal: '{n} de {total}',
  nenhumProjeto: 'nenhum projeto',
  // A linha de status sob o título.
  statusTecnica: 'aparece em {projetos}. Clique de novo no filtro, ou aperte Esc, para limpar.',
  statusFrente: ': {projetos} e {notas}. Clique num projeto para abri-lo; Esc volta para todas as frentes.',
  statusPadrao: 'Cada coluna é uma frente, com os projetos dela. Passe o mouse para ver com quem cada um se liga; clique numa frente ou num projeto para abrir.',
  filtrarTecnica: 'Filtrar por técnica',
  arvore: 'Suas frentes e os projetos de cada uma',
  voce: 'Você',
  fechar: 'Fechar {nome}',
  abrir: 'Abrir {nome}',
  semProjetos: 'Sem projetos nesta frente ainda.',
  semLigacao: 'Nenhuma ligação com outro projeto ainda.',
  // O porquê de uma ligação: o que a sustenta.
  liga: '{de} liga a {para}',
  ligaMais: '{de} liga a {para}, e mais {mais}',
  cita: '{de} cita {para} sem link',
  citaMais: '{de} cita {para} sem link, e mais {mais}'
};
