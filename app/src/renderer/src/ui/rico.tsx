// Texto do dicionário com um pouco de forma: <b>, <i> e <code> viram elementos e {nome} vira o encaixe dado (um elemento ou texto).
// Sem innerHTML: o texto é quebrado em pedaços e cada pedaço vira um nó React.
import { Fragment, type ReactElement, type ReactNode } from 'react';

const PEDACOS = /(<(?:b|i|code)>.*?<\/(?:b|i|code)>|\{\w+\})/;

export function rico(texto: string, encaixes: Record<string, ReactNode> = {}): ReactElement {
  return (
    <>
      {texto.split(PEDACOS).map((p, i) => {
        const marca = /^<(b|i|code)>(.*)<\/\1>$/.exec(p);
        if (marca) {
          const Tag = marca[1] as 'b' | 'i' | 'code';
          return <Tag key={i}>{marca[2]}</Tag>;
        }
        const encaixe = /^\{(\w+)\}$/.exec(p);
        if (encaixe?.[1] && encaixe[1] in encaixes) return <Fragment key={i}>{encaixes[encaixe[1]]}</Fragment>;
        return p;
      })}
    </>
  );
}
