import './estilos/fonte-ui.css';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import '@fontsource/gloock';
import './estilos/tailwind.css';
import './estilos/app.css';
import './estilos/grafo.css';
import './estilos/oraculo.css';
import './estilos/pendencias.css';
import { StrictMode, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useIdioma } from './i18n';
import { iniciar } from './loja';
import { Falha } from './shell/Falha';
import { MAC, WIN } from './ui/teclas';

// No Mac os semáforos ficam à esquerda e no Windows os botões ficam na barra de cima; em tela cheia eles somem.
if (MAC || WIN) {
  const doc = document.documentElement;
  doc.dataset.plataforma = MAC ? 'mac' : 'win';
  const marcarTelaCheia = (cheia: boolean): void => { doc.toggleAttribute('data-tela-cheia', cheia); };
  void window.bedrock?.telaCheia?.().then(marcarTelaCheia).catch(() => {});
  window.bedrock?.aoTelaCheia?.(marcarTelaCheia);
}

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Sem #raiz no index.html');
// Trocar o idioma remonta o app: o compilador do React guarda o que renderizou, e texto de um idioma não pode sobrar na tela.
function Raiz(): ReactElement {
  const idioma = useIdioma();
  return <StrictMode><App key={idioma} /></StrictMode>;
}
void iniciar().then(() => createRoot(raiz).render(<Raiz />), (erro: unknown) => createRoot(raiz).render(<Falha erro={erro} />));
