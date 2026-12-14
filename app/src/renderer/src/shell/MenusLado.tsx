// Os menus da árvore: Novo (Alt+N), Ordenar, o do botão direito numa linha, a confirmação de apagar.
// Um só menu aberto por vez, no estado da sidebar; todos nascem na coluna da sidebar, na altura de onde foram pedidos.
import { Fragment, useEffect, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import { achar, caminhoDe, nomeDe } from '@/dominio';
import { copiarCaminho, useLoja } from '@/loja';
import { Svg } from '@/ui/Svg';
import { OK, SETA_D } from '@/ui/icones-svg';
import { MenuConteudo } from '@/ui/Menu';
import { gruposOrdem, TIPOS_NOVO, aApagar, ehAtalhoEm, idDaChave, lugarAtual, nomes2, tiposEm, tituloLugar, type Ordem, type Origem, type TipoNovo } from './arvore';
import { IconeNovo } from './Ramos';
import { abrirHistorico, apagarEntidade, tirarAtalho } from './acoes';
import { comecarCriacao } from './criar';
import { definirOrdem, definirRenomeando, useLado } from './estadoLado';
import { Menu, MenuFlutuante, type Ancora } from './MenuFlutuante';
import { f, useT } from '@/i18n';

export type MenuLado =
  | { n: number; tipo: 'novo'; y: number }
  | { n: number; tipo: 'ordem'; y: number }
  | { n: number; tipo: 'no'; o: Origem; arrastavel: boolean; y: number }
  | { n: number; tipo: 'apagar'; o: Origem; y: number };
export type PedidoMenu = MenuLado extends infer M ? (M extends MenuLado ? Omit<M, 'n'> : never) : never;

// O menu ocupa a coluna da sidebar (com o recuo de 10 px) e abre na altura pedida.
const naColuna = (y: number) => (): Ancora => {
  const l = (document.querySelector('.lado') as HTMLElement).getBoundingClientRect();
  return { x: l.left + 10, y, width: l.width - 20, height: 0 };
};
const focoNoBotao = (seletor: string) => (): HTMLElement | null => document.querySelector<HTMLElement>(seletor);
const focoNaLinha = (o: Origem) => (): HTMLElement | null => document.querySelector<HTMLElement>('.no[data-no="' + o.ch + '"] > .ent');

interface Comum { b: Base; fechar: () => void; abrirMenu: (p: PedidoMenu) => void; pedirApagar: (o: Origem, y: number) => void }

function ItemCriar({ b, tipo, ch, semLugar, escolher }: { b: Base; tipo: TipoNovo; ch: string; semLugar?: boolean; escolher: (t: TipoNovo, ch: string) => void }): ReactElement {
  return (
    <Menu.Item value={tipo} onSelect={() => escolher(tipo, ch)}>
      <IconeNovo b={b} tipo={tipo} nome={tipo === 'pessoa' ? 'P' : ''} ch={ch} />
      {TIPOS_NOVO[tipo]}
      {!semLugar && <span className="onde">{tituloLugar(b, ch)}</span>}
    </Menu.Item>
  );
}

const TECLAS: Record<string, TipoNovo> = { n: 'nota', s: 'subfrente', p: 'pessoa', f: 'frente', j: 'projeto' };

function MenuNovo({ b, y, fechar }: Pick<Comum, 'b' | 'fechar'> & { y: number }): ReactElement {
  const t = useT().shell.menus;
  const vista = useLoja(s => s.vista);
  const aqui = lugarAtual(b, vista), tipos = tiposEm(b, aqui);
  const pessoas = achar(b, 'pessoas') ? caminhoDe(b, 'pessoas').join('>') : aqui;
  const lugarDe = (t: TipoNovo): string => t === 'frente' ? 'raiz:frentes' : t === 'projeto' ? 'raiz:projetos' : t === 'pessoa' && !tipos.includes('pessoa') ? pessoas : aqui;
  const escolher = (t: TipoNovo, ch: string): void => { fechar(); comecarCriacao(t, ch); };
  // N S P F J escolhem sem o mouse.
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.key.length !== 1) return;
      const t = TECLAS[ev.key.toLowerCase()];
      if (!t || (t === 'subfrente' && !tipos.includes('subfrente'))) return;
      ev.preventDefault();
      escolher(t, lugarDe(t));
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });
  return (
    <MenuFlutuante ancora={naColuna(y)} mesmaLargura rotulo={t.criar} classe="novo" letras={false} destaque="nota" aoFechar={fechar} devolverFoco={focoNoBotao('[data-novo]')}>
      <div className="rotulo">{t.criar}</div>
      <ItemCriar b={b} tipo="nota" ch={aqui} escolher={escolher} />
      {tipos.includes('subfrente') && <ItemCriar b={b} tipo="subfrente" ch={aqui} escolher={escolher} />}
      <ItemCriar b={b} tipo="pessoa" ch={lugarDe('pessoa')} escolher={escolher} />
      <Menu.Separator className="sep" />
      <ItemCriar b={b} tipo="frente" ch="raiz:frentes" escolher={escolher} />
      <ItemCriar b={b} tipo="projeto" ch="raiz:projetos" escolher={escolher} />
    </MenuFlutuante>
  );
}

function MenuOrdem({ y, fechar }: { y: number; fechar: () => void }): ReactElement {
  const t = useT().shell.menus;
  const ordem = useLado(s => s.ordem);
  return (
    <MenuFlutuante ancora={naColuna(y)} mesmaLargura rotulo={t.ordenar} destaque={ordem} aoFechar={fechar} devolverFoco={focoNoBotao('[data-ordenar]')}>
      <Menu.RadioItemGroup value={ordem} onValueChange={d => { definirOrdem(d.value as Ordem); fechar(); document.querySelector<HTMLElement>('[data-ordenar]')?.focus(); }}>
        {gruposOrdem().map((g, i) => (
          <Fragment key={g.rotulo}>
            {i > 0 && <Menu.Separator className="sep" />}
            <div className="rotulo">{g.rotulo}</div>
            {g.itens.map(([k, t]) => <Menu.RadioItem key={k} value={k}>{t}<Svg de={OK} /></Menu.RadioItem>)}
          </Fragment>
        ))}
      </Menu.RadioItemGroup>
    </MenuFlutuante>
  );
}

// O botão direito numa linha, no jeito do Obsidian, só com o que a Mari usa: copiar caminho, renomear, histórico e apagar.
function MenuNo({ b, o, y, fechar, pedirApagar }: Comum & { o: Origem; y: number }): ReactElement | null {
  const t = useT().shell.menus;
  const e = achar(b, idDaChave(o.ch)), atalho = !!e && ehAtalhoEm(e, o.pai);
  if (!e) return null;
  const fixa = e.id === 'entrada';
  return (
    <MenuFlutuante ancora={naColuna(y)} mesmaLargura rotulo={nomeDe(e)} destaque={fixa ? 'historico' : 'renomear'} aoFechar={fechar} devolverFoco={focoNaLinha(o)}>
      <div className="rotulo">{nomeDe(e)}</div>
      <Menu.Root positioning={{ placement: 'right-start', gutter: 4 }}>
        <Menu.TriggerItem>{t.copiarCaminho}<span className="atalho"><Svg de={SETA_D} /></span></Menu.TriggerItem>
        <MenuConteudo rotulo={t.copiarCaminho}>
          <Menu.Item value="relativo" onSelect={() => { fechar(); void copiarCaminho(e.id, false); }}>{t.relativo}</Menu.Item>
          <Menu.Item value="absoluto" onSelect={() => { fechar(); void copiarCaminho(e.id, true); }}>{t.absoluto}</Menu.Item>
        </MenuConteudo>
      </Menu.Root>
      {!fixa && <Menu.Item value="renomear" onSelect={() => { fechar(); definirRenomeando(o.ch); }}>{t.renomear}<span className="atalho">F2</span></Menu.Item>}
      <Menu.Item value="historico" onSelect={() => { fechar(); abrirHistorico(e.id, o.ch.split('>')); }}>{t.historico}</Menu.Item>
      {!fixa && (
        <>
          <Menu.Separator className="sep" />
          {atalho
            ? <Menu.Item value="tirar" className="perigo" onSelect={() => { fechar(); void tirarAtalho(o); }}>{f(t.tirarDe, { lugar: achar(b, idDaChave(o.pai))?.titulo ?? '' })}</Menu.Item>
            : <Menu.Item value="apagar" className="perigo" onSelect={() => { fechar(); pedirApagar(o, y); }}>{t.apagarReticencias}<span className="atalho">Del</span></Menu.Item>}
        </>
      )}
    </MenuFlutuante>
  );
}

// Com coisas dentro, apagar confirma no próprio menu, dizendo o que vai junto.
function MenuApagar({ b, o, y, fechar }: Pick<Comum, 'b' | 'fechar'> & { o: Origem; y: number }): ReactElement | null {
  const t = useT().shell.menus;
  const e = achar(b, o.id);
  if (!e) return null;
  const junto = [...aApagar(b, o.id)].slice(1).map(k => achar(b, k)?.titulo ?? k);
  return (
    <MenuFlutuante ancora={naColuna(y)} mesmaLargura rotulo={f(t.apagarTitulo, { nome: e.titulo })} destaque="cancelar" aoFechar={fechar} devolverFoco={focoNaLinha(o)}>
      <div className="rotulo">{f(t.apagarPergunta, { nome: e.titulo })}</div>
      <p className="texto-menu">{f(t.vaiJunto, { lista: nomes2(junto) })}</p>
      <Menu.Item value="apagar" className="perigo" onSelect={() => { fechar(); void apagarEntidade(o.id); }}>{t.apagar}</Menu.Item>
      <Menu.Item value="cancelar" onSelect={() => { fechar(); focoNaLinha(o)()?.focus(); }}>{t.cancelar}</Menu.Item>
    </MenuFlutuante>
  );
}

export function MenusLado({ m, fechar, abrirMenu, pedirApagar }: { m: MenuLado; fechar: () => void; abrirMenu: (p: PedidoMenu) => void; pedirApagar: (o: Origem, y: number) => void }): ReactElement | null {
  const b = useLoja(s => s.base);
  if (!b) return null;
  const sai = (): void => fechar();
  switch (m.tipo) {
    case 'novo': return <MenuNovo key={m.n} b={b} y={m.y} fechar={sai} />;
    case 'ordem': return <MenuOrdem key={m.n} y={m.y} fechar={sai} />;
    case 'no': return <MenuNo key={m.n} b={b} o={m.o} y={m.y} fechar={sai} abrirMenu={abrirMenu} pedirApagar={pedirApagar} />;
    case 'apagar': return <MenuApagar key={m.n} b={b} o={m.o} y={m.y} fechar={sai} />;
  }
}
