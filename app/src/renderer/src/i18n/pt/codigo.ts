// Textos de codigo (português, a fonte). O inglês, em ../en/codigo.ts, tem o mesmo formato.
// Nos textos com negrito, itálico ou código, <b>, <i> e <code> viram elementos (ui/rico.tsx); {nome} entra por substituição.
export const codigo = {
  estadoPr: { aberta: 'Aberta', entrou: 'Entrou', fechada: 'Fechada sem entrar' },
  checks: { passaram: 'Checks passaram', rodando: 'Checks rodando', falharam: 'Checks falharam' },
  pecas: {
    arquivos: { um: '{n} arquivo', outros: '{n} arquivos' },
    abrirNoGithub: 'Abrir no GitHub'
  },
  diff: {
    aPartirDe: 'A partir da linha {n}',
    comeco: 'Começo do arquivo',
    novo: 'novo',
    resto: { um: 'Mais {n} linha mudou neste arquivo.', outros: 'Mais {n} linhas mudaram neste arquivo.' },
    verNoGithub: 'Ver no GitHub'
  },
  secao: {
    titulo: 'Código',
    lido: 'lido {quando}',
    desligar: 'Desligar',
    lendoPrs: 'Lendo as PRs no GitHub…',
    tentar: 'Tentar de novo',
    semPrs: 'Este repositório ainda não tem PRs.',
    grupos: { aberta: 'Em andamento', entrou: 'Entrou', fechada: 'Fechada sem entrar' },
    vazio: 'Ligue este projeto a um repositório do GitHub para ver as PRs no projeto e dentro das notas. O Bedrock só lê: você não faz push, pull nem nada no Git.'
  },
  ligar: {
    rotuloLigou: 'Ligou {projeto} a {repo}',
    avisoLigou: '{projeto} ligado a {repo}',
    detalheLigou: 'O Bedrock só lê; nada muda no repositório.',
    rotuloDesligou: 'Desligou {projeto} do GitHub',
    avisoDesligou: '{projeto} desligado do GitHub',
    detalheDesligou: 'As PRs saem do projeto; as notas guardam os links.',
    botao: 'Ligar ao GitHub',
    menuRotulo: 'Ligar a um repositório',
    lendo: 'Lendo seus repositórios no GitHub…',
    seus: 'Seus repositórios no GitHub',
    digitar: 'Escrever o nome do repositório',
    semToken: 'Para ver seus repositórios privados aqui, conecte um token com acesso a eles em Configurações > Conexões. ',
    soLe: 'O Bedrock só lê. Push, pull e merge continuam onde estão.',
    formato: 'Use o formato dono/nome, por exemplo facebook/react.',
    campoRotulo: 'Repositório no GitHub, como dono/nome',
    placeholder: 'dono/nome',
    conferindo: 'Conferindo…',
    ligar: 'Ligar',
    cancelar: 'Cancelar'
  },
  ajustes: {
    titulo: 'GitHub',
    texto: 'Só leitura: PRs, arquivos e checks. {estado}',
    conectadoComo: 'conectado como {login}',
    tokenGuardado: 'token guardado',
    semToken: 'sem token: só repositórios públicos',
    ligados: { um: '{n} repositório ligado', outros: '{n} repositórios ligados' },
    testar: 'Testar',
    desconectar: 'Desconectar',
    conectar: 'Conectar',
    tokenRotulo: 'Token do GitHub',
    cancelar: 'Cancelar',
    tokenInteiro: 'Cole o token inteiro: só letras, números, _ e -.',
    avisoTitulo: 'GitHub conectado',
    avisoDetalhe: 'Conectado como {login}. O Bedrock só lê.',
    desconectadoTitulo: 'GitHub desconectado',
    desconectadoDetalhe: 'O token saiu deste computador. Repositórios públicos continuam sendo lidos.',
    tutorialTitulo: 'Como gerar o token (2 minutos)',
    passo1: 'Abra {link}. O caminho no site: <b>Settings</b> › <b>Developer settings</b> › <b>Personal access tokens</b> › <b>Fine-grained tokens</b> › <b>Generate new token</b>.',
    passo2: '<b>Token name:</b> <code>Bedrock</code>. A descrição é opcional.',
    passo3: '<b>Resource owner:</b> a conta dona dos repositórios (se forem de uma organização, escolha a organização).',
    passo4: '<b>Expiration:</b> <code>90 days</code>. Evite <i>No expiration</i>: um token que vence limita o estrago se ele vazar um dia.',
    passo5: '<b>Repository access:</b> <code>Only select repositories</code> e marque só os que você vai ligar a projetos. <i>All repositories</i> também cobre os que você criar no futuro.',
    passo6: '<b>Permissions</b> › <b>Add permissions</b>, todas em <code>Read-only</code>: <code>Contents</code>, <code>Pull requests</code> e <code>Checks</code>. O <code>Metadata</code> entra sozinho. Não marque nenhuma permissão de escrita: o Bedrock só lê.',
    passo7: '<b>Generate token</b>, copie o <code>github_pat_…</code> (o GitHub mostra uma vez só), cole acima e use <b>Testar</b> e depois <b>Conectar</b>.',
    seguroTitulo: 'Como o Bedrock protege o token',
    seguro: {
      cofre: 'Fica cifrado pelo cofre do Windows, só neste computador e só neste perfil, fora da pasta do Bedrock (então não vai para notas, Git nem exportações).',
      uso: 'Quem o usa é o processo principal do app. Ele nunca volta para a tela, não entra no histórico, nos avisos nem no contexto do agente.',
      envio: 'Só é enviado ao GitHub (api.github.com, por HTTPS), e um redirecionamento é recusado.',
      remover: '<b>Desconectar</b> apaga o arquivo. Para invalidar de vez, apague o token no GitHub, na mesma página onde foi criado.'
    }
  }
};
