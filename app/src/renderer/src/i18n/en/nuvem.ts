import type { nuvem as pt } from '../pt/nuvem';

// Bedrock in the cloud: Settings > Cloud and the What arrived screen.
export const nuvem: typeof pt = {
  intro: 'A copy of your base on a server of yours. With it, Claude on your phone and other agents can read and take notes even with this computer off. It is optional.',
  titulo: 'Bedrock in the cloud',
  desligada: 'Off. Your notes stay on this computer, with or without the cloud.',
  usar: 'Use Bedrock in the cloud',
  emDia: 'up to date, synced {quando}',
  primeira: 'syncing for the first time',
  semResposta: 'no answer, it tries again by itself',
  parada: 'stopped',
  agora: 'Sync now',
  sincronizando: 'Syncing',
  tudoEmDia: 'Everything is up to date',
  cancelar: 'Cancel',
  ligar: {
    endereco: 'Cloud address', exemplo: 'https://bedrock.example.com', chave: 'Key for this computer',
    explica: 'Whoever installed the server creates the key there. It stays on this computer and only goes to that address.',
    botao: 'Connect', conferindo: 'Checking',
    juntarTitulo: 'That cloud already has a base',
    juntarTexto: '{sobe} files will go up and {desce} will come down. The two bases become one, and nothing is deleted.',
    juntar: 'Join them',
    pronta: 'Cloud connected', prontaDetalhe: 'From now on, both sides keep each other up to date.'
  },
  desligar: {
    menu: 'Turn the cloud off', pergunta: 'Turn the cloud off?',
    texto: 'Your notes stay on this computer, and the copy stays on the server. To connect again you will need a key.',
    botao: 'Turn off', feito: 'Cloud turned off', feitoDetalhe: 'Nothing was deleted, here or on the server.'
  },
  erro: {
    token: 'The cloud did not accept this computer\'s key', tokenTexto: 'It may have been revoked. Nothing changed in your notes.', trocarChave: 'Change the key',
    apagarLa: '{n} files would leave the cloud', apagarAqui: '{n} files would leave this computer', apagarSem: 'Many files would leave at once',
    apagarTexto: 'Syncing stopped before that. If you deleted them, confirm. If not, turn the cloud off and on again: they come back.',
    apagarBotao: 'Confirm', apagarPergunta: 'Delete for good?', apagarMenu: 'Files that left one side also leave the other.', apagar: 'Delete',
    outro: 'Syncing stopped'
  },
  conflitos: {
    titulo: { um: '1 place changed both here and in the cloud', outros: '{n} places changed both here and in the cloud' },
    texto: 'What was on this computer stayed, and the other version is kept.', escolher: 'Choose'
  },
  chegouLinha: 'What agents saved through the cloud, with before, after and undo.',
  ver: 'See',
  fora: { um: '1 file stays only on this computer', outros: '{n} files stay only on this computer' },
  foraTexto: 'The name does not work on other systems, the file is over 40 MB or it does not open.',
  acessos: {
    titulo: 'Who can enter', texto: 'Each one has its own key, and you can cut one without touching the others.',
    dar: 'Give access', lendo: 'Reading who can enter', vazio: 'No one besides this computer.', denovo: 'Try again',
    pode: { leitura: 'reads only', escrita: 'reads and takes notes', dono: 'syncs the whole base', site: 'delivers texts through the site' },
    usou: 'used {quando}', semUso: 'not used yet',
    quem: 'Who is it', claude: 'Claude', agente: 'Agent through the site', computador: 'Another computer',
    oQue: 'What it can do', anota: 'Read and take notes', soLe: 'Read only',
    nome: 'Name', nomeDica: { claude: 'Claude at work', agente: 'Muse', computador: 'Laptop' }, nomeTexto: 'The name shows next to everything it saves.',
    nomeTextoPc: 'It will hold the whole base and be able to give and cut access.',
    criar: 'Create',
    chaveDe: 'Key for {nome}. Copy it now: it will not show again.', senhaDe: 'Password for {nome}. Copy it now: it will not show again.',
    copiar: 'Copy', copiada: 'Copied', pronto: 'Done',
    passosClaude: [
      'On claude.ai, open <b>Customize > Connectors</b> and add a custom connector.',
      'For the address, use <code>{endereco}/mcp</code>.',
      'Choose <b>API key</b> and paste the key. The connector also shows on your phone.'
    ],
    passosAgente: ['Send the agent the address <code>{endereco}</code>, the name <code>{nome}</code> and the password.', 'It signs in, reads what it needs and delivers texts. What it saves shows in What arrived.'],
    passosPc: ['On the other computer, open Bedrock in <b>Settings > Cloud</b> and turn it on.', 'Use the address <code>{endereco}</code> and paste the key.'],
    revogar: 'Revoke', revogarPergunta: 'Revoke {nome}?', revogarTexto: 'It stops entering right away. What it already saved stays in the base.',
    revogarPc: 'If this is this computer\'s key, syncing stops until you set another one.',
    revogado: '{nome} can no longer enter', revogadoDetalhe: 'What it saved stays in the base.'
  },
  chegou: {
    titulo: 'What arrived',
    paraEscolher: { um: '1 to choose', outros: '{n} to choose' },
    sincronizou: 'synced {quando}',
    desligada: 'The cloud is off. With it, what agents save from afar shows here.', abrirAjustes: 'Open the cloud settings',
    vazio: 'Nothing arrived yet. What an agent saves through the cloud shows here.',
    lendo: 'Reading what arrived', denovo: 'Try again',
    grupo: { conflitos: 'Changed on both sides', entregas: 'Not saved yet', hoje: 'Today', ontem: 'Yesterday', antes: 'Before' },
    situacao: { fila: 'in line', pergunta: 'waiting for an answer', falhou: 'not saved' },
    situacaoTexto: {
      fila: 'The server will still read this text and save what it brings.',
      pergunta: 'Some information is missing. The question went to whoever delivered it, and the rest may already be saved.',
      falhou: 'The server could not save this text. It is kept whole.'
    },
    tipos: { decisao: 'Decision', fato: 'Fact', em_aberto: 'Open item', nota: 'Note', estrutura: 'Moved or renamed', revisao: 'Review', outro: 'Record' },
    tipoEm: '{tipo} in {onde}',
    perguntou: 'Asked',
    desfeita: 'undone',
    antes: 'Before', depois: 'After', gravou: 'Saved', entregou: 'The text {quem} delivered', entregue: 'Delivered text',
    onde: 'Where', secao: 'Section', quemDisse: 'Who said it', quando: 'When',
    desfazer: 'Undo', refazer: 'Redo', abrir: 'Open',
    desfezTitulo: 'Undone', refezTitulo: 'Redone',
    painel: 'Detail', painelConflito: 'Both versions', fechar: 'Close the panel', fecharDica: 'Close (Esc)',
    qualFica: 'It changed on both sides. Which one stays?', trecho: 'Part {i} of {n}. Which one stays?', apagouLegenda: 'One side deleted it, the other changed it. Keep it or not?',
    aqui: 'On this computer (it is the one in use)', nuvem: 'In the cloud', manter: 'Keep', apagar: 'Delete', nada: 'Nothing here.', some: 'It leaves this computer and the cloud.',
    guardar: 'Save the choice', guardada: 'Choice saved'
  }
};
