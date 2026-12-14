// O fundo do painel: a arte atrás da barra e do começo da tela.
// A órbita vem no tom da entidade aberta (a da marca no Início e nas telas sem dono); com o Bedrock vazio, as nuvens da marca no canto.
// O desenho é o mesmo em todas as cores, então ao trocar de tela só a cor se dissolve: a camada nova entra enquanto a velha sai.
import { useEffect, useState, type ReactElement } from 'react';
import { frentes, projetos } from '@/dominio';
import { useLoja } from '@/loja';
import { useTema } from '@/telas/ajustes/leitura';

export function Fundo(): ReactElement {
  const sufixo = useTema() === 'rasa' ? '-clara' : '';
  const peca = useLoja(e => {
    const { base, vista } = e;
    if (!base) return 'orbita-marca';
    if (vista.tipo === 'inicio') return frentes(base).length || projetos(base).length ? 'orbita-marca' : 'nuvens-marca';
    if (vista.tipo === 'entidade') {
      // Uma nota não tem cor: herda a de quem a guarda, de perto para longe.
      for (const id of [vista.id, ...[...vista.caminho].reverse()]) { const cor = base.entidades[id]?.cor; if (cor) return 'orbita-' + cor; }
    }
    return 'orbita-marca';
  });
  const chave = peca + sufixo; // no tema claro, a mesma peça na versão em tinta (arte/<peca>-clara.webp)
  const [pilha, setPilha] = useState([chave]);
  useEffect(() => {
    setPilha(p => (p[p.length - 1] === chave ? p : [p[p.length - 1] as string, chave]));
    const t = setTimeout(() => setPilha(p => p.slice(-1)), 1000); // passada a troca, só a camada nova fica na memória
    return () => clearTimeout(t);
  }, [chave]);
  return (
    <div className="fundo" aria-hidden="true">
      {pilha.map(c => (
        <span key={c} className={'camada ' + (c.startsWith('nuvens') ? 'nuvens ' : 'orbita ') + (c === chave ? 'entra' : 'sai')}
          style={{ backgroundImage: 'url("' + new URL('arte/' + c + '.webp', document.baseURI).href + '")' }} />
      ))}
    </div>
  );
}
