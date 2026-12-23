// As Configurações: uma janela que flutua sobre a tela (como a do Claude), com as seções à esquerda e o conteúdo à direita.
// Não é uma vista: abre por cima de onde você está, e fechar devolve você ao mesmo lugar. Ctrl , abre, Esc fecha.
import { Fragment, useEffect, useState, type ReactElement } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { fecharAjustes, useLoja } from '@/loja';
import { useT } from '@/i18n';
import { Svg } from '@/ui/Svg';
import { Aparencia } from '@/telas/ajustes/Aparencia';
import { Conexoes } from '@/telas/ajustes/Conexoes';
import { Dados } from '@/telas/ajustes/Dados';
import { Nuvem } from '@/telas/ajustes/Nuvem';
import { atalhos } from '@/telas/ajustes/conta';
import { Perfil } from '@/telas/ajustes/Perfil';
import { Sobre } from '@/telas/ajustes/Sobre';
import { APARENCIA, CONEXOES, CONTA, DADOS, FECHAR, NUVEM, SOBRE, TECLADO } from '@/ui/icones-svg';
import '@/estilos/ajustes.css';
import '@/estilos/janela-ajustes.css';

const SECOES = [
  ['conta', CONTA], ['aparencia', APARENCIA], ['conexoes', CONEXOES], ['nuvem', NUVEM], ['atalhos', TECLADO], ['dados', DADOS], ['sobre', SOBRE]
] as const;
type Id = (typeof SECOES)[number][0];
const ehId = (s: string): s is Id => SECOES.some(([id]) => id === s);

function Conteudo({ id, ir }: { id: Id; ir: (s: Id) => void }): ReactElement {
  const t = useT().ajustes.atalhos;
  if (id === 'conta') return <Perfil />;
  if (id === 'aparencia') return <Aparencia />;
  if (id === 'conexoes') return <Conexoes />;
  if (id === 'nuvem') return <Nuvem />;
  if (id === 'dados') return <Dados />;
  if (id === 'atalhos') {
    return (
      <dl className="aj-atalhos">
        {atalhos(t).map(([k, x]) => (
          <Fragment key={k}>
            <dt>{k.split(' ').map(x => <kbd key={x}>{x}</kbd>)}</dt>
            <dd>{x}</dd>
          </Fragment>
        ))}
      </dl>
    );
  }
  return <Sobre abrirConexoes={() => ir('conexoes')} />;
}

function Janela({ secaoInicial }: { secaoInicial: string }): ReactElement {
  const t = useT().ajustes.janela;
  const [id, setId] = useState<Id>(ehId(secaoInicial) ? secaoInicial : 'conta');
  // Em janela estreita as seções viram uma fila que rola: a atual fica sempre à vista.
  useEffect(() => { document.querySelector('.aj-item[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [id]);
  return (
    <>
      <nav className="aj-lateral" aria-label={t.secoesRotulo}>
        <p className="aj-lateral-titulo">{t.titulo}</p>
        {SECOES.map(([s, ic]) => (
          <button key={s} type="button" className="aj-item" aria-current={s === id ? 'page' : undefined} onClick={() => setId(s)}><Svg de={ic} />{t.secoes[s]}</button>
        ))}
      </nav>
      <div className="aj-miolo">
        <Dialog.Title className="aj-miolo-titulo">{t.secoes[id]}</Dialog.Title>
        <div className="aj-corpo" key={id}><Conteudo id={id} ir={setId} /></div>
      </div>
      <Dialog.CloseTrigger className="aj-fechar" aria-label={t.fechar}><Svg de={FECHAR} /></Dialog.CloseTrigger>
    </>
  );
}

export function JanelaAjustes(): ReactElement {
  const t = useT().ajustes.janela;
  const j = useLoja(e => e.janelaAjustes);
  return (
    <Dialog.Root open={!!j} onOpenChange={d => { if (!d.open) fecharAjustes(); }} lazyMount unmountOnExit persistentElements={[() => document.querySelector('.aviso-criado')]} initialFocusEl={() => document.querySelector<HTMLElement>('.aj-janela')}>
      <Portal>
        <Dialog.Positioner className="aj-fundo">
          <Dialog.Content className="aj-janela" aria-label={t.rotulo} tabIndex={-1}>{j && <Janela key={j.n} secaoInicial={j.secao} />}</Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
