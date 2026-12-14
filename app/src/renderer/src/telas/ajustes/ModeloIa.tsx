// Configurações > Conexões > Modelo de IA: o provedor e a chave de API que o Porteiro usa. O modelo vem do provedor.
// A chave vai do campo direto ao principal, que a guarda no cofre do Windows; a tela só sabe para quais provedores há uma.
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { custoPorAnotacao, PROVEDORES, Provedor, type EstadoIa } from '@contrato/ia';
import { api, avisar, falhou } from '@/loja';
import { f, localeAtual, useT } from '@/i18n';
import { rico } from '@/ui/rico';
import { Svg } from '@/ui/Svg';
import { LOSANGO } from '@/ui/icones-svg';
import { mensagemDe as mensagem } from '@/codigo/carga';
import { EstadoAj } from './pecas';
import '@/estilos/codigo.css';

const dinheiro = (v: number): string => v.toLocaleString(localeAtual(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ModeloIa(): ReactElement {
  const t = useT().ajustes.ia;
  const [estado, setEstado] = useState<EstadoIa | null>(null);
  const [aberto, setAberto] = useState(false);
  const [provedor, setProvedor] = useState<Provedor>('anthropic');
  const [chave, setChave] = useState('');
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    api().iaEstado().then(e => { if (vivo) { setEstado(e); setProvedor(e.provedor); } }, falhou);
    return () => { vivo = false; };
  }, []);

  if (!estado) return <></>;
  const atual = estado.provedor, info = PROVEDORES[provedor], m = info.modelo;
  const temChave = estado.chaves[atual], guardadaAqui = estado.chaves[provedor];
  // O inglês usa o nome do provedor; o português, as formas "da/à" dele.
  const nomes = (p: Provedor): Record<string, string> => ({ nome: PROVEDORES[p].nome, doNome: PROVEDORES[p].doNome, aoNome: PROVEDORES[p].aoNome });

  const escolherProvedor = (p: Provedor): void => {
    setProvedor(p); setChave(''); setResultado(null);
  };
  const fechar = (): void => { setAberto(false); setChave(''); setResultado(null); setProvedor(atual); };

  const testar = async (digitada: string | null, p: Provedor): Promise<boolean> => {
    setOcupado(true); setResultado(null);
    try {
      const r = await api().iaTestar({ provedor: p, chave: digitada });
      setResultado({ ok: r.ok, texto: r.mensagem });
      return r.ok;
    } catch (e) { setResultado({ ok: false, texto: mensagem(e) }); return false; } finally { setOcupado(false); }
  };

  // Uma chave nova só é guardada depois que o provedor a aceitou; sem chave nova, guarda só a troca de provedor.
  const salvar = async (ev: FormEvent): Promise<void> => {
    ev.preventDefault();
    const digitada = chave.trim() || null;
    if (digitada !== null && !info.chave.test(digitada)) { setResultado({ ok: false, texto: f(t.chaveInteira, nomes(provedor)) }); return; }
    if (digitada !== null && !(await testar(digitada, provedor))) return;
    setOcupado(true);
    try {
      setEstado(await api().iaSalvar({ provedor, chave: digitada }));
      setAberto(false); setChave(''); setResultado(null);
      avisar({ titulo: t.avisoTitulo, detalhe: f(t.avisoDetalhe, { modelo: m.nome }) });
    } catch (e) { setResultado({ ok: false, texto: mensagem(e) }); } finally { setOcupado(false); }
  };

  const remover = async (): Promise<void> => {
    try {
      setEstado(await api().iaRemover(atual)); setResultado(null);
      avisar({ titulo: t.removidaTitulo, detalhe: f(t.removidaDetalhe, nomes(atual)) });
    } catch (e) { falhou(e); }
  };

  return (
    <>
      <div className="aj-linha">
        <span className="aj-ic"><Svg de={LOSANGO} /></span>
        <div className="aj-txt">
          <b>{t.titulo}</b>
          <p>
            {rico(t.texto, { estado: !estado.disponivel
              ? <EstadoAj ok={false}>{t.soWindows}</EstadoAj>
              : <EstadoAj ok={temChave}>{temChave ? f(t.comChave, { modelo: PROVEDORES[atual].modelo.nome, ...nomes(atual) }) : t.semChave}</EstadoAj> })}
          </p>
        </div>
        {estado.disponivel && !aberto && (
          <div className="aj-ctl">
            {temChave && <button type="button" className="btn" disabled={ocupado} onClick={() => void testar(null, atual)}>{t.testar}</button>}
            <button type="button" className="btn" aria-expanded={false} aria-controls="ia-form" onClick={() => { setAberto(true); setResultado(null); }}>{temChave ? t.trocar : t.configurar}</button>
            {temChave && <button type="button" className="btn" onClick={() => void remover()}>{t.remover}</button>}
          </div>
        )}
      </div>
      {!aberto && resultado && <p className={'gh-msg' + (resultado.ok ? ' ok' : '')} role="status">{resultado.texto}</p>}
      {aberto && (
        <form className="gh-form" id="ia-form" onSubmit={e => void salvar(e)}>
          <span className="ia-rot" id="ia-prov">{t.provedor}</span>
          <div className="aj-seg" role="group" aria-labelledby="ia-prov">
            {Provedor.options.map(p => <button key={p} type="button" aria-pressed={p === provedor} onClick={() => escolherProvedor(p)}>{PROVEDORES[p].nome}</button>)}
          </div>
          <p className="ia-custo">
            {f(t.custo, { modelo: m.nome, valor: dinheiro(custoPorAnotacao(m) * 1000), ...nomes(provedor) })}
          </p>
          <label htmlFor="ia-chave">{f(t.chaveRotulo, nomes(provedor))}</label>
          <div className="gh-campo">
            <input id="ia-chave" type="password" value={chave} autoComplete="off" spellCheck={false}
              placeholder={guardadaAqui ? t.guardada : info.exemploChave}
              onChange={e => { setChave(e.target.value); setResultado(null); }} />
            <button type="button" className="btn" disabled={ocupado || (!chave && !guardadaAqui)} onClick={() => void testar(chave.trim() || null, provedor)}>{t.testar}</button>
            <button type="submit" className="btn primario" disabled={ocupado || (!chave && !guardadaAqui)}>{t.salvar}</button>
            <button type="button" className="btn" onClick={fechar}>{t.cancelar}</button>
          </div>
          {resultado && <p className={'gh-msg' + (resultado.ok ? ' ok' : '')} role="status">{resultado.texto}</p>}
          <details className="gh-tutorial">
            <summary>{f(t.tutorialTitulo, nomes(provedor))}</summary>
            <ol>
              <li>{rico(t.passoAbra, { link: <a href={info.painel} target="_blank" rel="noopener">{info.painel.replace('https://', '')}</a> })}</li>
              <li>{rico(t.passos[provedor])}</li>
              <li>{t.passoCredito}</li>
              <li>{rico(t.passoCole)}</li>
            </ol>
          </details>
          <div className="gh-seguro">
            <b>{t.seguroTitulo}</b>
            <ul>
              <li>{t.seguro.cofre}</li>
              <li>{t.seguro.uso}</li>
              <li>{f(t.seguro.envio, nomes(provedor))}</li>
              <li>{rico(t.seguro.remover)}</li>
            </ul>
          </div>
        </form>
      )}
    </>
  );
}
