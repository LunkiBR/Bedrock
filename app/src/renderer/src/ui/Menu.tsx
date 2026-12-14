// O menu do app sobre o Ark UI (teclado, foco, posição e fechar fora já resolvidos), com o visual .menu do protótipo.
// Uso:
//   <Menu.Root onSelect={d => ...}>
//     <Menu.Trigger asChild><button>...</button></Menu.Trigger>   (ou <Menu.ContextTrigger> para o botão direito)
//     <MenuConteudo rotulo="Opções"><Menu.Item value="abrir">Abrir</Menu.Item></MenuConteudo>
//   </Menu.Root>
// Item marcado: <Menu.RadioItemGroup value=...><Menu.RadioItem value="x">Texto<Svg de={OK} /></Menu.RadioItem></Menu.RadioItemGroup>
// (o .ok aparece com aria-checked). Separador: <Menu.Separator className="sep" />. Perigo: className="perigo" no Item.
import { Menu } from '@ark-ui/react/menu';
import { Portal } from '@ark-ui/react/portal';
import type { ReactElement, ReactNode } from 'react';

export { Menu };

export function MenuConteudo({ children, rotulo, className }: { children: ReactNode; rotulo?: string; className?: string }): ReactElement {
  return (
    <Portal>
      <Menu.Positioner className="menu-posicao">
        <Menu.Content className={'menu aberto' + (className ? ' ' + className : '')} aria-label={rotulo}>
          {children}
        </Menu.Content>
      </Menu.Positioner>
    </Portal>
  );
}
