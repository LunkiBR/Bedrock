// A troca de tela com o bloco da entidade viajando: o ícone e o nome do cartão (ou da band) vão até o cabeçalho da página, e na volta o cabeçalho vira o cartão.
// Usa a View Transitions API: marca o par nos dois estados com o mesmo nome e o navegador anima um no outro (o CSS está em app.css, `::view-transition-*`).
import { flushSync } from 'react-dom';

type Par = { icone: HTMLElement; titulo: HTMLElement };

// O ícone e o nome de uma entidade na tela de agora: no cabeçalho da página dela ou no cartão visível (Início ou visão do pai).
function par(id: string): Par | null {
  const e = CSS.escape(id);
  const cab = document.querySelector<HTMLElement>(`.cabecalho-frente[data-ent="${e}"]`);
  const cartao = cab ?? document.querySelector<HTMLElement>(`.principal .frente[data-alvo="${e}"], .principal .cartao-band[data-alvo="${e}"]`);
  if (!cartao) return null;
  const icone = cab ? (cab.firstElementChild as HTMLElement | null) : cartao.querySelector<HTMLElement>('.band, .iso');
  const titulo = cartao.querySelector<HTMLElement>(cab ? 'h2' : '.nome');
  if (!icone || !titulo) return null;
  const r = icone.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight ? { icone, titulo } : null; // fora da janela, não há de onde voar
}

const nomear = (p: Par | null): void => { if (p) { p.icone.style.viewTransitionName = 'ent-icone'; p.titulo.style.viewTransitionName = 'ent-titulo'; } };
const soltar = (p: Par | null): void => { if (p) { p.icone.style.viewTransitionName = ''; p.titulo.style.viewTransitionName = ''; } };

// `candidatas`: as entidades que podem ser o bloco que viaja, em ordem (ao abrir, a aberta; ao voltar, a que se deixa).
// Sem bloco para voar, a tela só se dissolve na outra (o mesmo ritmo, sem o voo).
export function comTransicao(candidatas: (string | undefined)[], mudar: () => void): void {
  if (typeof document === 'undefined' || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { mudar(); return; }
  let id: string | undefined, antes: Par | null = null;
  for (const c of candidatas) if (c && (antes = par(c))) { id = c; break; }
  if (!id || !antes) { document.startViewTransition(() => flushSync(mudar)); return; }
  nomear(antes);
  let depois: Par | null = null;
  const t = document.startViewTransition(() => { flushSync(mudar); depois = par(id as string); nomear(depois); });
  void t.finished.finally(() => { soltar(antes); soltar(depois); });
}
