// "Ligar ao GitHub": escolher um dos seus repositórios ou escrever dono/nome. Salva em Entidade.repo (com Desfazer).
// O Bedrock só lê: ligar não muda nada no repositório.
import { useState, type FormEvent, type ReactElement } from 'react';
import type { Entidade } from '@contrato/base';
import { NomeRepo } from '@contrato/github';
import { agoraIso, todas } from '@/dominio';
import { api, mudar, useLoja } from '@/loja';
import { f, tt, useT } from '@/i18n';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { Svg } from '@/ui/Svg';
import { IC_REPO } from '@/ui/icones-svg';
import { mensagemDe } from './carga';

export async function ligarRepo(projeto: Entidade, nome: string): Promise<boolean> {
  const t = tt().codigo.ligar, v = { projeto: projeto.titulo, repo: nome };
  return mudar(
    { entidades: { [projeto.id]: { ...projeto, repo: nome, mudouEm: agoraIso() } }, rotulo: f(t.rotuloLigou, v) },
    { titulo: f(t.avisoLigou, v), detalhe: t.detalheLigou }
  );
}

export async function desligarRepo(projeto: Entidade): Promise<boolean> {
  const novo = { ...projeto, mudouEm: agoraIso() };
  delete novo.repo;
  const t = tt().codigo.ligar, v = { projeto: projeto.titulo };
  return mudar(
    { entidades: { [projeto.id]: novo }, rotulo: f(t.rotuloDesligou, v) },
    { titulo: f(t.avisoDesligou, v), detalhe: t.detalheDesligou }
  );
}

export function LigarRepo({ projeto }: { projeto: Entidade }): ReactElement {
  const t = useT().codigo.ligar;
  const base = useLoja(e => e.base);
  // null: ainda não pedido; string[]: os repositórios da conta (vazio sem token).
  const [seus, setSeus] = useState<string[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erroLista, setErroLista] = useState('');
  const [digitando, setDigitando] = useState(false);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const ligados = new Set(base ? todas(base).map(e => e.repo?.toLowerCase()) : []);
  const livres = (seus ?? []).filter(r => !ligados.has(r.toLowerCase()));

  const aoAbrir = (aberto: boolean): void => {
    if (!aberto) return;
    setCarregando(true);
    setErroLista('');
    api().githubRepos().then(
      lista => { setSeus(lista); setCarregando(false); },
      e => { setSeus([]); setErroLista(mensagemDe(e)); setCarregando(false); }
    );
  };

  const enviar = async (ev: FormEvent): Promise<void> => {
    ev.preventDefault();
    const nome = NomeRepo.safeParse(texto.trim());
    if (!nome.success) { setErro(t.formato); return; }
    setOcupado(true); setErro('');
    try {
      // Confere no GitHub e usa o nome como ele escreve (maiúsculas e minúsculas).
      const info = await api().githubRepo(nome.data);
      await ligarRepo(projeto, info.nome);
    } catch (e) { setErro(mensagemDe(e)); }
    setOcupado(false);
  };

  return (
    <>
      <Menu.Root onOpenChange={d => aoAbrir(d.open)} onSelect={d => { if (d.value === '__digitar') setDigitando(true); else void ligarRepo(projeto, d.value); }}>
        <Menu.Trigger asChild><button type="button" className="btn">{t.botao}</button></Menu.Trigger>
        <MenuConteudo rotulo={t.menuRotulo} className={livres.length > 6 ? 'lista' : ''}>
          {carregando && seus === null && <p className="texto-menu">{t.lendo}</p>}
          {erroLista && <p className="texto-menu">{erroLista}</p>}
          {livres.length > 0 && <div className="rotulo">{t.seus}</div>}
          {livres.map(r => <Menu.Item key={r} value={r}><Svg de={IC_REPO} /><span className="nome-ent">{r}</span></Menu.Item>)}
          {livres.length > 0 && <Menu.Separator className="sep" />}
          <Menu.Item value="__digitar"><span className="nome-ent">{t.digitar}</span></Menu.Item>
          <p className="texto-menu">{!carregando && !erroLista && seus !== null && seus.length === 0 ? t.semToken : ''}{t.soLe}</p>
        </MenuConteudo>
      </Menu.Root>
      {digitando && (
        <form className="ligar-form" onSubmit={e => void enviar(e)}>
          <label className="so-leitor" htmlFor={'ligar-' + projeto.id}>{t.campoRotulo}</label>
          {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
          <input id={'ligar-' + projeto.id} type="text" value={texto} onChange={e => { setTexto(e.target.value); setErro(''); }} placeholder={t.placeholder} autoComplete="off" spellCheck={false} autoFocus aria-invalid={erro ? true : undefined} aria-describedby={erro ? 'ligar-erro-' + projeto.id : undefined} />
          <button type="submit" className="btn primario" disabled={ocupado || !texto.trim()}>{ocupado ? t.conferindo : t.ligar}</button>
          <button type="button" className="btn" onClick={() => { setDigitando(false); setTexto(''); setErro(''); }}>{t.cancelar}</button>
          {erro && <p className="ligar-erro" id={'ligar-erro-' + projeto.id} role="alert">{erro}</p>}
        </form>
      )}
    </>
  );
}
