// Textos do shell em inglês: o mesmo formato do português (../pt/shell.ts).
import type { shell as ptTextos } from '../pt/shell';

export const shell: typeof ptTextos = {
  app: {
    barraLateral: 'Sidebar', barraLateralDica: 'Sidebar (Ctrl B)', historico: 'Screen history',
    voltar: 'Back', voltarDica: 'Back (Alt ←)', avancar: 'Forward', avancarDica: 'Forward (Alt →)'
  },
  falha: {
    titulo: 'Bedrock could not open',
    texto: 'Your notes are still in the folder, just as they were. This is what happened:',
    denovo: 'Try again'
  },
  entrar: {
    senhasDiferentes: 'The two passwords do not match.',
    primeiroTitulo: 'Create your profile', novoTitulo: 'New profile',
    primeiroTexto: 'Bedrock keeps your fronts, notes and sources in a profile. If this computer already had data, it moves into this profile.',
    novoTexto: 'Each profile has its own fronts, notes and sources.',
    nome: 'Name', email: 'Email', senha: 'Password', opcional: 'optional', repitaSenha: 'Repeat the password',
    criarEntrar: 'Create and sign in', voltar: 'Back', entrar: 'Sign in', outroPerfil: 'Another profile',
    quemEntra: 'Who is signing in?', comSenha: 'password', criarOutro: 'Create another profile',
    nota: 'Profiles stay on this computer only. The password protects entry through the app; your files stay in your data folder, like in a vault.'
  },
  lado: {
    navegacao: 'Navigation', bedrockInicio: 'Bedrock, home', inicio: 'Home', buscar: 'Search', buscarDica: 'Search (Ctrl K)',
    grafo: 'Graph', pendencias: 'Open items', entrada: 'Inbox',
    chegou: 'What arrived', paraEscolher: { um: '{n} place to choose', outros: '{n} places to choose' },
    venceSemana: { um: '{n} due this week', outros: '{n} due this week' },
    criarDica: 'Create (Alt N)', novo: 'New', ordenar: 'Sort', recolherTudo: 'Collapse all', expandirTudo: 'Expand all',
    frentes: 'Fronts', novaFrente: 'New front', nenhumaFrente: 'No fronts yet', projetos: 'Projects', novoProjeto: 'New project'
  },
  menus: {
    criar: 'Create', ordenar: 'Sort',
    copiarCaminho: 'Copy path', relativo: 'From the Bedrock folder', absoluto: 'From the system root',
    renomear: 'Rename', historico: 'Version history', tirarDe: 'Remove from {lugar}', apagarReticencias: 'Delete…',
    apagarTitulo: 'Delete {nome}', apagarPergunta: 'Delete {nome}?',
    vaiJunto: 'Everything inside goes with it: {lista}. You can undo right after.', apagar: 'Delete', cancelar: 'Cancel'
  },
  conta: {
    perfilLocal: 'Local profile', perfilLocalLongo: 'Local profile, on this computer only', rotuloConta: 'Account of {nome}', conta: 'Account',
    configuracoes: 'Settings', atalhos: 'Keyboard shortcuts', fontes: 'Connected sources', temaEscuro: 'Dark theme', temaClaro: 'Light theme',
    ajuda: 'Help and about', feedback: 'Send feedback', sair: 'Sign out of profile'
  },
  controles: {
    leitura: 'Reading', escuro: 'Use the dark theme', claro: 'Use the light theme', ajustesLeitura: 'Reading settings', tamanhoTexto: 'Text size', entrelinha: 'Line spacing'
  },
  aviso: { desfazer: 'Undo', fechar: 'Close' },
  feedback: {
    botao: 'Feedback',
    titulo: 'Send feedback',
    subtitulo: 'Tell us what broke, stalled or confused you in Bedrock. Nothing leaves your computer without your click.',
    fechar: 'Close feedback dialog',
    tipoRotulo: 'Type',
    tipos: { bug: 'Bug', ideia: 'Idea', outro: 'Other' },
    mensagemRotulo: 'What happened',
    mensagemPlaceholder: 'Describe the issue, suggestion or what you expected...',
    mensagemExemplo: 'Example of what you write above...',
    semSegredos: 'Known tokens and keys are stripped before sending.',
    contatoRotulo: 'Contact',
    opcional: 'optional',
    contatoPlaceholder: 'GitHub, email or name',
    incluirDiagnostico: 'Include technical diagnostics (version, system and recent errors, without secrets)',
    verJson: 'See exactly what will be sent',
    carregandoJson: 'Building preview...',
    destino: 'Destination: {url}',
    semServidor: 'This build does not point to a feedback server yet. You can copy the JSON below or open a GitHub Discussion or issue.',
    cancelar: 'Cancel',
    copiarJson: 'Copy JSON',
    copiadoTitulo: 'JSON copied',
    copiadoDetalhe: 'The exact feedback payload was copied to the clipboard.',
    abrirDiscussions: 'Open Discussions',
    abrirIssues: 'Open issue',
    enviar: 'Send feedback',
    enviando: 'Sending...',
    curta: 'Write at least 5 characters before sending.',
    erroPadrao: 'Could not send feedback.',
    enviadoTitulo: 'Feedback sent',
    enviadoDetalhe: 'Thank you for helping improve Bedrock.',
    enviadoDetalheId: 'Thank you! Entry #{id} received.'
  },
  avisos: {
    titulo: 'Notifications', novos: { um: 'Notifications, {n} new', outros: 'Notifications, {n} new' },
    vazio: 'Nothing here. When a source finishes reading, or the agent needs you, the notification shows up here.', marcarLidos: 'Mark all as read'
  },
  trilha: {
    inicio: 'Home', grafo: 'Graph', pendencias: 'Open items', chegou: 'What arrived', ladoDe: 'Places next to {nome}', ladoDica: 'Places next to it', maisNiveis: '{n} more levels',
    niveisEscondidos: 'Hidden levels', voceEsta: 'You are in'
  },
  ramos: {
    nomeDe: { nota: 'Note name', subfrente: 'Subfront name', pessoa: 'Person name', frente: 'Front name', projeto: 'Project name' },
    nomeNovoEm: {
      nota: 'Name of the new note in {lugar}', subfrente: 'Name of the new subfront in {lugar}', pessoa: 'Name of the new person in {lugar}',
      frente: 'Name of the new front in {lugar}', projeto: 'Name of the new project in {lugar}'
    },
    trocarTipo: 'Change the type (Tab)', jaExiste: '{nome} already exists.', jaExisteEm: '{nome} already exists in {onde}.', abrir: 'Open',
    dica: 'Enter creates · Tab changes type · Esc cancels', dicaUm: 'Enter creates · Esc cancels', novoNome: 'New name for {nome}',
    recolher: 'Collapse {nome}', expandir: 'Expand {nome}', atalhoDica: 'Shortcut: the same entity, which lives in {casa}', atalho: 'shortcut',
    mudouNaoAberto: 'Changed, not opened yet', mudouNaoAbertoLeitor: 'changed, not opened yet',
    itens: { um: '{n} item', outros: '{n} items' }, criarEm: 'Create in {nome}', criarAqui: 'Create here'
  },
  alca: { largura: 'Sidebar width', dica: 'Drag to change the width; double-click resets it' },
  arvore: {
    tipos: { nota: 'Note', subfrente: 'Subfront', pessoa: 'Person', frente: 'Front', projeto: 'Project' },
    frentes: 'Fronts', projetos: 'Projects',
    ordemNome: 'Name', ordemEdicao: 'Last edited', ordemCriacao: 'Created',
    az: 'A to Z', za: 'Z to A', recentes: 'Newest first', antigas: 'Oldest first',
    nomes2Mais: '{a}, {b} and {n} more', nomes2E: '{a} and {b}',
    criou: 'Created {nome}', criado: {
      nota: 'Note created in {lugar}', subfrente: 'Subfront created in {lugar}', pessoa: 'Person created in {lugar}',
      frente: 'Front created in {lugar}', projeto: 'Project created in {lugar}'
    },
    agentePropoe: 'The agent will suggest where it lives.',
    topoFrentes: 'Fronts (top level)', soProjetos: 'Only in Projects', tirarDeDestino: 'Remove from {nome}', paraTopoFrentes: 'To the top of Fronts', para: 'To {nome}',
    moveu: 'Moved {nome}', saiuDe: '{nome} left {de}', continuaProjetos: 'Still in Projects.', agoraEm: '{nome} is now in {lugar}',
    saiuDeFrase: 'Left {de}.', foiPara: '{nome} moved to {lugar}', tirou: 'Removed {nome} from {pai}', continuaEm: 'Still in {lugar}.',
    renomeou: 'Renamed {de} to {para}', agoraE: '{de} is now {para}', apagou: 'Deleted {nome}',
    comDentro: { um: 'With {n} item that was inside.', outros: 'With {n} items that were inside.' }, em: 'In {nome}'
  }
};
