// Configurações > Conexões: o vault, o leitor de documentos, o GitHub, as sessões do Claude Code e os cartões no chat.
import { useState, type ReactElement } from 'react';
import { api, falhou, salvarAjustes, useLoja } from '@/loja';
import { useT } from '@/i18n';
import { rico } from '@/ui/rico';
import { AjustesGithub } from '@/codigo/AjustesGithub';
import { ModeloIa } from './ModeloIa';
import { Svg } from '@/ui/Svg';
import { BRILHO, ICONES, NOTA, QUADRADO } from '@/ui/icones-svg';
import { Chave, EstadoAj, Linha } from './pecas';
import { conectarVault } from './vault';

function Vault(): ReactElement {
  const t = useT().ajustes.conexoes.vault;
  const [lendo, setLendo] = useState(false);
  const conectar = async (): Promise<void> => {
    setLendo(true);
    try { await conectarVault(); } finally { setLendo(false); }
  };
  return (
    <Linha titulo={t.titulo} ic={<Svg de={NOTA} />}
      texto={t.texto}>
      <button type="button" className="btn" disabled={lendo} onClick={() => void conectar()}>{lendo ? t.lendo : t.conectar}</button>
    </Linha>
  );
}

// Só http ou https, como o principal exige; vazio desliga o leitor.
function enderecoValido(v: string): boolean {
  if (!v) return true;
  try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; }
}

function Leitor(): ReactElement {
  const t = useT().ajustes.conexoes.leitor;
  const guardado = useLoja(e => e.ajustes?.leitorUrl ?? '');
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [teste, setTeste] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [testando, setTestando] = useState(false);
  const url = (rascunho ?? guardado).trim();
  const invalido = !enderecoValido(url);

  // Grava o endereço quando sai do campo ou dá Enter; um endereço inválido fica no campo, marcado.
  const gravar = async (): Promise<void> => {
    if (rascunho === null || invalido) return;
    if (url !== guardado) { setTeste(null); await salvarAjustes({ leitorUrl: url }); }
    setRascunho(null);
  };
  const testar = async (): Promise<void> => {
    if (!url || invalido) return;
    setTestando(true);
    try { await gravar(); setTeste(await api().testarLeitor(url)); } catch (e) { falhou(e); } finally { setTestando(false); }
  };

  const estado = invalido
    ? <EstadoAj ok={false}>{t.invalido}</EstadoAj>
    : testando ? <EstadoAj ok={false}>{t.testando}</EstadoAj>
    : teste ? <EstadoAj ok={teste.ok}>{teste.mensagem}</EstadoAj>
    : url ? <EstadoAj ok={false}>{t.naoTestado}</EstadoAj>
    : <EstadoAj ok={false}>{t.desligado}</EstadoAj>;
  return (
    <Linha titulo={t.titulo} ic={<Svg de={ICONES.fontes} />}
      texto={rico(t.texto, { estado: <span role="status">{estado}</span> })}>
      <input className="aj-campo" type="url" inputMode="url" placeholder="http://localhost:8765" autoComplete="off" spellCheck={false}
        aria-label={t.rotulo} aria-invalid={invalido} value={rascunho ?? guardado}
        onChange={ev => setRascunho(ev.target.value)} onBlur={() => void gravar()}
        onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); void gravar(); } }} />
      <button type="button" className="btn" disabled={!url || invalido || testando} onClick={() => void testar()}>{t.testar}</button>
    </Linha>
  );
}

function Sessoes(): ReactElement {
  const t = useT().ajustes.conexoes.sessoes;
  const lendo = useLoja(e => e.ajustes?.sessoesLendo ?? true);
  return (
    <Linha titulo={t.titulo} ic={<Svg de={BRILHO} />}
      texto={rico(t.texto, { estado: <EstadoAj ok={lendo}>{lendo ? t.lendo : t.pausado}</EstadoAj> })}>
      <Chave ligada={lendo} rotulo={t.rotulo} onMudar={() => void salvarAjustes({ sessoesLendo: !lendo })} />
    </Linha>
  );
}

// O MCP lê a escolha ao ligar; o deck de revisão e o mapa têm cartão sempre.
function Cartoes(): ReactElement {
  const t = useT().ajustes.conexoes.cartoes;
  const ligados = useLoja(e => e.ajustes?.cartoesEscrita ?? false);
  return (
    <Linha titulo={t.titulo} ic={<Svg de={QUADRADO} />}
      texto={t.texto}>
      <Chave ligada={ligados} rotulo={t.rotulo} onMudar={() => void salvarAjustes({ cartoesEscrita: !ligados })} />
    </Linha>
  );
}

export function Conexoes(): ReactElement {
  const t = useT().ajustes.conexoes;
  return (
    <>
      <p className="aj-intro">{t.intro}</p>
      <Vault />
      <Leitor />
      <AjustesGithub />
      <ModeloIa />
      <Sessoes />
      <Cartoes />
    </>
  );
}
