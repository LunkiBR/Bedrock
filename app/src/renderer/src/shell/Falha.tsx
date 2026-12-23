// O app não conseguiu abrir (a pasta sem permissão, um disco fora do lugar). Sem isto a janela ficava em branco, sem dizer o motivo.
import type { ReactElement } from 'react';
import { mensagemDe } from '@/loja';
import { estiloArte } from '@/ui/arte';
import { useT } from '@/i18n';
import '@/estilos/ajustes.css';
import '@/estilos/entrar.css';

export function Falha({ erro }: { erro: unknown }): ReactElement {
  const t = useT().shell.falha;
  return (
    <div className="app entrar-app">
      <div className="janela-barra" />
      <main className="entrar" style={estiloArte('morro')}>
        <div className="entrar-caixa" role="alert">
          <p className="logo" aria-hidden="true">bedrock</p>
          <div className="entrar-form">
            <h1>{t.titulo}</h1>
            <p className="entrar-texto">{t.texto}</p>
            <p className="entrar-motivo">{mensagemDe(erro)}</p>
            <div className="entrar-acoes"><button type="button" className="btn primario" autoFocus onClick={() => location.reload()}>{t.denovo}</button></div>
          </div>
        </div>
      </main>
    </div>
  );
}
