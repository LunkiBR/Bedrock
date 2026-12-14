// O texto da nota, lido e editado no mesmo lugar (como o Live Preview do Obsidian): cada trecho (título, lista, parágrafo)
// aparece renderizado; clicar nele troca só ele pelo markdown. Sair do trecho (ou Esc) salva e volta a mostrar o texto.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type RefObject } from 'react';
import { useT } from '@/i18n';
import { Markdown } from '@/ui/Markdown';
import { acrescentar, blocosDe, substituir, type Bloco } from '@/ui/md-analise';

type Chave = number | 'novo';

const interativo = (alvo: EventTarget): boolean => alvo instanceof Element && !!alvo.closest('button, input, a');

function Editor({ inicial, refTa, aoSair, aoGravar }: {
  inicial: string;
  refTa: RefObject<HTMLTextAreaElement | null>;
  aoSair: (valor: string, porEsc: boolean) => void;
  aoGravar: (valor: string) => void;
}): ReactElement {
  const t = useT().telas.nota;
  const valor = useRef(inicial), feito = useRef(false), esc = useRef(false);
  const fns = useRef({ aoSair, aoGravar });
  useEffect(() => { fns.current = { aoSair, aoGravar }; });
  const crescer = (): void => { const t = refTa.current; if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
  useLayoutEffect(() => {
    const t = refTa.current;
    if (!t) return;
    crescer(); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
  }, []);
  // Saiu da tela com o trecho aberto (sem blur): grava o que foi digitado.
  useEffect(() => () => { if (!feito.current && valor.current !== inicial) fns.current.aoGravar(valor.current); }, []);
  return (
    <textarea
      ref={refTa} className="bloco-fonte" defaultValue={inicial} spellCheck rows={1}
      aria-label={t.markdownAria}
      onInput={ev => { valor.current = ev.currentTarget.value; crescer(); }}
      onKeyDown={ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); esc.current = true; ev.currentTarget.blur(); } }}
      onBlur={ev => { if (feito.current) return; feito.current = true; fns.current.aoSair(ev.currentTarget.value, esc.current); }}
    />
  );
}

export function Documento({ md, aoSalvar }: { md: string; aoSalvar: (novo: string) => void }): ReactElement {
  const t = useT().telas.nota;
  const [editando, setEditando] = useState<Chave | null>(null);
  const proximo = useRef<Chave | null>(null), voltar = useRef<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null), raiz = useRef<HTMLDivElement>(null);
  const blocos = blocosDe(md);
  const algum = blocos.some(b => !b.src.startsWith('# '));

  // Depois do Esc, o foco volta ao trecho que estava aberto.
  useEffect(() => {
    if (editando === null && voltar.current !== null) {
      raiz.current?.querySelector<HTMLElement>('[data-bloco="' + voltar.current + '"]')?.focus();
      voltar.current = null;
    }
  });

  const novoMd = (chave: Chave, valor: string): string => {
    if (chave === 'novo') return acrescentar(md, valor);
    const b = blocos.find(x => x.de === chave);
    return b && md.slice(b.de, b.ate) === b.src && valor.replace(/\s+$/, '') !== b.src ? substituir(md, b.de, b.ate, valor) : md;
  };
  const gravar = (chave: Chave, valor: string): string => { const novo = novoMd(chave, valor); if (novo !== md) aoSalvar(novo); return novo; };

  const sair = (chave: Chave, valor: string, porEsc: boolean): void => {
    const novo = gravar(chave, valor), alvo = proximo.current;
    proximo.current = null;
    if (porEsc) voltar.current = String(chave);
    // O próximo trecho andou junto com o texto que cresceu ou encolheu antes dele.
    setEditando(typeof alvo === 'number' && typeof chave === 'number' && alvo > chave ? alvo + (novo.length - md.length) : alvo);
  };

  const marcar = (b: Bloco, linha: number, marcada: boolean): void => {
    const ls = b.src.split('\n'), l = ls[linha];
    if (l === undefined) return;
    ls[linha] = l.replace(/\[[ xX]\]/, marcada ? '[x]' : '[ ]');
    aoSalvar(substituir(md, b.de, b.ate, ls.join('\n')));
  };

  // Com um trecho aberto, apertar em outro salva o primeiro e abre o segundo no mesmo clique.
  // É no mousedown: com preventDefault ele segura o foco no trecho novo.
  const apertar = (ev: MouseEvent, chave: Chave): void => {
    if (ev.button !== 0 || editando === null || interativo(ev.target)) return;
    ev.preventDefault();
    proximo.current = chave;
    editor.current?.blur();
  };
  const abrirTrecho = (ev: MouseEvent, chave: Chave): void => {
    if (editando !== null || interativo(ev.target) || !(window.getSelection()?.isCollapsed ?? true)) return;
    setEditando(chave);
  };
  const tecla = (ev: KeyboardEvent, chave: Chave): void => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === ev.currentTarget) { ev.preventDefault(); setEditando(chave); }
  };
  const aberto = (chave: Chave, inicial: string): ReactElement => (
    <Editor key={'e' + chave} inicial={inicial} refTa={editor} aoSair={(v, esc) => sair(chave, v, esc)} aoGravar={v => { gravar(chave, v); }} />
  );

  return (
    <div className="md vivo" ref={raiz}>
      {blocos.map(b => b.src.startsWith('# ') ? null : editando === b.de ? aberto(b.de, b.src) : (
        <div key={b.de} className="bloco-md" tabIndex={0} data-bloco={b.de}
          onMouseDown={ev => apertar(ev, b.de)} onClick={ev => abrirTrecho(ev, b.de)} onKeyDown={ev => tecla(ev, b.de)}>
          <Markdown src={b.src} aoMarcar={(linha, marcada) => marcar(b, linha, marcada)} />
        </div>
      ))}
      {editando === 'novo' ? aberto('novo', '') : (
        <div className="bloco-md fim" tabIndex={0} data-bloco="novo"
          onMouseDown={ev => apertar(ev, 'novo')} onClick={ev => abrirTrecho(ev, 'novo')} onKeyDown={ev => tecla(ev, 'novo')}>
          {algum ? t.continuar : t.escreva}
        </div>
      )}
    </div>
  );
}
