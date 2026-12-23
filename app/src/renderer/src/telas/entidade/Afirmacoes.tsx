// O que vale num projeto, com quem disse cada coisa: as decisões e os fatos do estado dele, o mais novo primeiro.
// O que outra decisão trocou fica só na busca; o que está em aberto, em Pendências.
import { useEffect, useState, type ReactElement } from 'react';
import type { Base } from '@contrato/base';
import type { AfirmacaoBusca } from '@contrato/busca';
import { f, tt, useT } from '@/i18n';
import { api, useLoja } from '@/loja';
import { ICONE_MUD } from '@/mudou';
import { meusNomes, quemRegistrou } from '@/pendencias';
import { Svg } from '@/ui/Svg';
import '@/estilos/nuvem.css';

const A_VISTA = 6, PASSO = 20;
const dataCurta = (d: string): string => f(tt().dominio.quando.dataCurta, { d: d.slice(8, 10), m: d.slice(5, 7) });

export function Afirmacoes({ projeto }: { projeto: string }): ReactElement | null {
  const t = useT().telas.entidade;
  const base = useLoja(e => e.base) as Base, perfil = useLoja(e => e.sessao?.atual?.nome ?? '');
  const [todas, setTodas] = useState<AfirmacaoBusca[]>([]);
  const [ver, setVer] = useState(A_VISTA);
  // Relê quando a base muda: é quando o agente, ou a nuvem, pode ter gravado outra.
  useEffect(() => {
    let vivo = true;
    api().afirmacoes().then(l => { if (vivo) setTodas(l); }, () => undefined);
    return () => { vivo = false; };
  }, [projeto, base]);
  const lista = todas.filter(a => a.entidade === projeto && !a.substituida && a.tipo !== 'em_aberto').toSorted((a, b) => b.data.localeCompare(a.data)), meus = meusNomes(base, perfil);
  if (!lista.length) return null;
  return (
    <section className="bloco-visao">
      <div className="cabeca-secao"><h3>{t.vale}</h3></div>
      <ul className="afirma">
        {lista.slice(0, ver).map(a => <li key={a.id}><Svg de={ICONE_MUD[a.tipo]} /><span>{a.texto}</span><span className="quem-disse">{quemRegistrou(a.quemDisse, meus)} · {dataCurta(a.data)}</span></li>)}
      </ul>
      {lista.length > ver && <button type="button" className="btn" onClick={() => setVer(ver + PASSO)}>{f(t.valeMais, { n: lista.length - ver })}</button>}
    </section>
  );
}
