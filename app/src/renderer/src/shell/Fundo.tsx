// O fundo do painel: as camadas de rocha atrás da barra e do começo da tela.
// O arco vem no tom da entidade aberta (o da marca no Início e nas telas sem dono); com o Bedrock vazio, o morro no canto (no Início e no grafo).
// O desenho é o mesmo em todas as cores, então ao trocar de tela só a cor se dissolve: a camada nova entra enquanto a velha sai.
import { useEffect, useState, type ReactElement } from 'react';
import type { Cor } from '@contrato/base';
import { frentes, projetos } from '@/dominio';
import { useLoja } from '@/loja';
import { estiloArte, type Arte } from '@/ui/arte';

export function Fundo(): ReactElement {
  // "arte cor" num texto só, para o seletor da loja comparar por valor.
  const chave = useLoja((e): string => {
    const { base, vista } = e;
    if (!base) return 'arco';
    if (vista.tipo === 'inicio' || vista.tipo === 'grafo') return frentes(base).length || projetos(base).length ? 'arco' : 'morro';
    if (vista.tipo === 'entidade') {
      // Uma nota não tem cor: herda a de quem a guarda, de perto para longe.
      for (const id of [vista.id, ...[...vista.caminho].reverse()]) { const cor = base.entidades[id]?.cor; if (cor) return 'arco ' + cor; }
    }
    return 'arco';
  });
  const [pilha, setPilha] = useState([chave]);
  useEffect(() => {
    setPilha(p => (p[p.length - 1] === chave ? p : [p[p.length - 1] as string, chave]));
    const t = setTimeout(() => setPilha(p => p.slice(-1)), 700); // passada a troca, só a camada nova fica na memória
    return () => clearTimeout(t);
  }, [chave]);
  return (
    <div className="fundo" aria-hidden="true">
      {pilha.map(c => {
        const [arte, cor] = c.split(' ') as [Arte, Cor | undefined];
        return <span key={c} className={'camada ' + arte + (c === chave ? ' entra' : ' sai')} style={estiloArte(arte, cor)} />;
      })}
    </div>
  );
}
