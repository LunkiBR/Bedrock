// Configurações > Nuvem: liga e desliga a cópia no servidor da pessoa, diz como ela está e dá e corta acessos.
// A chave vai do campo direto ao principal, que a guarda no cofre; a de um acesso novo aparece aqui uma vez, até a pessoa fechar.
import { useEffect, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import type { Acesso, EstadoNuvem, PodeAcesso } from '@contrato/nuvem';
import { quandoMudou } from '@/dominio';
import { f, plural, useT } from '@/i18n';
import { api, avisar, falhou, fecharAjustes, irChegou, mensagemDe, useLoja } from '@/loja';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { rico } from '@/ui/rico';
import { Svg } from '@/ui/Svg';
import { BANDEJA, CHAVE, CONTA, COPIAR, NUVEM } from '@/ui/icones-svg';
import { EstadoAj, Linha } from './pecas';
import '@/estilos/nuvem.css';

const semEsquema = (e: string): string => e.replace(/^https?:\/\//, '');

function verChegou(): void { fecharAjustes(); irChegou(); }

// O endereço e a chave. Se a nuvem já tem outra base, pergunta antes de juntar.
function FormLigar({ endereco: inicial, trocando, aoFechar }: { endereco: string; trocando: boolean; aoFechar: () => void }): ReactElement {
  const t = useT().nuvem;
  const [endereco, setEndereco] = useState(inicial);
  const [chave, setChave] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [juntar, setJuntar] = useState<{ subiriam: number; desceriam: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const primeiro = useRef<HTMLInputElement>(null), segundo = useRef<HTMLInputElement>(null);
  useEffect(() => { (trocando ? segundo : primeiro).current?.focus(); }, [trocando]);
  const mudou = (): void => { setErro(null); setJuntar(null); };

  const ligar = async (ev: FormEvent): Promise<void> => {
    ev.preventDefault();
    if (ocupado) return;
    setOcupado(true); setErro(null);
    try {
      const r = await api().nuvemLigar({ endereco, chave, juntar: juntar !== null });
      if (!r.ligou) { setJuntar(r); return; }
      aoFechar();
      if (!r.estado.erro) avisar({ titulo: t.ligar.pronta, detalhe: t.ligar.prontaDetalhe });
    } catch (e) { setErro(mensagemDe(e)); } finally { setOcupado(false); }
  };
  return (
    <form className="nv-form" id="nv-ligar" onSubmit={e => void ligar(e)}>
      <label htmlFor="nv-end">{t.ligar.endereco}</label>
      <input ref={primeiro} id="nv-end" className="aj-campo" value={endereco} placeholder={t.ligar.exemplo} autoComplete="off" spellCheck={false} inputMode="url" onChange={e => { setEndereco(e.target.value); mudou(); }} />
      <label htmlFor="nv-chave">{t.ligar.chave}</label>
      <input ref={segundo} id="nv-chave" className="aj-campo" type="password" value={chave} placeholder="bdk_…" autoComplete="off" spellCheck={false} onChange={e => { setChave(e.target.value); mudou(); }} />
      <p>{t.ligar.explica}</p>
      {erro && <p className="nv-erro" role="alert">{erro}</p>}
      {juntar && <div className="nv-aviso" role="alert"><i className="ponto p-incerto" /><div><b>{t.ligar.juntarTitulo}</b>{f(t.ligar.juntarTexto, { sobe: juntar.subiriam, desce: juntar.desceriam })}</div></div>}
      <div className="nv-acoes">
        <button type="submit" className="btn primario" disabled={ocupado || !endereco.trim() || !chave.trim()}>{ocupado ? t.ligar.conferindo : juntar ? t.ligar.juntar : trocando ? t.erro.trocarChave : t.ligar.botao}</button>
        <button type="button" className="btn" disabled={ocupado} onClick={aoFechar}>{t.cancelar}</button>
      </div>
    </form>
  );
}

// Um menu que confirma: a pergunta, o que acontece e o botão que faz.
function Confirma({ rotulo, pergunta, textos, botao, fazer, children }: { rotulo: string; pergunta: string; textos: string[]; botao: string; fazer: () => void; children: ReactNode }): ReactElement {
  const t = useT().nuvem;
  return (
    <Menu.Root positioning={{ placement: 'bottom-end', gutter: 4 }} onSelect={d => { if (d.value === 'sim') fazer(); }}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <MenuConteudo rotulo={rotulo}>
        <div className="rotulo">{pergunta}</div>
        {textos.map(x => <p key={x} className="texto-menu">{x}</p>)}
        <Menu.Item value="sim" className="perigo-menu">{botao}</Menu.Item>
        <Menu.Item value="nao">{t.cancelar}</Menu.Item>
      </MenuConteudo>
    </Menu.Root>
  );
}

type Quem = 'claude' | 'agente' | 'computador';
interface Criado { quem: Quem; nome: string; segredo: string }

function DarAcesso({ aoCriar, aoFechar }: { aoCriar: (c: Criado) => void; aoFechar: () => void }): ReactElement {
  const t = useT().nuvem.acessos, cancelar = useT().nuvem.cancelar;
  const [quem, setQuem] = useState<Quem>('claude');
  const [soLe, setSoLe] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pode: PodeAcesso = quem === 'agente' ? 'site' : quem === 'computador' ? 'dono' : soLe ? 'leitura' : 'escrita';
  const criar = async (ev: FormEvent): Promise<void> => {
    ev.preventDefault();
    if (ocupado) return;
    setOcupado(true); setErro(null);
    try { aoCriar({ quem, nome: nome.trim(), segredo: await api().nuvemDarAcesso({ nome: nome.trim(), pode }) }); } catch (e) { setErro(mensagemDe(e)); setOcupado(false); }
  };
  return (
    <form className="nv-form" onSubmit={e => void criar(e)}>
      <div className="nv-par">
        <div>
          <span className="nv-rot" id="nv-quem">{t.quem}</span>
          <div className="aj-seg" role="group" aria-labelledby="nv-quem">
            {(['claude', 'agente', 'computador'] as const).map(q => <button key={q} type="button" aria-pressed={q === quem} onClick={() => { setQuem(q); setErro(null); }}>{t[q]}</button>)}
          </div>
        </div>
        {quem === 'claude' && (
          <div>
            <span className="nv-rot" id="nv-pode">{t.oQue}</span>
            <div className="aj-seg" role="group" aria-labelledby="nv-pode">
              <button type="button" aria-pressed={!soLe} onClick={() => setSoLe(false)}>{t.anota}</button>
              <button type="button" aria-pressed={soLe} onClick={() => setSoLe(true)}>{t.soLe}</button>
            </div>
          </div>
        )}
      </div>
      <label htmlFor="nv-nome">{t.nome}</label>
      <input id="nv-nome" className="aj-campo aj-texto" value={nome} maxLength={40} placeholder={t.nomeDica[quem]} autoComplete="off" spellCheck={false} onChange={e => { setNome(e.target.value); setErro(null); }} />
      <p>{quem === 'computador' ? t.nomeTextoPc : t.nomeTexto}</p>
      {erro && <p className="nv-erro" role="alert">{erro}</p>}
      <div className="nv-acoes">
        <button type="submit" className="btn primario" disabled={ocupado || nome.trim().length < 2}>{t.criar}</button>
        <button type="button" className="btn" disabled={ocupado} onClick={aoFechar}>{cancelar}</button>
      </div>
    </form>
  );
}

// O segredo, uma vez só, com o que fazer com ele.
function Segredo({ c, endereco, aoFechar }: { c: Criado; endereco: string; aoFechar: () => void }): ReactElement {
  const t = useT().nuvem.acessos;
  const [copiada, setCopiada] = useState(false);
  const passos = c.quem === 'agente' ? t.passosAgente : c.quem === 'computador' ? t.passosPc : t.passosClaude;
  const copiar = async (): Promise<void> => { try { await api().copiarTexto(c.segredo); setCopiada(true); } catch (e) { falhou(e); } };
  return (
    <div className="nv-form" role="status">
      <span className="nv-rot">{f(c.quem === 'agente' ? t.senhaDe : t.chaveDe, { nome: c.nome })}</span>
      <div className="nv-segredo"><code>{c.segredo}</code><button type="button" className="btn" onClick={() => void copiar()}><Svg de={COPIAR} />{copiada ? t.copiada : t.copiar}</button></div>
      <ol className="nv-passos">{passos.map(p => <li key={p}>{rico(f(p, { endereco, nome: c.nome }))}</li>)}</ol>
      <div className="nv-acoes"><button type="button" className="btn primario" onClick={aoFechar}>{t.pronto}</button></div>
    </div>
  );
}

function Acessos({ endereco }: { endereco: string }): ReactElement {
  const t = useT().nuvem.acessos;
  const [lista, setLista] = useState<Acesso[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [dando, setDando] = useState(false);
  const [criado, setCriado] = useState<Criado | null>(null);
  const ler = (): void => { setErro(null); api().nuvemPainel().then(p => setLista(p.acessos), e => setErro(mensagemDe(e))); };
  useEffect(() => {
    let vivo = true;
    api().nuvemPainel().then(p => { if (vivo) setLista(p.acessos); }, e => { if (vivo) setErro(mensagemDe(e)); });
    return () => { vivo = false; };
  }, [endereco]);
  const revogar = async (a: Acesso): Promise<void> => {
    try {
      await api().nuvemRevogar({ nome: a.nome, pode: a.pode });
      setLista(l => l?.filter(x => x !== a) ?? null);
      avisar({ titulo: f(t.revogado, { nome: a.nome }), detalhe: t.revogadoDetalhe });
    } catch (e) { falhou(e); ler(); }
  };
  return (
    <>
      <div className="nv-sub">
        <div><h4>{t.titulo}</h4><p>{t.texto}</p></div>
        {lista && !dando && !criado && <button type="button" className="btn" onClick={() => setDando(true)}>{t.dar}</button>}
      </div>
      {criado ? <Segredo c={criado} endereco={endereco} aoFechar={() => setCriado(null)} />
        : dando && <DarAcesso aoCriar={c => { setCriado(c); setDando(false); ler(); }} aoFechar={() => setDando(false)} />}
      {erro ? <p className="nv-vazio" role="status">{erro} <button type="button" className="btn" onClick={ler}>{t.denovo}</button></p>
        : !lista ? <p className="nv-vazio">{t.lendo}</p>
        : lista.length === 0 ? <p className="nv-vazio">{t.vazio}</p>
        : (
          <ul className="nv-lista">
            {lista.map(a => (
              <li key={a.pode + a.nome}>
                <Svg de={a.pode === 'site' ? CONTA : CHAVE} />
                <div className="aj-txt"><b>{a.nome}</b><p>{t.pode[a.pode]}{a.pode !== 'site' && ' · ' + (a.usado ? f(t.usou, { quando: quandoMudou(a.usado) }) : t.semUso)}</p></div>
                <Confirma rotulo={t.revogar} pergunta={f(t.revogarPergunta, { nome: a.nome })} textos={[t.revogarTexto, ...(a.pode === 'dono' ? [t.revogarPc] : [])]} botao={t.revogar} fazer={() => void revogar(a)}>
                  <button type="button" className="btn" aria-label={f(t.revogarPergunta, { nome: a.nome })}>{t.revogar}</button>
                </Confirma>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}

// O que pede uma decisão: a chave recusada, uma rodada que apagaria muito ou outra parada. Sem internet não é aviso, ela volta sozinha.
function Parada({ erro, trocarChave, apagar, ocupado }: { erro: NonNullable<EstadoNuvem['erro']>; trocarChave: () => void; apagar: () => void; ocupado: boolean }): ReactElement | null {
  const t = useT().nuvem.erro;
  if (erro.codigo === 'sem_rede') return null;
  const s = erro.somem;
  const [titulo, texto] = erro.codigo === 'token' ? [t.token, t.tokenTexto]
    : erro.codigo === 'apagar_muito' ? [s ? f(s.aqui ? t.apagarAqui : t.apagarLa, { n: s.n }) : t.apagarSem, t.apagarTexto] : [t.outro, erro.texto];
  return (
    <div className="nv-aviso erro" role="status">
      <i className="ponto p-conflito" />
      <div><b>{titulo}</b>{texto}</div>
      <div className="nv-acoes">
        {erro.codigo === 'token' && <button type="button" className="btn" onClick={trocarChave}>{t.trocarChave}</button>}
        {erro.codigo === 'apagar_muito' && <Confirma rotulo={t.apagarBotao} pergunta={t.apagarPergunta} textos={[t.apagarMenu]} botao={t.apagar} fazer={apagar}><button type="button" className="btn" disabled={ocupado}>{t.apagarBotao}</button></Confirma>}
      </div>
    </div>
  );
}

export function Nuvem(): ReactElement {
  const t = useT().nuvem;
  const n = useLoja(e => e.nuvem);
  const [form, setForm] = useState<'ligar' | 'trocar' | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!n) return <></>;

  const sincronizar = async (confirmar: boolean): Promise<void> => {
    setOcupado(true);
    try { if (!(await api().nuvemAgora(confirmar)).erro) avisar({ titulo: t.tudoEmDia }); } catch (e) { falhou(e); } finally { setOcupado(false); }
  };
  const desligar = async (): Promise<void> => {
    setOcupado(true); setForm(null);
    try { await api().nuvemDesligar(); avisar({ titulo: t.desligar.feito, detalhe: t.desligar.feitoDetalhe }); } catch (e) { falhou(e); } finally { setOcupado(false); }
  };
  const ok = !n.erro && n.emDia !== null;
  const como = n.erro ? (n.erro.codigo === 'sem_rede' ? t.semResposta : t.parada) : n.emDia ? f(t.emDia, { quando: quandoMudou(n.emDia) }) : t.primeira;
  return (
    <>
      <p className="aj-intro">{t.intro}</p>
      <Linha titulo={t.titulo} ic={<Svg de={NUVEM} />} texto={n.ligada ? <>{semEsquema(n.endereco ?? '')} <EstadoAj ok={ok}>{como}</EstadoAj></> : t.desligada}>
        {n.ligada && <button type="button" className="btn" disabled={ocupado} onClick={() => void sincronizar(false)}>{ocupado ? t.sincronizando : t.agora}</button>}
        {n.ligada
          ? (
            <Confirma rotulo={t.desligar.menu} pergunta={t.desligar.pergunta} textos={[t.desligar.texto]} botao={t.desligar.botao} fazer={() => void desligar()}>
              <button type="button" className="chave" role="switch" aria-checked aria-label={t.usar} disabled={ocupado} />
            </Confirma>
          )
          : <button type="button" className="chave" role="switch" aria-checked={false} aria-label={t.usar} aria-expanded={form !== null} aria-controls="nv-ligar" onClick={() => setForm(form ? null : 'ligar')} />}
      </Linha>
      {form && <FormLigar key={form} endereco={n.endereco ?? ''} trocando={form === 'trocar'} aoFechar={() => setForm(null)} />}
      {n.ligada && n.erro && !form && <Parada erro={n.erro} trocarChave={() => setForm('trocar')} apagar={() => void sincronizar(true)} ocupado={ocupado} />}
      {n.conflitos > 0 && (
        <div className="nv-aviso" role="status">
          <i className="ponto p-incerto" />
          <div><b>{plural(n.conflitos, t.conflitos.titulo)}</b>{t.conflitos.texto}</div>
          <div className="nv-acoes"><button type="button" className="btn" onClick={verChegou}>{t.conflitos.escolher}</button></div>
        </div>
      )}
      {n.ligada && (
        <>
          <Linha titulo={t.chegou.titulo} texto={t.chegouLinha} ic={<Svg de={BANDEJA} />}><button type="button" className="btn" onClick={verChegou}>{t.ver}</button></Linha>
          {n.fora.length > 0 && <details className="nv-fora"><summary>{plural(n.fora.length, t.fora)}</summary><p>{t.foraTexto}</p><ul>{n.fora.map(x => <li key={x}>{x}</li>)}</ul></details>}
          {n.endereco && n.erro?.codigo !== 'token' && <Acessos endereco={n.endereco} />}
        </>
      )}
    </>
  );
}
