// Os cartões da frente (peça e nome) e as bands dos projetos, com a prévia e o "…". Usados na Início e na visão.
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactElement } from 'react';
import { HUE, type Entidade } from '@contrato/base';
import { quandoMudou } from '@/dominio';
import { f, plural, useT } from '@/i18n';
import { abrir, useChegou, useNovo } from '@/loja';
import { ICONE_MUD, rotuloMud, type Mudou } from '@/mudou';
import { Peca } from '@/ui/Peca';
import { useAtiva } from '@/ui/Previa';
import { Svg } from '@/ui/Svg';
import { Opcoes } from './Opcoes';

export const ATIV = { hoje: 1, semana: 0.6, parado: 0.22 } as const;

// O estilo da band: o matiz do projeto, a arte do mesmo nome e o quanto ela se acende pela atividade.
export function estiloBand(pr: Entidade): CSSProperties {
  const cor = pr.cor ?? 'roxo';
  return { '--h': HUE[cor], '--arte': 'url("' + new URL('bands/' + cor + '.png', document.baseURI).href + '")', '--ativ': ATIV[pr.atividade ?? 'semana'] } as CSSProperties;
}

// Clicar (menos no "…" e no que mora fora do cartão, como o menu) ou Enter/Espaço no próprio cartão abre a entidade.
export const ativar = (id: string, caminho?: string[]) => ({
  onClick: (ev: MouseEvent<HTMLElement>) => {
    const t = ev.target as HTMLElement;
    if (ev.currentTarget.contains(t) && !t.closest('.mais')) abrir(id, caminho);
  },
  onKeyDown: (ev: KeyboardEvent<HTMLElement>) => {
    if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); abrir(id, caminho); }
  }
});

function Sinal({ e }: { e: Entidade }): ReactElement {
  const t = useT().telas.cartao;
  const c = e.itens.filter(([s]) => s === 'conflito').length, i = e.itens.filter(([s]) => s === 'incerto').length;
  if (c) return <span className="sinal atencao"><i className="ponto p-conflito" />{f(t.emConflito, { n: c })}</span>;
  if (i) return <span className="sinal atencao"><i className="ponto p-incerto" />{plural(i, t.incertos)}</span>;
  return <span className="sinal">{f(t.mudou, { quando: quandoMudou(e.mudouEm) })}</span>;
}

export function Cartao({ f, caminho }: { f: Entidade; caminho?: string[] | undefined }): ReactElement {
  const ativa = useAtiva(f.id);
  return (
    <div className={'frente' + (ativa ? ' ativa' : '')} data-alvo={f.id} role="button" tabIndex={0} aria-label={f.titulo} aria-describedby="previa" {...ativar(f.id, caminho)}>
      <Peca chave={f.icone} cor={f.cor} projeto={f.tipo === 'projeto'} />
      <span className="nome">{f.titulo}</span>
      <Sinal e={f} />
      <Opcoes e={f} caminho={caminho} />
    </div>
  );
}

// As linhas do que mudou, embaixo da band: o ícone do tipo e o texto; a substituída sai riscada.
function LinhasMud({ m }: { m: Mudou }): ReactElement {
  const t = useT().telas.cartao;
  const resto = m.itens.length - 2;
  return (
    <ul className="mud">
      {m.itens.slice(0, 2).map(([tp, x], i) => (
        <li key={i} style={{ '--i': i } as CSSProperties}><Svg de={ICONE_MUD[tp]} /><span>{rotuloMud(tp)}{tp === 'substituida' ? <s>{x}</s> : x}</span></li>
      ))}
      {resto > 0 && <li className="mais-mud" style={{ '--i': 2 } as CSSProperties}>{f(t.maisN, { n: resto })}</li>}
    </ul>
  );
}

// Com `mud` é o cartão da faixa Desde ontem: quem mudou e até duas mudanças no lugar da contagem, e acende quando o agente grava.
export function Band({ pr, caminho, mud }: { pr: Entidade; caminho?: string[] | undefined; mud?: Mudou | undefined }): ReactElement {
  const t = useT().telas.cartao;
  const ativa = useAtiva(pr.id), novo = useNovo(pr.id), chegou = useChegou(pr.id) && !!mud;
  const ativ = pr.atividade ?? 'semana', mudou = quandoMudou(pr.mudouEm);
  const quando = mud ? f(t.atualizadoPor, { quando: quandoMudou(mud.quando), quem: t.quem[mud.quem] })
    : ativ === 'parado' ? f(t.parado, { quando: mudou }) : f(/^\d+\/\d+$/.test(mudou) ? t.atualizadoEm : t.atualizado, { quando: mudou });
  const n = pr.itens.length;
  return (
    <div className={'cartao-band' + (ativa ? ' ativa' : '') + (novo ? ' novo' : '') + (chegou ? ' chegou' : '')} data-alvo={pr.id} role="button" tabIndex={0} aria-label={f(t.ariaProjeto, { nome: pr.titulo, quando }) + (novo ? t.novo : '')} aria-describedby="previa" {...ativar(pr.id, caminho)}>
      <div className="band" aria-hidden="true" style={estiloBand(pr)} />
      <div className="corpo-band">
        <span className="nome">{pr.titulo}</span>
        <span className="quando">{quando}</span>
        {mud ? <LinhasMud m={mud} /> : <small>{pr.conta ?? ''}{n ? (pr.conta ? ' · ' : '') + plural(n, t.pedemAtencao) : ''}</small>}
        <Opcoes e={pr} caminho={caminho} />
      </div>
    </div>
  );
}
