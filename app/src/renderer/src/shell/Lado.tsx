// A sidebar: logo, busca, Início, Entrada, a barra da árvore (Novo, Ordenar, Expandir tudo) e as árvores de Frentes e Projetos.
// Aqui moram os gestos da árvore: criar no lugar, menus, arrastar para mover, apagar.
import { Fragment, useEffect, useRef, useState, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import { abrir, irChegou, irGrafo, irInicio, irPendencias, useLoja } from '@/loja';
import { Svg } from '@/ui/Svg';
import { BANDEJA, CASA, EXPANDIR, GRAFO, LUPA, NUVEM, ORDENAR, PENDENCIAS, RECOLHER, SOMA } from '@/ui/icones-svg';
import { IconeNo } from '@/ui/IconeNo';
import { abrirBusca } from '@/busca/Busca';
import { Conta } from './Conta';
import { Ramo } from './Ramos';
import { MenusLado, type MenuLado, type PedidoMenu } from './MenusLado';
import { apagarEntidade, tirarAtalho } from './acoes';
import { aApagar, chavesComFilhos, ehAtalhoEm, prefixos, type Origem } from './arvore';
import { CtxLado } from './contextoLado';
import { comecarCriacao } from './criar';
import { abrirChaves, definirAbertos, useLado } from './estadoLado';
import { useArraste } from './arraste';
import { teclas } from '@/ui/teclas';
import { nomeDe } from '@/dominio';
import { plural, useT } from '@/i18n';

let nMenu = 0;
const yAbaixoDe = (seletor: string): number => (document.querySelector(seletor)?.getBoundingClientRect().bottom ?? 0) + 4;

export function Lado(): ReactElement {
  const t = useT().shell.lado;
  const base = useLoja(s => s.base) as Base;
  const vista = useLoja(s => s.vista);
  const abertos = useLado(s => s.abertos);
  const criando = useLado(s => s.criando);
  const [menu, setMenu] = useState<MenuLado | null>(null);
  const ladoRef = useRef<HTMLElement>(null);
  const { ctx: arraste, fantasma, emArraste } = useArraste(ladoRef);
  const atual = vista.tipo === 'inicio' || vista.tipo === 'grafo' || vista.tipo === 'pendencias' || vista.tipo === 'chegou' ? vista.tipo : null;
  // O que pede o olhar esta semana (vence em até 7 dias ou já venceu): o número ao lado de Pendências.
  const naSemana = useLoja(e => e.pendencias?.itens.filter(i => i.grupo === 'semana').length ?? 0);
  // O que chegou só aparece para quem usa a nuvem, ou ainda tem uma escolha a fazer; o número é o das escolhas.
  const paraEscolher = useLoja(e => e.nuvem?.conflitos ?? 0), comNuvem = useLoja(e => !!e.nuvem?.ligada) || paraEscolher > 0;

  const abrirMenu = (p: PedidoMenu): void => setMenu({ ...p, n: ++nMenu } as MenuLado);
  const fechar = (): void => setMenu(null);
  // Vazio, apaga direto (o Desfazer basta); com coisas dentro, confirma no menu. Atalho só é tirado do lugar.
  const pedirApagar = (o: Origem, y: number): void => {
    const e = base.entidades[o.id];
    if (!e || o.id === 'entrada') return;
    if (ehAtalhoEm(e, o.pai)) void tirarAtalho(o);
    else if (aApagar(base, o.id).size <= 1) void apagarEntidade(o.id);
    else abrirMenu({ tipo: 'apagar', o, y });
  };

  // A árvore abre até onde você está, venha a vista de onde vier (a tela, a busca, a trilha).
  const caminhoAberto = vista.tipo === 'entidade' ? vista.caminho.join('>') : '';
  useEffect(() => { if (caminhoAberto) abrirChaves(prefixos(caminhoAberto)); }, [caminhoAberto]);
  // Alt+N abre o menu Novo de qualquer lugar.
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.code === 'KeyN') { ev.preventDefault(); setMenu({ tipo: 'novo', y: yAbaixoDe('[data-novo]'), n: ++nMenu }); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);

  const chaves = chavesComFilhos(base), tudoAberto = chaves.every(k => abertos.has(k)), rotuloTudo = tudoAberto ? t.recolherTudo : t.expandirTudo;
  const alternarMenu = (tipo: 'novo' | 'ordem', seletor: string): void => (menu?.tipo === tipo ? fechar() : abrirMenu({ tipo, y: yAbaixoDe(seletor) }));
  const caixa = (ch: string): string => 'caixa-arvore' + (arraste.alvo === ch ? ' alvo-soltar' : '');

  return (
    <CtxLado value={{ ...arraste, menuNo: (o, arrastavel, y) => abrirMenu({ tipo: 'no', o, arrastavel, y }), pedirApagar }}>
      <aside id="lado" className={'lado' + (emArraste ? ' em-arraste' : '')} aria-label={t.navegacao} ref={ladoRef}>
        <div className="lado-trilho">
          <button className="trilho-item trilho-logo" type="button" aria-label={t.bedrockInicio} title={t.inicio} onClick={irInicio}>b</button>
          <button className="trilho-item" type="button" aria-label={t.buscar} title={teclas(t.buscarDica)} onClick={abrirBusca}><Svg de={LUPA} /></button>
          <button className="trilho-item" type="button" aria-label={t.inicio} title={t.inicio} aria-current={atual === 'inicio' ? 'page' : undefined} onClick={irInicio}><Svg de={CASA} /></button>
          <button className="trilho-item" type="button" aria-label={t.grafo} title={t.grafo} aria-current={atual === 'grafo' ? 'page' : undefined} onClick={irGrafo}><Svg de={GRAFO} /></button>
          <button className="trilho-item" type="button" aria-label={t.pendencias} title={t.pendencias} aria-current={atual === 'pendencias' ? 'page' : undefined} onClick={irPendencias}><Svg de={PENDENCIAS} /></button>
          {comNuvem && <button className="trilho-item" type="button" aria-label={t.chegou} title={t.chegou} aria-current={atual === 'chegou' ? 'page' : undefined} onClick={irChegou}><Svg de={NUVEM} /></button>}
          {base.entidades.entrada && <button className="trilho-item" type="button" aria-label={nomeDe(base.entidades.entrada)} title={nomeDe(base.entidades.entrada)} aria-current={vista.tipo === 'entidade' && vista.id === 'entrada' ? 'page' : undefined} onClick={() => abrir('entrada', ['entrada'])}><Svg de={BANDEJA} /></button>}
          {[base.raizFrentes, base.raizProjetos].map((ids, k) => ids.length > 0 && (
            <Fragment key={k}>
              <span className="trilho-sep" aria-hidden="true" />
              {ids.map(id => { const e = base.entidades[id]; return e && <button key={id} className="trilho-item" type="button" aria-label={e.titulo} title={e.titulo} aria-current={vista.tipo === 'entidade' && vista.caminho.includes(id) ? 'page' : undefined} onClick={() => abrir(id, [id])}><IconeNo e={e} /></button>; })}
            </Fragment>
          ))}
          <Conta compacta />
        </div>
        <div className="lado-cheio">
        <button className="logo" type="button" aria-label={t.bedrockInicio} onClick={irInicio}>bedrock</button>
        <button className="busca" type="button" onClick={abrirBusca}><Svg de={LUPA} />{t.buscar}<kbd>{teclas('Ctrl K')}</kbd></button>
        <div className="grupo">
          <button type="button" className="ent" aria-current={atual === 'inicio' ? 'page' : undefined} onClick={irInicio}><Svg de={CASA} className="casa-ic" /><span className="nome-ent">{t.inicio}</span></button>
          <button type="button" className="ent" aria-current={atual === 'grafo' ? 'page' : undefined} onClick={irGrafo}><Svg de={GRAFO} /><span className="nome-ent">{t.grafo}</span></button>
          <button type="button" className="ent" aria-current={atual === 'pendencias' ? 'page' : undefined} onClick={irPendencias}><Svg de={PENDENCIAS} /><span className="nome-ent">{t.pendencias}</span>{naSemana > 0 && <span className="qtd" title={plural(naSemana, t.venceSemana)}>{naSemana}</span>}</button>
          {comNuvem && <button type="button" className="ent" aria-current={atual === 'chegou' ? 'page' : undefined} onClick={irChegou}><Svg de={NUVEM} /><span className="nome-ent">{t.chegou}</span>{paraEscolher > 0 && <span className="qtd" title={plural(paraEscolher, t.paraEscolher)}>{paraEscolher}</span>}</button>}
          {base.entidades.entrada && <Ramo ids={['entrada']} cam={[]} paiId="entrada" />}
        </div>
        <div className="barra-arvore">
          <button type="button" className="btn-novo" data-novo data-ancora-menu aria-haspopup="menu" aria-expanded={menu?.tipo === 'novo'} title={teclas(t.criarDica)} onClick={() => alternarMenu('novo', '[data-novo]')}><Svg de={SOMA} />{t.novo}</button>
          <span className="ferr-arvore">
            <button type="button" className="ferr" data-ordenar data-ancora-menu aria-haspopup="menu" aria-expanded={menu?.tipo === 'ordem'} aria-label={t.ordenar} title={t.ordenar} onClick={() => alternarMenu('ordem', '[data-ordenar]')}><Svg de={ORDENAR} /></button>
            <button type="button" className="ferr" aria-label={rotuloTudo} title={rotuloTudo} onClick={() => definirAbertos(tudoAberto ? [...abertos].filter(k => !chaves.includes(k)) : [...abertos, ...chaves])}><Svg de={tudoAberto ? RECOLHER : EXPANDIR} /></button>
          </span>
        </div>
        <div className="grupo">
          <div className="cabeca-grupo"><span className="rotulo">{t.frentes}</span><button type="button" className="mais-grupo" aria-label={t.novaFrente} title={t.novaFrente} onClick={() => comecarCriacao('frente', 'raiz:frentes')}><Svg de={SOMA} /></button></div>
          <div className={caixa('raiz:frentes')} data-raiz="frentes">
            <Ramo ids={base.raizFrentes} cam={[]} paiId="frentes" />
            {!base.raizFrentes.length && criando?.chave !== 'raiz:frentes' && <p className="arvore-vazia">{t.nenhumaFrente}</p>}
          </div>
        </div>
        {(base.raizProjetos.length > 0 || criando?.chave === 'raiz:projetos') && (
          <div className="grupo">
            <div className="cabeca-grupo"><span className="rotulo">{t.projetos}</span><button type="button" className="mais-grupo" aria-label={t.novoProjeto} title={t.novoProjeto} onClick={() => comecarCriacao('projeto', 'raiz:projetos')}><Svg de={SOMA} /></button></div>
            <div className={caixa('raiz:projetos')} data-raiz="projetos"><Ramo ids={base.raizProjetos} cam={[]} paiId="projetos" /></div>
          </div>
        )}
        <Conta />
        </div>
      </aside>
      {menu && <MenusLado m={menu} fechar={fechar} abrirMenu={abrirMenu} pedirApagar={pedirApagar} />}
      {fantasma}
    </CtxLado>
  );
}
