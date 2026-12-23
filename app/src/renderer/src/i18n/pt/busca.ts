// Textos de busca (português, a fonte). O inglês, em ../en/busca.ts, tem o mesmo formato.
export const busca = {
  buscar: 'Buscar',
  placeholder: 'Buscar, ir ou criar',
  // Os grupos da lista de resultados.
  grupo: {
    decisoes: 'Decisões e pendências', notas: 'Dentro das notas', fontes: 'No texto das fontes',
    recentes: 'Abertos há pouco', frentesProjetos: 'Frentes e projetos',
    frente: 'Frentes', projeto: 'Projetos', nota: 'Notas', pessoa: 'Pessoas'
  },
  filtrarAria: 'Filtrar a busca',
  filtro: { tudo: 'Tudo', decisoes: 'Decisões e pendências', notas: 'Notas' },
  soEm: 'Só o que está em {nome}',
  em: 'Em {nome}',
  semana: 'Mudou esta semana',
  resultados: 'Resultados',
  selo: { decisao: 'vigente', em_aberto: 'em aberto', fato: 'fato' },
  substituida: 'substituída',
  trocadaPor: ' · trocada por “{por}”',
  tambemChamado: 'Também chamado',
  nadaCom: 'Nada com “{q}”',
  nessesFiltros: ' nesses filtros',
  tirarFiltros: 'Tire os filtros para buscar em tudo, ou crie a nota agora.',
  semResultado: 'Nenhum título, apelido, decisão, texto de nota ou de fonte tem essas palavras. Confira a grafia, ou crie a nota agora.',
  buscarTudo: 'Buscar em tudo',
  criarNota: 'Criar a nota “{q}” na Entrada',
  // Os comandos do Ctrl K: o título e outras palavras que levam a ele.
  grupoComandos: 'Comandos',
  comandos: {
    nota: { titulo: 'Nova nota', outras: 'criar escrever anotar' },
    projeto: { titulo: 'Novo projeto', outras: 'criar' },
    frente: { titulo: 'Nova frente', outras: 'criar área' },
    inicio: { titulo: 'Ir para o Início', outras: 'abrir começo casa' },
    pendencias: { titulo: 'Ir para Pendências', outras: 'abrir tarefas prazo semana' },
    grafo: { titulo: 'Ir para o Grafo', outras: 'abrir ligações mapa oráculo' },
    chegou: { titulo: 'Ir para O que chegou', outras: 'abrir nuvem agentes conflitos gravaram' },
    nuvem: { titulo: 'Abrir as configurações da nuvem', outras: 'sincronizar celular servidor acesso chave ligar' },
    entrada: { titulo: 'Ir para a Entrada', outras: 'abrir caixa' },
    claro: { titulo: 'Usar o tema claro', outras: 'trocar mudar aparência light branco' },
    escuro: { titulo: 'Usar o tema escuro', outras: 'trocar mudar aparência dark preto' },
    desfazer: { titulo: 'Desfazer a última mudança', outras: 'voltar atrás' },
    lateral: { titulo: 'Mostrar ou esconder a lateral', outras: 'barra recolher abrir' },
    ajustes: { titulo: 'Abrir as Configurações', outras: 'ajustes preferências conta' },
    atalhos: { titulo: 'Ver os atalhos do teclado', outras: 'teclas ajuda' },
    feedback: { titulo: 'Enviar feedback', outras: 'problema ideia ajuda' }
  },
  pe: { escolhe: 'escolhe', abre: 'abre', filtros: 'filtros', fecha: 'fecha' }
};
