// A linha do GitHub em Configurações > Conexões: conectar com um token (opcional, para repositórios privados), testar e desconectar.
// O token vai direto ao principal, que o guarda cifrado; a interface só sabe se existe um.
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { TokenGithub } from '@contrato/github';
import { todas } from '@/dominio';
import { api, avisar, falhou, useLoja } from '@/loja';
import { f, plural, useT } from '@/i18n';
import { rico } from '@/ui/rico';
import { Svg } from '@/ui/Svg';
import { IC_REPO } from '@/ui/icones-svg';
import { mensagemDe } from './carga';
import '@/estilos/codigo.css';

export function AjustesGithub(): ReactElement {
  const t = useT().codigo.ajustes;
  const base = useLoja(e => e.base);
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [login, setLogin] = useState<string | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [token, setToken] = useState('');
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ligados = base ? todas(base).filter(e => e.tipo === 'projeto' && e.repo).length : 0;

  useEffect(() => {
    let vivo = true;
    api().githubEstado().then(async e => {
      if (!vivo) return;
      setConectado(e.conectado);
      if (e.conectado) { const r = await api().githubTestar(null); if (vivo && r.ok) setLogin(r.login); }
    }, falhou);
    return () => { vivo = false; };
  }, []);

  const testar = async (digitado: string | null): Promise<void> => {
    if (digitado !== null && !TokenGithub.safeParse(digitado).success) { setResultado({ ok: false, texto: t.tokenInteiro }); return; }
    setOcupado(true); setResultado(null);
    try {
      const r = await api().githubTestar(digitado);
      setResultado({ ok: r.ok, texto: r.mensagem });
      if (r.ok && digitado === null) setLogin(r.login);
    } catch (e) { setResultado({ ok: false, texto: mensagemDe(e) }); }
    setOcupado(false);
  };

  // Só guarda um token que o GitHub aceitou.
  const conectar = async (ev: FormEvent): Promise<void> => {
    ev.preventDefault();
    const tk = TokenGithub.safeParse(token);
    if (!tk.success) { setResultado({ ok: false, texto: t.tokenInteiro }); return; }
    setOcupado(true); setResultado(null);
    try {
      const r = await api().githubTestar(tk.data);
      if (!r.ok) { setResultado({ ok: false, texto: r.mensagem }); setOcupado(false); return; }
      await api().githubSalvarToken(tk.data);
      setConectado(true); setLogin(r.login); setFormAberto(false); setToken('');
      avisar({ titulo: t.avisoTitulo, detalhe: f(t.avisoDetalhe, { login: r.login ?? '' }) });
    } catch (e) { setResultado({ ok: false, texto: mensagemDe(e) }); }
    setOcupado(false);
  };

  const desconectar = async (): Promise<void> => {
    try {
      await api().githubSalvarToken(null);
      setConectado(false); setLogin(null); setResultado(null);
      avisar({ titulo: t.desconectadoTitulo, detalhe: t.desconectadoDetalhe });
    } catch (e) { falhou(e); }
  };

  const projetos = plural(ligados, t.ligados);
  return (
    <>
      <div className="aj-linha">
        <span className="aj-ic"><Svg de={IC_REPO} /></span>
        <div className="aj-txt">
          <b>{t.titulo}</b>
          <p>
            {rico(t.texto, { estado: conectado
              ? <span className="aj-estado ok"><i className="ponto p-firme" />{login ? f(t.conectadoComo, { login }) : t.tokenGuardado}{ligados > 0 && ', ' + projetos}</span>
              : <span className="aj-estado"><i className="ponto p-incerto" />{t.semToken}{ligados > 0 && ', ' + projetos}</span> })}
          </p>
        </div>
        <div className="aj-ctl">
          {conectado
            ? <>
                <button type="button" className="btn" disabled={ocupado} onClick={() => void testar(null)}>{t.testar}</button>
                <button type="button" className="btn" onClick={() => void desconectar()}>{t.desconectar}</button>
              </>
            : <button type="button" className="btn" aria-expanded={formAberto} aria-controls="gh-form" onClick={() => setFormAberto(!formAberto)}>{t.conectar}</button>}
        </div>
      </div>
      {conectado && resultado && <p className={'gh-msg' + (resultado.ok ? ' ok' : '')} role="status">{resultado.texto}</p>}
      {!conectado && formAberto && (
        <form className="gh-form" id="gh-form" onSubmit={e => void conectar(e)}>
          <label htmlFor="gh-token">{t.tokenRotulo}</label>
          <div className="gh-campo">
            {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
            <input id="gh-token" type="password" value={token} onChange={e => { setToken(e.target.value); setResultado(null); }} autoComplete="off" spellCheck={false} placeholder="github_pat_…" autoFocus />
            <button type="button" className="btn" disabled={ocupado || !token} onClick={() => void testar(token.trim())}>{t.testar}</button>
            <button type="submit" className="btn primario" disabled={ocupado || !token}>{t.conectar}</button>
            <button type="button" className="btn" onClick={() => { setFormAberto(false); setToken(''); setResultado(null); }}>{t.cancelar}</button>
          </div>
          {resultado && <p className={'gh-msg' + (resultado.ok ? ' ok' : '')} role="status">{resultado.texto}</p>}
          <details className="gh-tutorial" open>
            <summary>{t.tutorialTitulo}</summary>
            <ol>
              <li>{rico(t.passo1, { link: <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a> })}</li>
              <li>{rico(t.passo2)}</li>
              <li>{rico(t.passo3)}</li>
              <li>{rico(t.passo4)}</li>
              <li>{rico(t.passo5)}</li>
              <li>{rico(t.passo6)}</li>
              <li>{rico(t.passo7)}</li>
            </ol>
          </details>
          <div className="gh-seguro">
            <b>{t.seguroTitulo}</b>
            <ul>
              <li>{t.seguro.cofre}</li>
              <li>{t.seguro.uso}</li>
              <li>{t.seguro.envio}</li>
              <li>{rico(t.seguro.remover)}</li>
            </ul>
          </div>
        </form>
      )}
    </>
  );
}
