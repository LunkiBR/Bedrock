// A conta: o botão no pé da lateral (ou o ícone do trilho, com a lateral recolhida) e o menu dela, que abre para cima.
// Sem foto não há avatar: só o nome e o e-mail. A foto é uma escolha da pessoa, em Configurações > Conta.
import { useRef, type ReactElement } from 'react';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { Avatar } from '@/ui/Avatar';
import { Svg } from '@/ui/Svg';
import { ICONES } from '@/ui/icones-svg';
import { abrirAjustes, abrirFeedback, sairPerfil, useLoja } from '@/loja';
import { alternarTema, useTema } from '@/telas/ajustes/leitura';
import { IC_CONTA, IC_FEEDBACK, IC_SOBE_DESCE } from './icones-ajustes';
import { teclas } from '@/ui/teclas';
import { f, useT } from '@/i18n';

// Cada item e para onde ele leva: a seção certa das Configurações.
const SECAO: Record<string, string> = { config: 'conta', atalhos: 'atalhos', fontes: 'conexoes', ajuda: 'sobre' };
const Chip = ({ teclas: t }: { teclas: string }): ReactElement => <span className="atalho">{teclas(t).split(' ').map(k => <kbd key={k}>{k}</kbd>)}</span>;

export function Conta({ compacta = false }: { compacta?: boolean }): ReactElement {
  const t = useT().shell.conta;
  const rasa = useTema() === 'rasa';
  const p = useLoja(e => e.sessao?.atual);
  const ajustes = useLoja(e => e.ajustes);
  // As conexões ligadas: o leitor com endereço e as sessões sendo lidas.
  const ligadas = Number(!!ajustes?.leitorUrl) + Number(!!ajustes?.sessoesLendo);

  // Abrir as Configurações devolve o foco à janela dela, não ao botão; só o tema (e fechar sem escolher) volta ao botão da conta.
  const navegou = useRef(false);
  const escolher = (valor: string): void => {
    navegou.current = valor in SECAO || valor === 'feedback';
    if (valor === 'tema') void alternarTema();
    else if (valor === 'sair') void sairPerfil();
    else if (valor === 'feedback') abrirFeedback();
    else if (navegou.current) abrirAjustes(SECAO[valor]);
  };
  const rotulo = f(t.rotuloConta, { nome: p?.nome ?? '' });
  return (
    <Menu.Root positioning={{ placement: compacta ? 'right-end' : 'top-start', gutter: 8 }} onSelect={d => escolher(d.value)}
      finalFocusEl={() => (navegou.current ? document.body : null)} onOpenChange={d => { if (d.open) navegou.current = false; }}>
      <Menu.Trigger asChild>
        {compacta
          ? <button type="button" className="trilho-item conta-trilho" aria-label={rotulo} title={p?.nome}>{p?.foto ? <Avatar foto={p.foto} tamanho={26} /> : <Svg de={IC_CONTA} />}</button>
          : (
            <button type="button" className="conta" aria-label={rotulo}>
              <Avatar foto={p?.foto} tamanho={30} />
              <span className="quem"><b>{p?.nome}</b><small>{p?.email || t.perfilLocal}</small></span>
              <Svg de={IC_SOBE_DESCE} className="seta-conta" />
            </button>
          )}
      </Menu.Trigger>
      <MenuConteudo rotulo={t.conta} className="da-conta">
        <div className="quem-menu">
          <Avatar foto={p?.foto} tamanho={40} />
          <span><b>{p?.nome}</b><small>{p?.email || t.perfilLocalLongo}</small></span>
        </div>
        <Menu.Separator className="sep" />
        <Menu.Item value="config"><Svg de={ICONES.config} />{t.configuracoes}<Chip teclas="Ctrl ," /></Menu.Item>
        <Menu.Item value="atalhos"><Svg de={ICONES.atalhos} />{t.atalhos}<Chip teclas="Ctrl /" /></Menu.Item>
        <Menu.Item value="fontes"><Svg de={ICONES.fontes} />{t.fontes}{ligadas > 0 && <span className="atalho">{ligadas}</span>}</Menu.Item>
        <Menu.Item value="tema"><Svg de={rasa ? ICONES.tema : ICONES.sol} />{rasa ? t.temaEscuro : t.temaClaro}</Menu.Item>
        <Menu.Item value="ajuda"><Svg de={ICONES.ajuda} />{t.ajuda}</Menu.Item>
        <Menu.Item value="feedback"><Svg de={IC_FEEDBACK} />{t.feedback}</Menu.Item>
        <Menu.Separator className="sep" />
        <Menu.Item value="sair"><Svg de={ICONES.sair} />{t.sair}</Menu.Item>
      </MenuConteudo>
    </Menu.Root>
  );
}
