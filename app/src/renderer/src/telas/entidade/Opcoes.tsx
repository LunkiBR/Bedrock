// O "…" de um cartão: Abrir e Propriedades. Cor e ícone se escolhem no painel de propriedades, com Aplicar (um clique aqui não muda nada).
import type { ReactElement } from 'react';
import type { Entidade } from '@contrato/base';
import { f, useT } from '@/i18n';
import { abrir, abrirPropriedades } from '@/loja';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { pausarPrevia } from '@/ui/Previa';
import { Svg } from '@/ui/Svg';
import { MAIS } from '@/ui/icones-svg';

export function Opcoes({ e, caminho }: { e: Entidade; caminho?: string[] | undefined }): ReactElement {
  const t = useT().telas.opcoes;
  const escolher = (valor: string): void => {
    if (valor === 'abrir') abrir(e.id, caminho);
    else if (valor === 'propriedades') abrirPropriedades(e.id, caminho);
  };
  return (
    <Menu.Root onSelect={d => escolher(d.value)} onOpenChange={d => pausarPrevia(d.open)} positioning={{ placement: 'bottom-end', gutter: 4 }}>
      <Menu.Trigger asChild>
        <button type="button" className="icone-btn mais" aria-label={f(t.opcoesDe, { nome: e.titulo })}><Svg de={MAIS} /></button>
      </Menu.Trigger>
      <MenuConteudo rotulo={t.opcoes}>
        <Menu.Item value="abrir">{t.abrir}</Menu.Item>
        <Menu.Item value="propriedades">{t.propriedades}</Menu.Item>
      </MenuConteudo>
    </Menu.Root>
  );
}
