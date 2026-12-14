// Modal de feedback explícito: tipo, mensagem, contato opcional, diagnóstico opt-in e o JSON exato à vista antes de enviar.
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import type { EstadoFeedback, PayloadFeedback, TipoFeedback } from '@contrato/feedback';
import { useT } from '@/i18n';
import { api, avisar, fecharFeedback, mensagemDe, useLoja } from '@/loja';
import { Svg } from '@/ui/Svg';
import { IC_FECHAR } from './icones-ajustes';
import '@/estilos/janela-ajustes.css';
import '@/estilos/feedback.css';

const TIPOS: TipoFeedback[] = ['bug', 'ideia', 'outro'];
const URL_DISCUSSIONS = 'https://github.com/LunkiBR/Bedrock/discussions';
const URL_ISSUES = 'https://github.com/LunkiBR/Bedrock/issues/new/choose';

function ConteudoFeedback(): ReactElement {
  const t = useT().shell.feedback;
  const [tipo, setTipo] = useState<TipoFeedback>('bug');
  const [mensagem, setMensagem] = useState('');
  const [contato, setContato] = useState('');
  const [incluirDiagnostico, setIncluirDiagnostico] = useState(false);
  const [estado, setEstado] = useState<EstadoFeedback | null>(null);
  const [previa, setPrevia] = useState<PayloadFeedback | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    void api().feedbackEstado().then(setEstado, () => setEstado({ disponivel: false, destino: null }));
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      const msg = mensagem.trim().length >= 5 ? mensagem.trim() : t.mensagemExemplo;
      void api().feedbackPrevia({
        tipo,
        mensagem: msg,
        ...(contato.trim() ? { contato: contato.trim() } : {}),
        incluirDiagnostico
      }).then(setPrevia, () => setPrevia(null));
    }, 150);
    return () => clearTimeout(id);
  }, [tipo, mensagem, contato, incluirDiagnostico, t.mensagemExemplo]);

  const jsonVisivel = previa ? JSON.stringify(previa, null, 2) : '';

  const copiarJson = async (): Promise<void> => {
    if (!jsonVisivel) return;
    try {
      await navigator.clipboard.writeText(jsonVisivel);
      avisar({ titulo: t.copiadoTitulo, detalhe: t.copiadoDetalhe });
    } catch (err) {
      setErro(mensagemDe(err));
    }
  };

  const enviar = async (ev: FormEvent<HTMLFormElement>): Promise<void> => {
    ev.preventDefault();
    const texto = mensagem.trim();
    if (texto.length < 5) { setErro(t.curta); return; }
    setErro(null);
    setEnviando(true);
    try {
      const res = await api().feedbackEnviar({
        tipo,
        mensagem: texto,
        ...(contato.trim() ? { contato: contato.trim() } : {}),
        incluirDiagnostico
      });
      if (!res.ok) {
        setErro(res.erro ?? t.erroPadrao);
        return;
      }
      fecharFeedback();
      avisar({ titulo: t.enviadoTitulo, detalhe: res.id ? t.enviadoDetalheId.replace('{id}', res.id) : t.enviadoDetalhe });
    } catch (err) {
      setErro(mensagemDe(err));
    } finally {
      setEnviando(false);
    }
  };

  const disponivel = estado?.disponivel ?? false;

  return (
    <form className="fb-form" onSubmit={ev => void enviar(ev)} noValidate>
      <div className="fb-corpo">
        <Dialog.Title className="fb-titulo">{t.titulo}</Dialog.Title>
        <p className="fb-sub">{t.subtitulo}</p>

      <div className="fb-campo">
        <span>{t.tipoRotulo}</span>
        <div className="aj-seg" role="group" aria-label={t.tipoRotulo}>
          {TIPOS.map(k => (
            <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)}>{t.tipos[k]}</button>
          ))}
        </div>
      </div>

      <label className="fb-campo">
        <span>{t.mensagemRotulo}</span>
        <textarea
          name="mensagem"
          value={mensagem}
          maxLength={4000}
          placeholder={t.mensagemPlaceholder}
          onChange={ev => { setMensagem(ev.target.value); if (erro) setErro(null); }}
          autoFocus
        />
        <span className="fb-rodape-campo">
          <span>{t.semSegredos}</span>
          <span className="mono">{mensagem.trim().length}/4000</span>
        </span>
      </label>

      <label className="fb-campo">
        <span>{t.contatoRotulo} <span className="opcional">{t.opcional}</span></span>
        <input
          type="text"
          name="contato"
          value={contato}
          maxLength={200}
          placeholder={t.contatoPlaceholder}
          onChange={ev => setContato(ev.target.value)}
        />
      </label>

      <label className="fb-check">
        <input
          type="checkbox"
          checked={incluirDiagnostico}
          onChange={ev => setIncluirDiagnostico(ev.target.checked)}
        />
        <span>{t.incluirDiagnostico}</span>
      </label>

      <details className="fb-previa">
        <summary>{t.verJson}</summary>
        <pre>{jsonVisivel || t.carregandoJson}</pre>
      </details>

      {estado && !disponivel && (
        <p className="fb-aviso">{t.semServidor}</p>
      )}
      {estado && disponivel && estado.destino && (
        <p className="fb-destino">{t.destino.replace('{url}', estado.destino)}</p>
      )}
      {erro && <p className="fb-erro" role="alert">{erro}</p>}
      </div>

      <div className="fb-acoes">
        <button type="button" className="btn" onClick={fecharFeedback}>{t.cancelar}</button>
        {jsonVisivel && <button type="button" className="btn" onClick={() => void copiarJson()}>{t.copiarJson}</button>}
        {disponivel ? (
          <button type="submit" className="btn primario" disabled={enviando}>
            {enviando ? t.enviando : t.enviar}
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => void api().abrirExterno(URL_DISCUSSIONS)}>{t.abrirDiscussions}</button>
            <button type="button" className="btn primario" onClick={() => void api().abrirExterno(URL_ISSUES)}>{t.abrirIssues}</button>
          </>
        )}
      </div>
    </form>
  );
}

export function Feedback(): ReactElement {
  const t = useT().shell.feedback;
  const aberto = useLoja(e => e.janelaFeedback);
  return (
    <Dialog.Root open={aberto} onOpenChange={d => { if (!d.open) fecharFeedback(); }} lazyMount unmountOnExit initialFocusEl={() => document.querySelector<HTMLElement>('.fb-janela')}>
      <Portal>
        <Dialog.Positioner className="aj-fundo">
          <Dialog.Content className="fb-janela" aria-label={t.titulo} tabIndex={-1}>
            <Dialog.CloseTrigger className="aj-fechar" aria-label={t.fechar}><Svg de={IC_FECHAR} /></Dialog.CloseTrigger>
            {aberto && <ConteudoFeedback />}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
