// Textos de ajustes (português, a fonte). O inglês, em ../en/ajustes.ts, tem o mesmo formato.
// Nos textos com negrito, itálico ou código, <b>, <i> e <code> viram elementos (ui/rico.tsx); {nome} entra por substituição.
export const ajustes = {
  janela: {
    rotulo: 'Configurações',
    secoesRotulo: 'Seções das configurações',
    titulo: 'Configurações',
    fechar: 'Fechar as configurações',
    secoes: { conta: 'Conta', aparencia: 'Aparência', conexoes: 'Conexões', nuvem: 'Nuvem', atalhos: 'Atalhos', dados: 'Dados', sobre: 'Sobre' }
  },
  atalhos: {
    buscar: 'Buscar',
    novo: 'Criar uma coisa nova',
    desfazer: 'Desfazer a última ação',
    fechar: 'Fechar, ou subir um nível',
    abrir: 'Abrir o que está em foco',
    lateral: 'Recolher ou abrir a lateral',
    configuracoes: 'Abrir as configurações',
    atalhos: 'Ver os atalhos'
  },
  aparencia: {
    idioma: { titulo: 'Idioma', texto: 'Sistema segue o idioma do computador.', rotulo: 'Idioma', sistema: 'Sistema', pt: 'Português', en: 'English' },
    tema: { titulo: 'Tema', texto: 'Sistema acompanha o claro ou escuro do Windows.', rotulo: 'Tema', sistema: 'Sistema', escuro: 'Escuro', claro: 'Claro' },
    tamanho: { titulo: 'Tamanho do texto', texto: 'Vale para as notas e as telas.', rotulo: 'Tamanho do texto' },
    entrelinha: { titulo: 'Entrelinha', texto: 'O espaço entre as linhas do texto.', rotulo: 'Entrelinha' }
  },
  conexoes: {
    intro: 'O que o Bedrock lê e onde ele guarda o que aprende.',
    vault: {
      titulo: 'Vault do Obsidian',
      texto: 'Traz as notas de um vault: as pastas viram frentes e os arquivos .md viram notas. Os arquivos do vault ficam como estão.',
      lendo: 'Lendo o vault',
      conectar: 'Conectar um vault'
    },
    leitor: {
      titulo: 'Leitor de documentos',
      texto: 'Granite-Docling, no PC ou no VPS, lê PDFs escaneados, imagens e tabelas. Vazio: só PDFs com texto. {estado}',
      rotulo: 'Endereço do leitor de documentos',
      testar: 'Testar',
      invalido: 'use um endereço http:// ou https://',
      testando: 'testando',
      naoTestado: 'não testado',
      desligado: 'desligado, só PDFs com texto'
    },
    sessoes: {
      titulo: 'Sessões do Claude Code',
      texto: 'O agente aprende com as sessões e entrega contexto a elas sem você pedir. {estado}',
      lendo: 'lendo',
      pausado: 'pausado',
      rotulo: 'Ler as sessões do Claude Code'
    },
    cartoes: {
      titulo: 'Cartões no chat',
      texto: 'Um cartão no chat do Claude a cada nota que o agente grava. Desligado, ele conta no texto o que gravou, e o deck de revisão aparece sempre. Vale ao reabrir o Claude.',
      rotulo: 'Mostrar um cartão a cada escrita do agente'
    }
  },
  vault: {
    titulo: 'Vault conectado',
    detalhe: '{notas} e {pastas}{ignorados}.',
    notas: { um: '{n} nota', outros: '{n} notas' },
    pastas: { um: '{n} pasta', outros: '{n} pastas' },
    ignorados: { um: ', {n} arquivo ignorado', outros: ', {n} arquivos ignorados' }
  },
  dados: {
    pasta: {
      titulo: 'Pasta do Bedrock',
      texto: 'As notas em arquivos .md, nas pastas das frentes e dos projetos. O que você mudar por lá aparece aqui.',
      abrir: 'Abrir no Explorador',
      trocar: 'Trocar'
    },
    exportar: {
      titulo: 'Exportar as notas',
      texto: 'As notas em Markdown, nas pastas das frentes e dos projetos. A indexação e o que o agente aprendeu ficam no Bedrock.',
      botao: 'Exportar',
      avisoTitulo: 'Exportação pronta',
      avisoDetalhe: 'As notas estão em {pasta}, nas pastas das frentes e dos projetos.'
    },
    apagar: {
      titulo: 'Apagar os dados do servidor',
      texto: 'Apaga o que o Bedrock guarda: notas, fontes, índice, afirmações e histórico. Os arquivos do seu vault ficam onde estão. Não dá para desfazer.',
      botao: 'Apagar do servidor',
      menuRotulo: 'Confirmar',
      pergunta: 'Apagar do servidor?',
      aviso: 'As notas, as fontes, o índice, as afirmações e o histórico saem do Bedrock. O vault fica como está. Não dá para desfazer.',
      cancelar: 'Cancelar',
      avisoTitulo: 'Dados do servidor apagados',
      avisoDetalhe: 'O Bedrock volta ao começo. O vault ficou como estava.'
    }
  },
  sobre: {
    versao: 'Bedrock {versao}',
    texto: 'As versões estáveis saem por tag, e as beta a cada push na main. {estado}',
    semGithub: 'conecte o GitHub para receber versões novas',
    abrirConexoes: 'Abrir Conexões',
    procurando: 'procurando versão nova',
    procurandoBotao: 'Procurando',
    baixando: 'baixando a {nova}, {pct}%',
    baixandoBotao: 'Baixando',
    pronta: 'a {nova} está pronta e entra quando você fechar o app',
    reiniciar: 'Reiniciar e atualizar',
    tentar: 'Tentar de novo',
    emDia: 'em dia',
    emDiaQuando: 'em dia, procurou {quando}',
    procurar: 'Procurar atualização',
    diagnostico: {
      titulo: 'Diagnóstico',
      texto: 'Se algo quebrar, copie e mande: versões, sistema e o fim do registro de erros, sem senhas nem chaves.',
      botao: 'Copiar diagnóstico'
    },
    feedback: {
      titulo: 'Feedback',
      texto: 'Mande bugs, ideias ou o que confundiu você, com prévia do JSON antes do envio.',
      botao: 'Enviar feedback'
    },
    beta: {
      titulo: 'Receber versões beta',
      texto: 'As novidades chegam antes, com mais chance de erro. Desligado, só chegam as versões estáveis.',
      rotulo: 'Receber versões beta'
    }
  },
  conta: {
    sair: 'Sair',
    foto: {
      titulo: 'Foto',
      texto: 'Opcional. Sem foto, o app não mostra avatar nenhum. A imagem fica só neste computador.',
      trocar: 'Trocar a foto',
      escolher: 'Escolher uma foto',
      tirar: 'Tirar'
    },
    nome: { titulo: 'Nome', rotulo: 'Nome' },
    email: { titulo: 'E-mail', texto: 'Opcional. Fica só neste computador.', rotulo: 'E-mail' },
    senha: {
      titulo: 'Senha',
      com: 'O app pede a senha ao abrir este perfil.',
      sem: 'Sem senha, o app abre direto neste perfil.',
      trocarOuTirar: 'Trocar ou tirar',
      por: 'Pôr senha',
      naoIguais: 'As duas senhas não são iguais.',
      atual: 'Senha atual',
      nova: 'Nova senha',
      repita: 'Repita a nova senha',
      trocar: 'Trocar senha',
      tirar: 'Tirar a senha',
      cancelar: 'Cancelar'
    }
  },
  ia: {
    titulo: 'Modelo de IA',
    texto: 'O Porteiro usa para dividir as anotações longas em afirmações curtas. A chave e a conta são suas. {estado}',
    soWindows: 'por enquanto, só no Windows',
    comChave: '{modelo}, chave {doNome} guardada',
    semChave: 'sem chave: o Porteiro não roda',
    testar: 'Testar',
    trocar: 'Trocar',
    configurar: 'Configurar',
    remover: 'Remover',
    provedor: 'Provedor',
    custo: 'O Porteiro usa o {modelo}, o modelo mais barato {doNome} que faz esse trabalho: cerca de US$ {valor} a cada mil anotações.',
    chaveRotulo: 'Chave de API {doNome}',
    guardada: 'Chave guardada; cole outra para trocar',
    salvar: 'Salvar',
    cancelar: 'Cancelar',
    chaveInteira: 'Cole a chave inteira, como ela aparece no site {doNome}.',
    avisoTitulo: 'Modelo de IA guardado',
    avisoDetalhe: 'O Porteiro passa a usar o {modelo}.',
    removidaTitulo: 'Chave removida',
    removidaDetalhe: 'A chave {doNome} saiu deste computador. O Porteiro para até você colocar outra.',
    tutorialTitulo: 'Como criar a chave {doNome}',
    passoAbra: 'Abra {link} e entre na sua conta.',
    passoCredito: 'Ponha crédito na conta, se ela ainda não tiver: a chave funciona, mas o provedor recusa os pedidos sem saldo.',
    passoCole: 'Cole a chave acima, use <b>Testar</b> e depois <b>Salvar</b>.',
    passos: {
      anthropic: '<b>Create key</b>, dê o nome <code>Bedrock</code> e copie a chave <code>sk-ant-…</code> (ela aparece uma vez só).',
      openai: '<b>Create new secret key</b>, dê o nome <code>Bedrock</code>, deixe as permissões em <b>All</b> ou só <b>Responses</b> e <b>Models</b>, e copie a chave <code>sk-proj-…</code>.',
      gemini: '<b>Create API key</b>, escolha um projeto do Google Cloud e copie a chave <code>AIza…</code>.'
    },
    seguroTitulo: 'Como o Bedrock protege a chave',
    seguro: {
      cofre: 'Fica cifrada pelo cofre do Windows, só neste computador e só para o seu usuário do Windows, fora da pasta do Bedrock (então não vai para notas, Git nem exportações).',
      uso: 'Quem a usa é o Porteiro, na hora de chamar o modelo. Ela nunca volta para a tela, não entra no histórico, nos avisos nem no contexto do agente.',
      envio: 'Só é enviada {aoNome}, por HTTPS, e um redirecionamento é recusado.',
      remover: '<b>Remover</b> apaga o arquivo. Para invalidar de vez, apague a chave no site do provedor.'
    }
  }
};
