// Um menu do Ark UI que nasce já aberto, sem gatilho: quem o monta decide quando ele existe e onde fica.
// Serve ao botão direito, ao Alt+N e à confirmação de apagar (um só menu para toda a árvore, em vez de um por linha).
// Escolher um item não fecha sozinho: quem monta tira o menu da tela. Esc devolve o foco para onde `devolverFoco` disser.
import type { ReactElement, ReactNode } from 'react';
import { Menu, MenuConteudo } from '@/ui/Menu';

export interface Ancora { x: number; y: number; width: number; height: number }

interface Props {
  // Onde o menu se prende: um retângulo (um ponto tem largura e altura 0).
  ancora: () => Ancora;
  // A largura do menu acompanha a da âncora (os menus da sidebar ocupam a coluna toda).
  mesmaLargura?: boolean;
  deslocamento?: { mainAxis?: number; crossAxis?: number };
  rotulo: string;
  classe?: string;
  // Valor do item que começa em destaque.
  destaque?: string;
  letras?: boolean;
  aoFechar: () => void;
  // Para onde o foco volta quando o menu fecha por Esc.
  devolverFoco?: () => HTMLElement | null;
  children: ReactNode;
}

export function MenuFlutuante({ ancora, mesmaLargura, deslocamento, rotulo, classe, destaque, letras = true, aoFechar, devolverFoco, children }: Props): ReactElement {
  return (
    <Menu.Root
      open
      closeOnSelect={false}
      typeahead={letras}
      onOpenChange={d => { if (!d.open) aoFechar(); }}
      positioning={{ getAnchorRect: ancora, placement: 'bottom-start', gutter: 0, ...(deslocamento ? { offset: deslocamento } : {}), ...(mesmaLargura ? { sameWidth: true } : {}) }}
      {...(destaque ? { defaultHighlightedValue: destaque } : {})}
      // Esc devolve o foco a quem pediu o menu (o menu já saiu da tela, então o Ark não consegue).
      onEscapeKeyDown={() => { if (devolverFoco) setTimeout(() => devolverFoco()?.focus(), 0); }}
      // Clicar no botão que abriu o menu fecha o menu (o clique do botão), em vez de fechar e reabrir.
      onInteractOutside={ev => {
        const alvo = (ev.detail.originalEvent as Event | undefined)?.target;
        if (alvo instanceof Element && alvo.closest('[data-ancora-menu]')) ev.preventDefault();
      }}
    >
      <MenuConteudo rotulo={rotulo} {...(classe ? { className: classe } : {})}>{children}</MenuConteudo>
    </Menu.Root>
  );
}

export { Menu };
