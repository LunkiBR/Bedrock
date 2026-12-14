// Configurações > Sobre: a versão instalada e a atualização. O app procura sozinho ao abrir e a cada hora, baixa em segundo plano
// e instala ao fechar; aqui dá para procurar agora, instalar na hora, com reinício, e escolher receber as versões beta.
import { useEffect, useState, type ReactElement } from 'react';
import type { EstadoAtualizacao } from '@contrato/atualizacao';
import { quandoMudou } from '@/dominio';
import { abrirFeedback, api, copiarDiagnostico, falhou, salvarAjustes, useLoja } from '@/loja';
import { f, useT } from '@/i18n';
import { rico } from '@/ui/rico';
import { Chave, EstadoAj, Linha } from './pecas';

export function Sobre({ abrirConexoes }: { abrirConexoes: () => void }): ReactElement {
  const t = useT().ajustes.sobre;
  const [e, setE] = useState<EstadoAtualizacao | null>(null);
  const beta = useLoja(a => a.ajustes?.receberBeta ?? false);
  useEffect(() => {
    void api().atualizacaoEstado().then(setE, falhou);
    return api().aoAtualizar(setE);
  }, []);
  if (!e) return <Linha titulo="Bedrock" />;

  const procurar = (): void => { void api().atualizacaoProcurar().then(setE, falhou); };
  const [ok, texto, botao] = (() => {
    switch (e.fase) {
      case 'indisponivel': return [false, e.mensagem, null];
      case 'sem-github': return [false, t.semGithub, <button key="c" type="button" className="btn" onClick={abrirConexoes}>{t.abrirConexoes}</button>];
      case 'procurando': return [false, t.procurando, <button key="p" type="button" className="btn" disabled>{t.procurandoBotao}</button>];
      case 'baixando': return [false, f(t.baixando, { nova: e.nova ?? '', pct: e.pct }), <button key="b" type="button" className="btn" disabled>{t.baixandoBotao}</button>];
      case 'pronta': return [true, f(t.pronta, { nova: e.nova ?? '' }), <button key="r" type="button" className="btn primario" onClick={() => void api().atualizacaoReiniciar().catch(falhou)}>{t.reiniciar}</button>];
      case 'erro': return [false, e.mensagem, <button key="t" type="button" className="btn" onClick={procurar}>{t.tentar}</button>];
      default: return [true, e.procurouEm ? f(t.emDiaQuando, { quando: quandoMudou(e.procurouEm) }) : t.emDia, <button key="e" type="button" className="btn" onClick={procurar}>{t.procurar}</button>];
    }
  })();
  return (
    <>
      <Linha titulo={f(t.versao, { versao: e.versao })} texto={rico(t.texto, { estado: <span role="status"><EstadoAj ok={ok}>{texto}</EstadoAj></span> })}>
        {botao}
      </Linha>
      <Linha titulo={t.diagnostico.titulo} texto={t.diagnostico.texto}>
        <button type="button" className="btn" onClick={() => void copiarDiagnostico()}>{t.diagnostico.botao}</button>
      </Linha>
      <Linha titulo={t.feedback.titulo} texto={t.feedback.texto}>
        <button type="button" className="btn" onClick={abrirFeedback}>{t.feedback.botao}</button>
      </Linha>
      <Linha titulo={t.beta.titulo} texto={t.beta.texto}>
        <Chave ligada={beta} rotulo={t.beta.rotulo} onMudar={() => void salvarAjustes({ receberBeta: !beta })} />
      </Linha>
    </>
  );
}
