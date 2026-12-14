// Textos de codigo em inglês: o mesmo formato do português (../pt/codigo.ts).
import type { codigo as ptTextos } from '../pt/codigo';

export const codigo: typeof ptTextos = {
  estadoPr: { aberta: 'Open', entrou: 'Merged', fechada: 'Closed without merging' },
  checks: { passaram: 'Checks passed', rodando: 'Checks running', falharam: 'Checks failed' },
  pecas: {
    arquivos: { um: '{n} file', outros: '{n} files' },
    abrirNoGithub: 'Open on GitHub'
  },
  diff: {
    aPartirDe: 'From line {n}',
    comeco: 'Start of file',
    novo: 'new',
    resto: { um: '{n} more line changed in this file.', outros: '{n} more lines changed in this file.' },
    verNoGithub: 'View on GitHub'
  },
  secao: {
    titulo: 'Code',
    lido: 'read {quando}',
    desligar: 'Disconnect',
    lendoPrs: 'Reading PRs from GitHub…',
    tentar: 'Try again',
    semPrs: 'This repository has no PRs yet.',
    grupos: { aberta: 'In progress', entrou: 'Merged', fechada: 'Closed without merging' },
    vazio: 'Link this project to a GitHub repository to see its PRs in the project and inside notes. Bedrock is read-only: you never push, pull or do anything in Git.'
  },
  ligar: {
    rotuloLigou: 'Linked {projeto} to {repo}',
    avisoLigou: '{projeto} linked to {repo}',
    detalheLigou: 'Bedrock is read-only; nothing changes in the repository.',
    rotuloDesligou: 'Unlinked {projeto} from GitHub',
    avisoDesligou: '{projeto} unlinked from GitHub',
    detalheDesligou: 'The PRs leave the project; notes keep the links.',
    botao: 'Link to GitHub',
    menuRotulo: 'Link to a repository',
    lendo: 'Reading your repositories from GitHub…',
    seus: 'Your repositories on GitHub',
    digitar: 'Type the repository name',
    semToken: 'To see your private repositories here, connect a token with access to them in Settings > Connections. ',
    soLe: 'Bedrock is read-only. Push, pull and merge stay where they are.',
    formato: 'Use the owner/name format, for example facebook/react.',
    campoRotulo: 'GitHub repository, as owner/name',
    placeholder: 'owner/name',
    conferindo: 'Checking…',
    ligar: 'Link',
    cancelar: 'Cancel'
  },
  ajustes: {
    titulo: 'GitHub',
    texto: 'Read-only: PRs, files and checks. {estado}',
    conectadoComo: 'connected as {login}',
    tokenGuardado: 'token saved',
    semToken: 'no token: public repositories only',
    ligados: { um: '{n} repository linked', outros: '{n} repositories linked' },
    testar: 'Test',
    desconectar: 'Disconnect',
    conectar: 'Connect',
    tokenRotulo: 'GitHub token',
    cancelar: 'Cancel',
    tokenInteiro: 'Paste the whole token: only letters, numbers, _ and -.',
    avisoTitulo: 'GitHub connected',
    avisoDetalhe: 'Connected as {login}. Bedrock is read-only.',
    desconectadoTitulo: 'GitHub disconnected',
    desconectadoDetalhe: 'The token was removed from this computer. Public repositories are still read.',
    tutorialTitulo: 'How to generate the token (2 minutes)',
    passo1: 'Open {link}. The path on the site: <b>Settings</b> › <b>Developer settings</b> › <b>Personal access tokens</b> › <b>Fine-grained tokens</b> › <b>Generate new token</b>.',
    passo2: '<b>Token name:</b> <code>Bedrock</code>. The description is optional.',
    passo3: '<b>Resource owner:</b> the account that owns the repositories (if they belong to an organization, pick the organization).',
    passo4: '<b>Expiration:</b> <code>90 days</code>. Avoid <i>No expiration</i>: a token that expires limits the damage if it ever leaks.',
    passo5: '<b>Repository access:</b> <code>Only select repositories</code> and tick only the ones you will link to projects. <i>All repositories</i> also covers the ones you create in the future.',
    passo6: '<b>Permissions</b> › <b>Add permissions</b>, all set to <code>Read-only</code>: <code>Contents</code>, <code>Pull requests</code> and <code>Checks</code>. <code>Metadata</code> is added automatically. Do not tick any write permission: Bedrock only reads.',
    passo7: '<b>Generate token</b>, copy the <code>github_pat_…</code> (GitHub shows it only once), paste it above and use <b>Test</b> and then <b>Connect</b>.',
    seguroTitulo: 'How Bedrock protects the token',
    seguro: {
      cofre: 'It is encrypted by the Windows vault, on this computer only and for this profile only, outside the Bedrock folder (so it never ends up in notes, Git or exports).',
      uso: "The app's main process is what uses it. It never comes back to the screen, and never enters the history, the notifications or the agent context.",
      envio: 'It is only sent to GitHub (api.github.com, over HTTPS), and a redirect is refused.',
      remover: '<b>Disconnect</b> deletes the file. To invalidate it for good, delete the token on GitHub, on the same page where it was created.'
    }
  }
};
