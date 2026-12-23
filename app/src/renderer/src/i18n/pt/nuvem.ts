// Textos do Bedrock na nuvem: Configurações > Nuvem e a tela O que chegou (português, a fonte).
export const nuvem = {
  intro: 'Uma cópia da sua base num servidor seu. Com ela, o Claude do celular e outros agentes leem e anotam mesmo com o computador desligado. É opcional.',
  titulo: 'Bedrock na nuvem',
  desligada: 'Desligada. As notas continuam neste computador, com ou sem a nuvem.',
  usar: 'Usar o Bedrock na nuvem',
  emDia: 'em dia, sincronizou {quando}',
  primeira: 'sincronizando pela primeira vez',
  semResposta: 'sem resposta, tenta de novo sozinha',
  parada: 'parada',
  agora: 'Sincronizar agora',
  sincronizando: 'Sincronizando',
  tudoEmDia: 'Tudo em dia',
  cancelar: 'Cancelar',
  ligar: {
    endereco: 'Endereço da nuvem', exemplo: 'https://bedrock.exemplo.com', chave: 'Chave deste computador',
    explica: 'Quem instalou o servidor cria a chave lá. Ela fica guardada neste computador e só vai para esse endereço.',
    botao: 'Ligar', conferindo: 'Conferindo',
    juntarTitulo: 'Essa nuvem já tem uma base',
    juntarTexto: 'Vão subir {sobe} arquivos e descer {desce}. As duas bases viram uma só, e nada é apagado.',
    juntar: 'Juntar as duas',
    pronta: 'Nuvem ligada', prontaDetalhe: 'Daqui em diante, os dois lados se acertam sozinhos.'
  },
  desligar: {
    menu: 'Desligar a nuvem', pergunta: 'Desligar a nuvem?',
    texto: 'As notas ficam neste computador, e a cópia fica no servidor. Para ligar de novo, você vai precisar de uma chave.',
    botao: 'Desligar', feito: 'Nuvem desligada', feitoDetalhe: 'Nada foi apagado, nem aqui nem no servidor.'
  },
  erro: {
    token: 'A nuvem não aceitou a chave deste computador', tokenTexto: 'Ela pode ter sido revogada. Nada mudou nas suas notas.', trocarChave: 'Trocar a chave',
    apagarLa: '{n} arquivos sairiam da nuvem', apagarAqui: '{n} arquivos sairiam deste computador', apagarSem: 'Muitos arquivos sairiam de uma vez',
    apagarTexto: 'A sincronia parou antes. Se foi você que apagou, confirme. Se não foi, desligue e ligue a nuvem de novo: eles voltam.',
    apagarBotao: 'Confirmar', apagarPergunta: 'Apagar de vez?', apagarMenu: 'Os arquivos que saíram de um lado saem também do outro.', apagar: 'Apagar',
    outro: 'A sincronia parou'
  },
  conflitos: {
    titulo: { um: '1 lugar mudou aqui e na nuvem', outros: '{n} lugares mudaram aqui e na nuvem' },
    texto: 'Ficou o que estava neste computador, e a outra versão está guardada.', escolher: 'Escolher'
  },
  chegouLinha: 'O que os agentes gravaram pela nuvem, com o antes, o depois e o desfazer.',
  ver: 'Ver',
  fora: { um: '1 arquivo fica só neste computador', outros: '{n} arquivos ficam só neste computador' },
  foraTexto: 'O nome não serve para outros sistemas, o arquivo passa de 40 MB ou não abre.',
  acessos: {
    titulo: 'Quem pode entrar', texto: 'Cada um tem a sua chave, e você corta uma sem mexer nas outras.',
    dar: 'Dar acesso', lendo: 'Lendo quem pode entrar', vazio: 'Ninguém além deste computador.', denovo: 'Tentar de novo',
    pode: { leitura: 'só lê', escrita: 'lê e anota', dono: 'sincroniza a base inteira', site: 'entrega textos pelo site' },
    usou: 'usou {quando}', semUso: 'ainda não usou',
    quem: 'Quem é', claude: 'Claude', agente: 'Agente pelo site', computador: 'Outro computador',
    oQue: 'O que pode fazer', anota: 'Ler e anotar', soLe: 'Só ler',
    nome: 'Nome', nomeDica: { claude: 'Claude do trabalho', agente: 'Muse', computador: 'Notebook' }, nomeTexto: 'O nome aparece ao lado de tudo o que ele gravar.',
    nomeTextoPc: 'Ele vai ter a base inteira e poder dar e cortar acessos.',
    criar: 'Criar',
    chaveDe: 'Chave de {nome}. Copie agora: ela não aparece de novo.', senhaDe: 'Senha de {nome}. Copie agora: ela não aparece de novo.',
    copiar: 'Copiar', copiada: 'Copiada', pronto: 'Pronto',
    passosClaude: [
      'No claude.ai, abra <b>Personalizar > Conectores</b> e adicione um conector personalizado.',
      'No endereço, use <code>{endereco}/mcp</code>.',
      'Escolha <b>API key</b> e cole a chave. O conector aparece também no celular.'
    ],
    passosAgente: ['Mande ao agente o endereço <code>{endereco}</code>, o nome <code>{nome}</code> e a senha.', 'Ele entra, lê o que precisa e entrega textos. O que ele gravar aparece em O que chegou.'],
    passosPc: ['No outro computador, abra o Bedrock em <b>Configurações > Nuvem</b> e ligue.', 'Use o endereço <code>{endereco}</code> e cole a chave.'],
    revogar: 'Revogar', revogarPergunta: 'Revogar {nome}?', revogarTexto: 'Ele deixa de entrar na hora. O que já gravou continua na base.',
    revogarPc: 'Se for a chave deste computador, a sincronia para até você pôr outra.',
    revogado: '{nome} não entra mais', revogadoDetalhe: 'O que ele gravou continua na base.'
  },
  chegou: {
    titulo: 'O que chegou',
    paraEscolher: { um: '1 para escolher', outros: '{n} para escolher' },
    sincronizou: 'sincronizou {quando}',
    desligada: 'A nuvem está desligada. Com ela, o que os agentes gravam de longe aparece aqui.', abrirAjustes: 'Abrir as configurações da nuvem',
    vazio: 'Nada chegou ainda. O que um agente gravar pela nuvem aparece aqui.',
    lendo: 'Lendo o que chegou', denovo: 'Tentar de novo',
    grupo: { conflitos: 'Mudou nos dois lados', entregas: 'Ainda não gravado', hoje: 'Hoje', ontem: 'Ontem', antes: 'Antes' },
    situacao: { fila: 'na fila', pergunta: 'esperando resposta', falhou: 'não gravou' },
    situacaoTexto: {
      fila: 'O servidor ainda vai ler este texto e gravar o que ele traz.',
      pergunta: 'Falta uma informação. A pergunta foi para quem entregou, e o resto já pode estar gravado.',
      falhou: 'O servidor não conseguiu gravar este texto. Ele está guardado inteiro.'
    },
    tipos: { decisao: 'Decisão', fato: 'Fato', em_aberto: 'Pendência', nota: 'Nota', estrutura: 'Mudança de lugar', revisao: 'Revisão', outro: 'Registro' },
    tipoEm: '{tipo} em {onde}',
    perguntou: 'Perguntou',
    desfeita: 'desfeita',
    antes: 'Antes', depois: 'Depois', gravou: 'Gravou', entregou: 'O texto que {quem} entregou', entregue: 'Texto entregue',
    onde: 'Onde', secao: 'Seção', quemDisse: 'Quem disse', quando: 'Quando',
    desfazer: 'Desfazer', refazer: 'Refazer', abrir: 'Abrir',
    desfezTitulo: 'Desfeito', refezTitulo: 'Refeito',
    painel: 'Detalhe', painelConflito: 'As duas versões', fechar: 'Fechar o painel', fecharDica: 'Fechar (Esc)',
    qualFica: 'Mudou nos dois lados. Qual fica?', trecho: 'Trecho {i} de {n}. Qual fica?', apagouLegenda: 'Um lado apagou, o outro mudou. Fica ou sai?',
    aqui: 'Neste computador (é o que está valendo)', nuvem: 'Na nuvem', manter: 'Manter', apagar: 'Apagar', nada: 'Nada aqui.', some: 'Sai deste computador e da nuvem.',
    guardar: 'Guardar a escolha', guardada: 'Escolha guardada'
  }
};
