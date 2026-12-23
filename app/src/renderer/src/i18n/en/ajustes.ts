// Textos de ajustes em inglês: o mesmo formato do português (../pt/ajustes.ts).
import type { ajustes as ptTextos } from '../pt/ajustes';

export const ajustes: typeof ptTextos = {
  janela: {
    rotulo: 'Settings',
    secoesRotulo: 'Settings sections',
    titulo: 'Settings',
    fechar: 'Close settings',
    secoes: { conta: 'Account', aparencia: 'Appearance', conexoes: 'Connections', nuvem: 'Cloud', atalhos: 'Shortcuts', dados: 'Data', sobre: 'About' }
  },
  atalhos: {
    buscar: 'Search',
    novo: 'Create something new',
    desfazer: 'Undo the last action',
    fechar: 'Close, or go up one level',
    abrir: 'Open the focused item',
    lateral: 'Collapse or open the sidebar',
    configuracoes: 'Open settings',
    atalhos: 'View shortcuts'
  },
  aparencia: {
    idioma: { titulo: 'Language', texto: "System follows your computer's language.", rotulo: 'Language', sistema: 'System', pt: 'Português', en: 'English' },
    tema: { titulo: 'Theme', texto: 'System follows the light or dark mode of Windows.', rotulo: 'Theme', sistema: 'System', escuro: 'Dark', claro: 'Light' },
    tamanho: { titulo: 'Text size', texto: 'Applies to notes and screens.', rotulo: 'Text size' },
    entrelinha: { titulo: 'Line spacing', texto: 'The space between lines of text.', rotulo: 'Line spacing' }
  },
  conexoes: {
    intro: 'What Bedrock reads and where it keeps what it learns.',
    vault: {
      titulo: 'Obsidian vault',
      texto: 'Brings in the notes from a vault: folders become fronts and .md files become notes. The vault files stay as they are.',
      lendo: 'Reading the vault',
      conectar: 'Connect a vault'
    },
    leitor: {
      titulo: 'Document reader',
      texto: 'Granite-Docling, on your PC or a VPS, reads scanned PDFs, images and tables. Empty: text PDFs only. {estado}',
      rotulo: 'Document reader address',
      testar: 'Test',
      invalido: 'use an http:// or https:// address',
      testando: 'testing',
      naoTestado: 'not tested',
      desligado: 'off, text PDFs only'
    },
    sessoes: {
      titulo: 'Claude Code sessions',
      texto: 'The agent learns from sessions and hands them context without being asked. {estado}',
      lendo: 'reading',
      pausado: 'paused',
      rotulo: 'Read Claude Code sessions'
    },
    cartoes: {
      titulo: 'Cards in chat',
      texto: 'A card in the Claude chat for each note the agent writes. Off, it describes in text what it wrote, and the review deck always shows. Takes effect when Claude is reopened.',
      rotulo: 'Show a card for each agent write'
    }
  },
  vault: {
    titulo: 'Vault connected',
    detalhe: '{notas} and {pastas}{ignorados}.',
    notas: { um: '{n} note', outros: '{n} notes' },
    pastas: { um: '{n} folder', outros: '{n} folders' },
    ignorados: { um: ', {n} file skipped', outros: ', {n} files skipped' }
  },
  dados: {
    pasta: {
      titulo: 'Bedrock folder',
      texto: 'Notes as .md files, in the folders of your fronts and projects. Whatever you change there shows up here.',
      abrir: 'Open in File Explorer',
      trocar: 'Change'
    },
    exportar: {
      titulo: 'Export notes',
      texto: 'Notes as Markdown, in the folders of your fronts and projects. Indexing and what the agent learned stay in Bedrock.',
      botao: 'Export',
      avisoTitulo: 'Export ready',
      avisoDetalhe: 'The notes are in {pasta}, in the folders of your fronts and projects.'
    },
    apagar: {
      titulo: 'Delete the server data',
      texto: 'Deletes what Bedrock stores: notes, sources, index, claims and history. The files in your vault stay where they are. This cannot be undone.',
      botao: 'Delete from server',
      menuRotulo: 'Confirm',
      pergunta: 'Delete from server?',
      aviso: 'Notes, sources, the index, claims and history are removed from Bedrock. The vault stays as it is. This cannot be undone.',
      cancelar: 'Cancel',
      avisoTitulo: 'Server data deleted',
      avisoDetalhe: 'Bedrock goes back to the start. The vault was left as it was.'
    }
  },
  sobre: {
    versao: 'Bedrock {versao}',
    texto: 'Stable versions ship by tag, and betas on every push to main. {estado}',
    semGithub: 'connect GitHub to receive new versions',
    abrirConexoes: 'Open Connections',
    procurando: 'checking for a new version',
    procurandoBotao: 'Checking',
    baixando: 'downloading {nova}, {pct}%',
    baixandoBotao: 'Downloading',
    pronta: '{nova} is ready and installs when you close the app',
    reiniciar: 'Restart and update',
    tentar: 'Try again',
    emDia: 'up to date',
    emDiaQuando: 'up to date, checked {quando}',
    procurar: 'Check for updates',
    diagnostico: {
      titulo: 'Diagnostics',
      texto: 'If something breaks, copy and send this: versions, system and the end of the error log, with no passwords or keys.',
      botao: 'Copy diagnostics'
    },
    feedback: {
      titulo: 'Feedback',
      texto: 'Send bugs, ideas or confusing parts, with a JSON preview before anything is sent.',
      botao: 'Send feedback'
    },
    beta: {
      titulo: 'Get beta versions',
      texto: 'New things arrive sooner, with a higher chance of bugs. Off, you only get stable versions.',
      rotulo: 'Get beta versions'
    }
  },
  conta: {
    sair: 'Sign out',
    foto: {
      titulo: 'Photo',
      texto: 'Optional. Without a photo, the app shows no avatar. The image stays on this computer only.',
      trocar: 'Change photo',
      escolher: 'Choose a photo',
      tirar: 'Remove'
    },
    nome: { titulo: 'Name', rotulo: 'Name' },
    email: { titulo: 'Email', texto: 'Optional. Stays on this computer only.', rotulo: 'Email' },
    senha: {
      titulo: 'Password',
      com: 'The app asks for the password when opening this profile.',
      sem: 'Without a password, the app opens this profile directly.',
      trocarOuTirar: 'Change or remove',
      por: 'Set password',
      naoIguais: "The two passwords don't match.",
      atual: 'Current password',
      nova: 'New password',
      repita: 'Repeat the new password',
      trocar: 'Change password',
      tirar: 'Remove password',
      cancelar: 'Cancel'
    }
  },
  ia: {
    titulo: 'AI model',
    texto: 'The Porteiro uses it to split long notes into short claims. The key and the account are yours. {estado}',
    soWindows: 'Windows only for now',
    comChave: '{modelo}, {nome} key saved',
    semChave: 'no key: the Porteiro is not running',
    testar: 'Test',
    trocar: 'Change',
    configurar: 'Set up',
    remover: 'Remove',
    provedor: 'Provider',
    custo: 'The Porteiro uses {modelo}, the cheapest {nome} model that does the job: about US$ {valor} per thousand notes.',
    chaveRotulo: '{nome} API key',
    guardada: 'Key saved; paste another to replace it',
    salvar: 'Save',
    cancelar: 'Cancel',
    chaveInteira: 'Paste the whole key, exactly as it appears on the {nome} site.',
    avisoTitulo: 'AI model saved',
    avisoDetalhe: 'The Porteiro will now use {modelo}.',
    removidaTitulo: 'Key removed',
    removidaDetalhe: 'The {nome} key was removed from this computer. The Porteiro stops until you add another.',
    tutorialTitulo: 'How to create the {nome} key',
    passoAbra: 'Open {link} and sign in to your account.',
    passoCredito: 'Add credit to the account if it has none yet: the key works, but the provider rejects requests with no balance.',
    passoCole: 'Paste the key above, use <b>Test</b> and then <b>Save</b>.',
    passos: {
      anthropic: '<b>Create key</b>, name it <code>Bedrock</code> and copy the <code>sk-ant-…</code> key (it is shown only once).',
      openai: '<b>Create new secret key</b>, name it <code>Bedrock</code>, leave permissions on <b>All</b> or just <b>Responses</b> and <b>Models</b>, and copy the <code>sk-proj-…</code> key.',
      gemini: '<b>Create API key</b>, pick a Google Cloud project and copy the <code>AIza…</code> key.'
    },
    seguroTitulo: 'How Bedrock protects the key',
    seguro: {
      cofre: 'It is encrypted by the Windows vault, on this computer only and for your Windows user only, outside the Bedrock folder (so it never ends up in notes, Git or exports).',
      uso: 'The Porteiro is what uses it, when it calls the model. It never comes back to the screen, and never enters the history, the notifications or the agent context.',
      envio: 'It is only sent to {nome}, over HTTPS, and a redirect is refused.',
      remover: '<b>Remove</b> deletes the file. To invalidate it for good, delete the key on the provider site.'
    }
  }
};
