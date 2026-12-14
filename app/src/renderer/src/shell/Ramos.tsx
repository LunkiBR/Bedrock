// As árvores da sidebar (Entrada, Frentes, Projetos): linhas, galhos, atalhos e a linha de criar no lugar.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Base, Entidade } from '@contrato/base';
import { ROTULO, achar, caminhoDe, ehNota, filhosDe, marcaDe, nomeDe, norm, slugDe, todas } from '@/dominio';
import { f, plural, tt, useT } from '@/i18n';
import { abrir, useChegou, useLoja, useNovo } from '@/loja';
import { Svg } from '@/ui/Svg';
import { IconeNo } from '@/ui/IconeNo';
import { Peca, PECAS } from '@/ui/Peca';
import { ATALHO, DOC, MAIS_G, SETA_D } from '@/ui/icones-svg';
import { TIPOS_NOVO, idDaChave, ordenarArvore, paiDaChave, podeArrastar, prefixos, tituloLugar, type Origem, type TipoNovo } from './arvore';
import { useCtxLado } from './contextoLado';
import { cancelarCriacao, comecarCriacao, criarAgora, trocarTipo } from './criar';
import { abrirChaves, alternarChave, definirRenomeando, lerLado, useLado } from './estadoLado';
import { renomear } from './acoes';

// O ícone de uma coisa que ainda não existe: a folha, a inicial ou a peça (que já ganha a forma do nome, se houver).
export function IconeNovo({ b, tipo, nome, ch }: { b: Base; tipo: TipoNovo; nome: string; ch: string }): ReactElement {
  if (tipo === 'nota') return <Svg de={DOC} />;
  if (tipo === 'pessoa') return <span className="av-p" aria-hidden="true">{(nome || '?')[0]?.toUpperCase()}</span>;
  const slug = slugDe(nome), cor = achar(b, idDaChave(ch))?.cor ?? 'azul';
  return <Peca chave={tipo === 'projeto' ? 'novo-projeto' : PECAS[slug] ? slug : undefined} cor={cor} projeto={tipo === 'projeto'} />;
}

// A linha que nasce na árvore: nome, tipo (Tab troca), aviso de repetido. Clicar fora com um nome cria, sem nome desiste.
function LinhaCriando(): ReactElement | null {
  const t = useT().shell.ramos;
  const base = useLoja(s => s.base) as Base;
  const c = useLado(s => s.criando);
  const input = useRef<HTMLInputElement>(null);
  const [nome, setNome] = useState(c?.titulo ?? '');
  useEffect(() => {
    const i = input.current;
    if (!i) return;
    i.focus();
    i.setSelectionRange(i.value.length, i.value.length);
    i.closest('li')?.scrollIntoView({ block: 'nearest' });
  }, []);
  if (!c) return null;
  const varios = c.tipos.length > 1, limpo = nome.trim();
  // Uma coisa só com o mesmo nome: avisa antes de criar a segunda, e leva à que já existe.
  const igual = limpo ? todas(base).find(x => norm(x.titulo) === norm(limpo)) : undefined;
  const onde = igual ? caminhoDe(base, igual.id).slice(0, -1).map(id => achar(base, id)?.titulo).join(' › ') : '';
  return (
    <li className="criando" onPointerDown={ev => { if ((ev.target as HTMLElement).closest('button')) ev.preventDefault(); }}>
      <div className="no criando-no">
        <span className="seta-no" aria-hidden="true" />
        <span className="ic-tipo"><IconeNovo b={base} tipo={c.tipo} nome={limpo} ch={c.chave} /></span>
        <input
          ref={input} className="nome-novo" id="nomeNovo" autoComplete="off" spellCheck={false} maxLength={200}
          value={nome} onChange={ev => setNome(ev.target.value)}
          aria-label={f(t.nomeNovoEm[c.tipo], { lugar: tituloLugar(base, c.chave) })} aria-describedby="dicaNovo" placeholder={t.nomeDe[c.tipo]}
          onKeyDown={ev => {
            if (ev.key === 'Enter') { ev.preventDefault(); void criarAgora(ev.currentTarget.value); }
            else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancelarCriacao(); }
            else if (ev.key === 'Tab' && varios) { ev.preventDefault(); trocarTipo(ev.shiftKey ? -1 : 1); }
          }}
          // Perder o foco para fora da linha cria (como renomear no Finder); os botões da linha não tiram o foco.
          onBlur={() => setTimeout(() => { if (lerLado().criando && document.activeElement !== input.current) void criarAgora(input.current?.value ?? ''); }, 0)}
        />
        {varios && <button type="button" className="chip-tipo" title={t.trocarTipo} onClick={() => { trocarTipo(); input.current?.focus(); }}>{TIPOS_NOVO[c.tipo]}</button>}
      </div>
      <div className="dica-novo" id="dicaNovo">
        <span className="aviso-novo" aria-live="polite">
          {igual && <>{onde ? f(t.jaExisteEm, { nome: nomeDe(igual), onde }) : f(t.jaExiste, { nome: nomeDe(igual) })} <button type="button" onClick={() => { cancelarCriacao(); abrir(igual.id); }}>{t.abrir}</button></>}
        </span>
        <span>{varios ? t.dica : t.dicaUm}</span>
      </div>
    </li>
  );
}

interface LinhaProps { e: Entidade; cam: string[]; paiId: string; lista: string }

// O nome da linha em edição: Enter ou clicar fora grava, Esc desiste. Desfazer vem no aviso.
function NomeEditando({ e, chave }: { e: Entidade; chave: string }): ReactElement {
  const t = useT().shell.ramos;
  const input = useRef<HTMLInputElement>(null);
  const feito = useRef(false);
  useEffect(() => { input.current?.select(); }, []);
  const sair = (gravar: boolean): void => {
    if (feito.current) return;
    feito.current = true;
    // A linha volta a ser botão depois de gravar: o foco vai para ela pela chave.
    const focar = (): void => { setTimeout(() => document.querySelector<HTMLElement>('.no[data-no="' + chave + '"] > .ent')?.focus(), 0); };
    if (gravar) void renomear(e.id, input.current?.value ?? '').then(focar);
    else { definirRenomeando(null); focar(); }
  };
  return (
    <input
      ref={input} className="nome-novo" defaultValue={e.titulo} autoFocus autoComplete="off" spellCheck={false} maxLength={200} aria-label={f(t.novoNome, { nome: e.titulo })}
      onKeyDown={ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); sair(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); sair(false); }
      }}
      onBlur={() => sair(true)}
    />
  );
}

function Linha({ e, cam, paiId, lista }: LinhaProps): ReactElement {
  const t = useT().shell.ramos;
  const base = useLoja(s => s.base) as Base;
  const vista = useLoja(s => s.vista);
  const abertos = useLado(s => s.abertos);
  const renomeando = useLado(s => s.renomeando);
  const ctx = useCtxLado();
  const c = [...cam, e.id], chave = c.join('>');
  const fl = cam.includes(e.id) ? [] : filhosDe(base, e);
  const lugar = !ehNota(e) && !cam.includes(e.id), aberto = lugar && abertos.has(chave);
  const atalho = e.casa && e.casa !== paiId;
  const marca = marcaDe(e), novo = useNovo(e.id), chegou = useChegou(e.id);
  const atual = vista.tipo === 'entidade' ? vista.id : null;
  const arrastavel = podeArrastar(e, lista), o: Origem = { id: e.id, ch: chave, pai: lista };
  const aqui = ctx.alvo === chave, editando = renomeando === chave;
  const classe = 'no' + (aberto ? ' aberto' : '') + (aqui ? ' alvo-soltar' : '') + (aqui && ctx.mola ? ' mola' : '') + (ctx.arrastando === chave ? ' arrastando' : '') + (ctx.chegou === chave || chegou ? ' chegou' : '') + (editando ? ' criando-no' : '');
  return (
    <li>
      <div
        className={classe} data-no={chave} {...(arrastavel ? { 'data-arrastavel': '' } : {})}
        onPointerDown={ev => { if (arrastavel) ctx.iniciarArraste(ev, o); }}
        onContextMenu={ev => { ev.preventDefault(); ctx.menuNo(o, arrastavel, ev.clientY); }}
      >
        {fl.length && lugar
          ? <button type="button" className="seta-no" aria-expanded={aberto} aria-label={f(aberto ? t.recolher : t.expandir, { nome: nomeDe(e) })} onClick={() => alternarChave(chave)}><Svg de={SETA_D} /></button>
          : <span className="seta-no" aria-hidden="true" />}
        {editando ? <><span className="ic-tipo"><IconeNo e={e} /></span><NomeEditando e={e} chave={chave} /></> : <button
          type="button" className="ent" aria-current={atual === e.id ? 'page' : undefined}
          onClick={() => { abrir(e.id, c); abrirChaves(prefixos(lugar ? chave : paiDaChave(chave)).filter(Boolean)); }}
          onKeyDown={ev => {
            if (ev.key === 'Delete') { ev.preventDefault(); ctx.pedirApagar(o, ev.currentTarget.closest('.no')!.getBoundingClientRect().bottom + 4); }
            else if (ev.key === 'F2' && e.id !== 'entrada') { ev.preventDefault(); definirRenomeando(chave); }
          }}
        >
          <IconeNo e={e} />
          <span className="nome-ent">{nomeDe(e)}</span>
          {atalho && <><span className="atalho-no" title={f(t.atalhoDica, { casa: achar(base, e.casa) ? nomeDe(achar(base, e.casa) as Entidade) : tt().shell.arvore.projetos })}><Svg de={ATALHO} /></span><span className="so-leitor">{t.atalho}</span></>}
          {novo
            ? <><i className="ponto p-novo" title={t.mudouNaoAberto} /><span className="so-leitor">{t.mudouNaoAbertoLeitor}</span></>
            : marca && <><i className={'ponto p-' + marca} title={ROTULO[marca]} /><span className="so-leitor">{ROTULO[marca]}</span></>}
          {fl.length > 0 && <span className="qtd" aria-label={plural(fl.length, t.itens)}>{fl.length}</span>}
        </button>}
        {lugar && <button type="button" className="mais-no" tabIndex={-1} aria-label={f(t.criarEm, { nome: nomeDe(e) })} title={t.criarAqui} onClick={() => comecarCriacao('nota', chave)}><Svg de={MAIS_G} /></button>}
      </div>
      {lugar && <div className="galho" inert={!aberto}><Ramo ids={fl.map(x => x.id)} cam={c} paiId={e.id} /></div>}
    </li>
  );
}

// ids: o que aparece nesta lista; cam: o caminho até o pai (vazio no topo); paiId: quem é o pai ('frentes', 'projetos' ou 'entrada' no topo).
export function Ramo({ ids, cam, paiId }: { ids: string[]; cam: string[]; paiId: string }): ReactElement {
  const base = useLoja(s => s.base) as Base;
  const ordem = useLado(s => s.ordem);
  const criando = useLado(s => s.criando);
  const lista = cam.length ? cam.join('>') : 'raiz:' + paiId;
  const itens = ordenarArvore(ids.map(id => base.entidades[id]).filter((x): x is Entidade => !!x), ordem);
  return (
    <ul className="arvore">
      {criando?.chave === lista && <LinhaCriando key={lista + '\u0000' + criando.titulo} />}
      {itens.map(e => <Linha key={e.id} e={e} cam={cam} paiId={paiId} lista={lista} />)}
    </ul>
  );
}
