// Nota e pessoa: ler e editar são a mesma coisa. Cabeçalho, propriedades, o texto vivo e as fontes.
import { useEffect, useState, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import { agoraIso } from '@/dominio';
import { f, tt, useT } from '@/i18n';
import { lerEstado, mudar, useLoja } from '@/loja';
import { dobrar, limpar } from '@/busca/ranking';
import { Fontes } from '@/fontes/Fontes';
import { Historico } from '@/historico/Historico';
import { Cabecalho } from './Cabecalho';
import { Documento } from './nota/Documento';
import { Propriedades } from './nota/Propriedades';
import '@/estilos/nota.css';

export function Nota({ id }: { id: string }): ReactElement | null {
  const e = useLoja(s => (s.base as Base).entidades[id]);
  const t = useT().telas.nota;
  // O texto que acabou de ser salvo aparece já, sem esperar a volta do principal.
  const [pendente, setPendente] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  // Aberta pela busca numa seção: rola até o subtítulo dela (depois do App levar a tela ao topo). Seção sem subtítulo, como o título da nota, fica no topo.
  const vista = useLoja(s => s.vista);
  const secao = vista.tipo === 'entidade' && vista.id === id ? vista.secao : undefined;
  useEffect(() => {
    if (!secao) return;
    const alvo = dobrar(limpar(secao));
    const q = requestAnimationFrame(() => {
      const h = [...document.querySelectorAll<HTMLElement>('.doc h3, .doc h4')].find(x => dobrar(limpar(x.textContent ?? '')) === alvo);
      h?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(q);
  }, [vista]);
  if (!e) return null;
  const md = pendente ?? e.conteudo ?? '';

  const salvar = (novo: string): void => {
    const atual = lerEstado().base?.entidades[id];
    if (!atual) return;
    setPendente(novo); setSalvo(true);
    void mudar({ entidades: { [id]: { ...atual, conteudo: novo, mudouEm: agoraIso() } }, rotulo: f(tt().telas.nota.escreveuEm, { nome: atual.titulo }) })
      .then(() => setPendente(p => (p === novo ? null : p)));
  };

  return (
    <>
      <Cabecalho e={e} />
      <Propriedades e={e} md={md} salvo={salvo} />
      <article className="doc" aria-label={f(t.documentoDe, { nome: e.titulo })}><Documento md={md} aoSalvar={salvar} /></article>
      <Fontes entidade={id} />
      <Historico entidade={id} />
    </>
  );
}
