// As propriedades de uma frente, subfrente ou projeto, atrás da engrenagem do cabeçalho: cor, ícone, hierarquia e onde a entidade mora.
// Cor e ícone são rascunho até Aplicar (uma só mudança no histórico); Descartar ou fechar o painel joga o rascunho fora.
// Painel não modal (role="dialog"): Esc ou clicar fora fecha e o foco volta à engrenagem.
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import type { Base, Cor, Entidade } from '@contrato/base';
import { filhosDe, lugaresDe } from '@/dominio';
import { useT } from '@/i18n';
import { useLoja } from '@/loja';
import { PECAS, Peca } from '@/ui/Peca';
import { COR_CHAVES, alternarHierarquia, aplicarCorEIcone, corDe, iconesDo } from './mudancas';

const Linha = ({ k, children, grupo }: { k: string; children: ReactNode; grupo?: string }): ReactElement => (
  <><dt>{k}</dt><dd {...(grupo ? { role: 'radiogroup', 'aria-label': grupo } : {})}>{children}</dd></>
);

export function Config({ e, caminho, ancora, aoFechar }: { e: Entidade; caminho: string[]; ancora: RefObject<HTMLButtonElement | null>; aoFechar: (voltarFoco: boolean) => void }): ReactElement {
  const base = useLoja(s => s.base) as Base;
  const t = useT().telas.config;
  const painel = useRef<HTMLDivElement>(null);
  const lugares = lugaresDe(base, e.id);
  const temPessoas = e.tipo === 'frente' && filhosDe(base, e).some(x => x.tipo === 'pessoa');
  const pasta = (base.entidades[caminho[0] ?? '']?.tipo === 'projeto' ? 'Projetos/' : '') + caminho.slice(0, -1).map(id => base.entidades[id]?.titulo ?? id).join('/');
  const arquivo = (pasta && !pasta.endsWith('/') ? pasta + '/' : pasta) + e.titulo + '/INDEX.md';
  const [cor, setCor] = useState<Cor | undefined>(e.cor);
  const [icone, setIcone] = useState<string | undefined>(e.icone);
  const mudou = cor !== e.cor || icone !== e.icone;
  const formaDe = (k: string | undefined): string | undefined => (k && PECAS[k]?.[1]) || undefined;
  const nomeForma = (k: string): string => { const f = formaDe(k); return (f && (t.formas as Record<string, string>)[f]) || f || k; };
  const tipo = e.tipo === 'frente' && caminho.length > 1 ? 'subfrente' : e.tipo;

  // Abaixo da engrenagem, alinhado à direita dela (como o protótipo); fixo na janela, então rolar a tela fecha.
  useLayoutEffect(() => {
    const el = painel.current, r = ancora.current?.getBoundingClientRect();
    if (!el || !r) return;
    el.style.top = r.bottom + 8 + 'px';
    el.style.left = Math.max(8, r.right - 340) + 'px';
    el.focus({ preventScroll: true });
  }, [ancora]);

  useEffect(() => {
    const fora = (ev: PointerEvent): void => {
      const t = ev.target as Node;
      if (!painel.current?.contains(t) && !ancora.current?.contains(t)) aoFechar(false);
    };
    const tecla = (ev: KeyboardEvent): void => { if (ev.key === 'Escape') { ev.stopPropagation(); aoFechar(true); } };
    const fecha = (): void => aoFechar(false);
    document.addEventListener('pointerdown', fora, true);
    document.addEventListener('keydown', tecla, true);
    document.querySelector('main.tela')?.addEventListener('scroll', fecha);
    window.addEventListener('resize', fecha);
    return () => {
      document.removeEventListener('pointerdown', fora, true);
      document.removeEventListener('keydown', tecla, true);
      document.querySelector('main.tela')?.removeEventListener('scroll', fecha);
      window.removeEventListener('resize', fecha);
    };
  }, [ancora, aoFechar]);

  return (
    <div className="config aberta" role="dialog" aria-label={t.propriedades} tabIndex={-1} ref={painel} style={{ position: 'fixed', outline: 'none' }}>
      <div className="config-cab"><b>{t.propriedades}</b><span className="rotulo">{t.frontmatter}</span></div>
      <dl className="props">
        <Linha k={t.tipo}>{t.tipos[tipo]}</Linha>
        {e.atividade && <Linha k={t.atividade}>{t.atividades[e.atividade]}</Linha>}
        <Linha k={t.atualizado}>{e.mudouEm.slice(0, 10)}</Linha>
        <Linha k={t.tags}><span className="tag">#{caminho[0]}</span></Linha>
        <Linha k={t.cor} grupo={t.corGrupo}>
          {COR_CHAVES.map(k => <button key={k} type="button" role="radio" className="cor" aria-checked={cor === k} aria-label={t.cores[k]} title={t.cores[k]} style={{ background: corDe(k) }} onClick={() => setCor(k)} />)}
        </Linha>
        <Linha k={t.icone} grupo={t.iconeGrupo}>
          {iconesDo(e).map(k => (
            <button key={k} type="button" role="radio" className="icone-op" aria-checked={formaDe(k) === formaDe(icone)} aria-label={nomeForma(k)} title={nomeForma(k)} onClick={() => setIcone(k)}>
              <Peca chave={k} cor={cor} projeto={e.tipo === 'projeto'} />
            </button>
          ))}
        </Linha>
        {lugares.length > 1 && <Linha k={t.tambemEm}>{lugares.join(', ')}</Linha>}
        {temPessoas && (
          <Linha k={t.hierarquia}>
            <button type="button" className="chave" role="switch" aria-checked={!!e.hierarquia} aria-label={t.mostrarHierarquia} onClick={() => void alternarHierarquia(e)} />
            <span className="rotulo">{e.hierarquia ? 'true' : 'false'}</span>
          </Linha>
        )}
      </dl>
      {mudou && (
        <div className="config-acoes">
          <button type="button" className="btn" onClick={() => { setCor(e.cor); setIcone(e.icone); }}>{t.descartar}</button>
          <button type="button" className="btn primario" onClick={() => void aplicarCorEIcone(e, cor, icone)}>{t.aplicar}</button>
        </div>
      )}
      <div className="config-pe"><code>{arquivo}</code><br />{t.soAgenteLe} <code>ESTADO-ATUAL.md</code>, <code>INDEX.md</code> {t.e} <code>capturas.md</code>. {t.resumoVem}</div>
    </div>
  );
}
