// As peças pequenas do Código, as mesmas do protótipo: tamanho da mudança, checks, estado da PR e o link do repositório.
import type { ReactElement } from 'react';
import { quadradinhos, urlRepo, type ChecksPr, type EstadoPr } from '@contrato/github';
import { plural, tt, useT } from '@/i18n';
import { Svg } from '@/ui/Svg';
import { EXTERNO, IC_CHECK, IC_PR, REPO } from '@/ui/icones-svg';
import '@/estilos/codigo.css';

// Lido na hora do uso (o idioma pode mudar com o app aberto).
export const ROT_CHECK: Record<ChecksPr, string> = {
  get passaram() { return tt().codigo.checks.passaram; },
  get rodando() { return tt().codigo.checks.rodando; },
  get falharam() { return tt().codigo.checks.falharam; }
};

export const nArq = (n: number): string => plural(n, tt().codigo.pecas.arquivos);
export const inicial = (nome: string): string => Array.from(nome)[0] ?? '?';

export function Externo(): ReactElement { return <Svg de={EXTERNO} />; }

// O ícone do estado da PR (aberta, entrou, fechada sem entrar). Com `dica`, ele diz o estado ao passar o mouse.
export function IcPr({ estado, dica = false }: { estado: EstadoPr; dica?: boolean }): ReactElement {
  const t = useT().codigo;
  return <span className={'pr-ic ' + estado} {...(dica ? { title: t.estadoPr[estado] } : {})}><Svg de={IC_PR[estado]} /></span>;
}

// "+48 −19". Sem número (ainda não lido), fica o espaço, para as colunas da lista não pularem.
export function Dif({ mais, menos }: { mais: number | null; menos: number | null }): ReactElement {
  return mais === null || menos === null
    ? <span className="dif" />
    : <span className="dif"><span className="pr-mais">+{mais}</span><span className="pr-menos">−{menos}</span></span>;
}

// Cinco quadradinhos, como no GitHub: a proporção do que entrou e saiu.
export function Barra({ mais, menos }: { mais: number | null; menos: number | null }): ReactElement {
  if (mais === null || menos === null) return <span className="dif-barra vazia" aria-hidden="true" />;
  const { v, r } = quadradinhos(mais, menos);
  return (
    <span className="dif-barra" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => <i key={i} className={i < v ? 'b-m' : i < v + r ? 'b-n' : undefined} />)}
    </span>
  );
}

export function Ck({ checks }: { checks: ChecksPr | null }): ReactElement {
  const t = useT().codigo.checks;
  return checks
    ? <span className={'ck ' + checks} role="img" aria-label={t[checks]} title={t[checks]}><Svg de={IC_CHECK[checks]} /></span>
    : <span className="ck vazio" aria-hidden="true" />;
}

// "dono/nome · main ↗": o repositório como um link só.
export function LinkRepo({ nome, ramo }: { nome: string; ramo?: string | undefined }): ReactElement {
  const t = useT().codigo;
  return (
    <a className="repo-link" href={urlRepo(nome)} target="_blank" rel="noopener" title={t.pecas.abrirNoGithub}>
      <Svg de={REPO} />{nome}{ramo && <span className="repo-ramo">· {ramo}</span>}<Svg de={EXTERNO} />
    </a>
  );
}
