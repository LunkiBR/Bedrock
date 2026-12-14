// Configurações > Dados: a pasta do Bedrock, exportar as notas e apagar o que o Bedrock guarda (com confirmação).
import type { ReactElement } from 'react';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { api, avisar, falhou, trocarBase, trocarPasta, useLoja } from '@/loja';
import { f, tt, useT } from '@/i18n';
import { Linha } from './pecas';

async function exportar(): Promise<void> {
  const t = tt().ajustes.dados.exportar;
  try {
    const pasta = await api().exportar();
    if (pasta) avisar({ titulo: t.avisoTitulo, detalhe: f(t.avisoDetalhe, { pasta }) });
  } catch (e) { falhou(e); }
}

async function apagar(): Promise<void> {
  const t = tt().ajustes.dados.apagar;
  try {
    trocarBase(await api().apagarTudo());
    avisar({ titulo: t.avisoTitulo, detalhe: t.avisoDetalhe });
  } catch (e) { falhou(e); }
}

export function Dados(): ReactElement {
  const t = useT().ajustes.dados;
  const pasta = useLoja(e => e.ajustes?.pasta ?? '');
  return (
    <>
      <Linha titulo={t.pasta.titulo} texto={<>{t.pasta.texto}<br /><code>{pasta}</code></>}>
        <button type="button" className="btn" onClick={() => void api().abrirPasta().catch(falhou)}>{t.pasta.abrir}</button>
        <button type="button" className="btn" onClick={() => void trocarPasta()}>{t.pasta.trocar}</button>
      </Linha>
      <Linha titulo={t.exportar.titulo} texto={t.exportar.texto}>
        <button type="button" className="btn" onClick={() => void exportar()}>{t.exportar.botao}</button>
      </Linha>
      <div className="aj-perigo">
        <Linha titulo={t.apagar.titulo} texto={t.apagar.texto}>
          <Menu.Root positioning={{ placement: 'bottom-end', gutter: 4 }} onSelect={d => { if (d.value === 'apagar') void apagar(); }}>
            <Menu.Trigger asChild><button type="button" className="btn perigo">{t.apagar.botao}</button></Menu.Trigger>
            <MenuConteudo rotulo={t.apagar.menuRotulo}>
              <div className="rotulo">{t.apagar.pergunta}</div>
              <p className="texto-menu">{t.apagar.aviso}</p>
              <Menu.Item value="apagar" className="perigo-menu">{t.apagar.botao}</Menu.Item>
              <Menu.Item value="cancelar">{t.apagar.cancelar}</Menu.Item>
            </MenuConteudo>
          </Menu.Root>
        </Linha>
      </div>
    </>
  );
}
