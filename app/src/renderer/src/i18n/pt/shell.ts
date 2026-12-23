// Textos do shell: barra da janela, sidebar, menus da árvore, conta, entrar, avisos.
export const shell = {
  app: {
    barraLateral: 'Barra lateral', barraLateralDica: 'Barra lateral (Ctrl B)', historico: 'Histórico de telas',
    voltar: 'Voltar', voltarDica: 'Voltar (Alt ←)', avancar: 'Avançar', avancarDica: 'Avançar (Alt →)'
  },
  falha: {
    titulo: 'O Bedrock não conseguiu abrir',
    texto: 'As suas notas continuam na pasta, do jeito que estavam. O motivo foi este:',
    denovo: 'Tentar de novo'
  },
  entrar: {
    senhasDiferentes: 'As duas senhas não são iguais.',
    primeiroTitulo: 'Crie o seu perfil', novoTitulo: 'Novo perfil',
    primeiroTexto: 'O Bedrock guarda as suas frentes, notas e fontes num perfil. Se este computador já tinha dados, eles vêm para este perfil.',
    novoTexto: 'Cada perfil tem as próprias frentes, notas e fontes.',
    nome: 'Nome', email: 'E-mail', senha: 'Senha', opcional: 'opcional', repitaSenha: 'Repita a senha',
    criarEntrar: 'Criar e entrar', voltar: 'Voltar', entrar: 'Entrar', outroPerfil: 'Outro perfil',
    quemEntra: 'Quem está entrando?', comSenha: 'com senha', criarOutro: 'Criar outro perfil',
    nota: 'Os perfis ficam só neste computador. A senha protege a entrada pelo app; os arquivos continuam na sua pasta de dados, como num vault.'
  },
  lado: {
    navegacao: 'Navegação', bedrockInicio: 'Bedrock, início', inicio: 'Início', buscar: 'Buscar', buscarDica: 'Buscar (Ctrl K)',
    grafo: 'Grafo', pendencias: 'Pendências', entrada: 'Entrada',
    chegou: 'O que chegou', paraEscolher: { um: '{n} lugar para escolher', outros: '{n} lugares para escolher' },
    venceSemana: { um: '{n} vence esta semana', outros: '{n} vencem esta semana' },
    criarDica: 'Criar (Alt N)', novo: 'Novo', ordenar: 'Ordenar', recolherTudo: 'Recolher tudo', expandirTudo: 'Expandir tudo',
    frentes: 'Frentes', novaFrente: 'Nova frente', nenhumaFrente: 'Nenhuma frente ainda', projetos: 'Projetos', novoProjeto: 'Novo projeto'
  },
  menus: {
    criar: 'Criar', ordenar: 'Ordenar',
    copiarCaminho: 'Copiar caminho', relativo: 'A partir da pasta do Bedrock', absoluto: 'A partir da raiz do sistema',
    renomear: 'Renomear', historico: 'Histórico de versões', tirarDe: 'Tirar de {lugar}', apagarReticencias: 'Apagar…',
    apagarTitulo: 'Apagar {nome}', apagarPergunta: 'Apagar {nome}?',
    vaiJunto: 'Vai junto o que está dentro: {lista}. Dá para desfazer logo depois.', apagar: 'Apagar', cancelar: 'Cancelar'
  },
  conta: {
    perfilLocal: 'Perfil local', perfilLocalLongo: 'Perfil local, só neste computador', rotuloConta: 'Conta de {nome}', conta: 'Conta',
    configuracoes: 'Configurações', atalhos: 'Atalhos do teclado', fontes: 'Fontes conectadas', temaEscuro: 'Tema escuro', temaClaro: 'Tema claro',
    ajuda: 'Ajuda e sobre', feedback: 'Enviar feedback', sair: 'Sair do perfil'
  },
  controles: {
    leitura: 'Leitura', escuro: 'Usar o tema escuro', claro: 'Usar o tema claro', ajustesLeitura: 'Ajustes de leitura', tamanhoTexto: 'Tamanho do texto', entrelinha: 'Entrelinha'
  },
  aviso: { desfazer: 'Desfazer', fechar: 'Fechar' },
  feedback: {
    botao: 'Feedback',
    titulo: 'Enviar feedback',
    subtitulo: 'Conte o que quebrou, travou ou confundiu no Bedrock. Nada sai deste computador sem o seu clique.',
    fechar: 'Fechar o envio de feedback',
    tipoRotulo: 'Tipo',
    tipos: { bug: 'Bug', ideia: 'Ideia', outro: 'Outro' },
    mensagemRotulo: 'O que aconteceu',
    mensagemPlaceholder: 'Descreva o problema, a sugestão ou o que esperava ver...',
    mensagemExemplo: 'Exemplo do que você escrever acima...',
    semSegredos: 'Tokens e chaves conhecidos são removidos antes do envio.',
    contatoRotulo: 'Contato',
    opcional: 'opcional',
    contatoPlaceholder: 'GitHub, e-mail ou nome',
    incluirDiagnostico: 'Incluir diagnóstico técnico (versão, sistema e últimos erros, sem segredos)',
    verJson: 'Ver exatamente o que será enviado',
    carregandoJson: 'Montando prévia...',
    destino: 'Destino: {url}',
    semServidor: 'Este build ainda não aponta para um servidor de feedback. Você pode copiar o JSON abaixo ou abrir uma issue/Discussão no GitHub.',
    cancelar: 'Cancelar',
    copiarJson: 'Copiar JSON',
    copiadoTitulo: 'JSON copiado',
    copiadoDetalhe: 'O conteúdo exato do feedback foi para a área de transferência.',
    abrirDiscussions: 'Abrir Discussions',
    abrirIssues: 'Abrir issue',
    enviar: 'Enviar feedback',
    enviando: 'Enviando...',
    curta: 'Escreva pelo menos 5 caracteres antes de enviar.',
    erroPadrao: 'Não foi possível enviar o feedback.',
    enviadoTitulo: 'Feedback enviado',
    enviadoDetalhe: 'Obrigado por ajudar a melhorar o Bedrock.',
    enviadoDetalheId: 'Obrigado! Registro #{id} recebido.'
  },
  avisos: {
    titulo: 'Avisos', novos: { um: 'Avisos, {n} novo', outros: 'Avisos, {n} novos' },
    vazio: 'Nada por aqui. Quando uma fonte terminar de ler, ou o agente precisar de você, o aviso chega aqui.', marcarLidos: 'Marcar todos como lidos'
  },
  trilha: {
    inicio: 'Início', grafo: 'Grafo', pendencias: 'Pendências', chegou: 'O que chegou', ladoDe: 'Lugares ao lado de {nome}', ladoDica: 'Lugares ao lado', maisNiveis: 'Mais {n} níveis',
    niveisEscondidos: 'Níveis escondidos', voceEsta: 'Você está em'
  },
  ramos: {
    nomeDe: { nota: 'Nome da nota', subfrente: 'Nome da subfrente', pessoa: 'Nome da pessoa', frente: 'Nome da frente', projeto: 'Nome do projeto' },
    nomeNovoEm: {
      nota: 'Nome da nova nota em {lugar}', subfrente: 'Nome da nova subfrente em {lugar}', pessoa: 'Nome da nova pessoa em {lugar}',
      frente: 'Nome da nova frente em {lugar}', projeto: 'Nome do novo projeto em {lugar}'
    },
    trocarTipo: 'Trocar o tipo (Tab)', jaExiste: 'Já existe {nome}.', jaExisteEm: 'Já existe {nome} em {onde}.', abrir: 'Abrir',
    dica: 'Enter cria · Tab troca o tipo · Esc cancela', dicaUm: 'Enter cria · Esc cancela', novoNome: 'Novo nome de {nome}',
    recolher: 'Recolher {nome}', expandir: 'Expandir {nome}', atalhoDica: 'Atalho: a mesma entidade, que mora em {casa}', atalho: 'atalho',
    mudouNaoAberto: 'Mudou, ainda não aberto', mudouNaoAbertoLeitor: 'mudou, ainda não aberto',
    itens: { um: '{n} item', outros: '{n} itens' }, criarEm: 'Criar em {nome}', criarAqui: 'Criar aqui'
  },
  alca: { largura: 'Largura da barra lateral', dica: 'Arraste para mudar a largura; clique duplo volta ao padrão' },
  arvore: {
    tipos: { nota: 'Nota', subfrente: 'Subfrente', pessoa: 'Pessoa', frente: 'Frente', projeto: 'Projeto' },
    frentes: 'Frentes', projetos: 'Projetos',
    ordemNome: 'Nome', ordemEdicao: 'Última edição', ordemCriacao: 'Criação',
    az: 'A a Z', za: 'Z a A', recentes: 'Recentes primeiro', antigas: 'Antigas primeiro',
    nomes2Mais: '{a}, {b} e mais {n}', nomes2E: '{a} e {b}',
    criou: 'Criou {nome}', criado: {
      nota: 'Nota criada em {lugar}', subfrente: 'Subfrente criada em {lugar}', pessoa: 'Pessoa criada em {lugar}',
      frente: 'Frente criada em {lugar}', projeto: 'Projeto criado em {lugar}'
    },
    agentePropoe: 'O agente vai propor onde ela mora.',
    topoFrentes: 'Frentes (no topo)', soProjetos: 'Só em Projetos', tirarDeDestino: 'Tirar de {nome}', paraTopoFrentes: 'Para o topo de Frentes', para: 'Para {nome}',
    moveu: 'Moveu {nome}', saiuDe: '{nome} saiu de {de}', continuaProjetos: 'Continua em Projetos.', agoraEm: '{nome} agora está em {lugar}',
    saiuDeFrase: 'Saiu de {de}.', foiPara: '{nome} foi para {lugar}', tirou: 'Tirou {nome} de {pai}', continuaEm: 'Continua em {lugar}.',
    renomeou: 'Renomeou {de} para {para}', agoraE: '{de} agora é {para}', apagou: 'Apagou {nome}',
    comDentro: { um: 'Com {n} coisa que estava dentro.', outros: 'Com {n} coisas que estavam dentro.' }, em: 'Em {nome}'
  }
};
