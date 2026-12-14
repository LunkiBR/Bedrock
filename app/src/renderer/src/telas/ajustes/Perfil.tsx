// Configurações > Conta: o perfil aberto (nome, e-mail, senha) e Sair.
import { useState, type ReactElement } from 'react';
import { editarPerfil, escolherFoto, sairPerfil, tirarFoto, trocarSenha, useLoja } from '@/loja';
import { useT } from '@/i18n';
import { Avatar } from '@/ui/Avatar';
import { Linha } from './pecas';

function Campo({ nome, valor, tipo, rotulo }: { nome: 'nome' | 'email'; valor: string; tipo: string; rotulo: string }): ReactElement {
  const [erro, setErro] = useState<string | null>(null);
  const salvar = async (v: string): Promise<void> => {
    if (v.trim() === valor) { setErro(null); return; }
    setErro(await editarPerfil({ [nome]: v.trim() }));
  };
  return (
    <>
      <input className="aj-campo aj-texto" type={tipo} defaultValue={valor} key={valor} aria-label={rotulo} aria-invalid={!!erro} maxLength={nome === 'nome' ? 60 : 200}
        onBlur={ev => void salvar(ev.currentTarget.value)} onKeyDown={ev => { if (ev.key === 'Enter') ev.currentTarget.blur(); }} />
      {erro && <span className="aj-erro" role="alert">{erro}</span>}
    </>
  );
}

function SenhaForm({ temSenha, aoFechar }: { temSenha: boolean; aoFechar: () => void }): ReactElement {
  const t = useT().ajustes.conta.senha;
  const [erro, setErro] = useState<string | null>(null);
  const enviar = async (form: HTMLFormElement, tirar: boolean): Promise<void> => {
    const f = new FormData(form);
    const nova = String(f.get('nova') ?? ''), confirma = String(f.get('confirma') ?? '');
    if (!tirar && nova !== confirma) { setErro(t.naoIguais); return; }
    const e = await trocarSenha(temSenha ? String(f.get('atual') ?? '') : null, tirar ? null : nova);
    setErro(e);
    if (!e) aoFechar();
  };
  return (
    <form className="aj-senha" onSubmit={ev => { ev.preventDefault(); void enviar(ev.currentTarget, false); }}>
      {temSenha && <input className="aj-campo aj-texto" name="atual" type="password" autoComplete="current-password" placeholder={t.atual} aria-label={t.atual} autoFocus />}
      <input className="aj-campo aj-texto" name="nova" type="password" autoComplete="new-password" placeholder={t.nova} aria-label={t.nova} autoFocus={!temSenha} />
      <input className="aj-campo aj-texto" name="confirma" type="password" autoComplete="new-password" placeholder={t.repita} aria-label={t.repita} />
      {erro && <span className="aj-erro" role="alert">{erro}</span>}
      <div className="aj-senha-acoes">
        <button type="submit" className="btn primario">{temSenha ? t.trocar : t.por}</button>
        {temSenha && <button type="button" className="btn" onClick={ev => { const form = ev.currentTarget.form; if (form) void enviar(form, true); }}>{t.tirar}</button>}
        <button type="button" className="btn" onClick={aoFechar}>{t.cancelar}</button>
      </div>
    </form>
  );
}

export function Perfil(): ReactElement | null {
  const t = useT().ajustes.conta;
  const p = useLoja(e => e.sessao?.atual ?? null);
  const [senha, setSenha] = useState(false);
  const [erroFoto, setErroFoto] = useState<string | null>(null);
  if (!p) return null;
  return (
    <>
      <div className="aj-quem">
        <Avatar foto={p.foto} tamanho={52} />
        <div><b>{p.nome}</b>{p.email && <p>{p.email}</p>}</div>
        <button type="button" className="btn" onClick={() => void sairPerfil()}>{t.sair}</button>
      </div>
      <Linha titulo={t.foto.titulo} texto={t.foto.texto}>
        <button type="button" className="btn" onClick={() => void escolherFoto().then(e => setErroFoto(e))}>{p.foto ? t.foto.trocar : t.foto.escolher}</button>
        {p.foto && <button type="button" className="btn" onClick={() => void tirarFoto().then(e => setErroFoto(e))}>{t.foto.tirar}</button>}
        {erroFoto && <span className="aj-erro" role="alert">{erroFoto}</span>}
      </Linha>
      <Linha titulo={t.nome.titulo}><Campo nome="nome" valor={p.nome} tipo="text" rotulo={t.nome.rotulo} /></Linha>
      <Linha titulo={t.email.titulo} texto={t.email.texto}><Campo nome="email" valor={p.email} tipo="email" rotulo={t.email.rotulo} /></Linha>
      <Linha titulo={t.senha.titulo} texto={p.temSenha ? t.senha.com : t.senha.sem}>
        {!senha && <button type="button" className="btn" onClick={() => setSenha(true)}>{p.temSenha ? t.senha.trocarOuTirar : t.senha.por}</button>}
      </Linha>
      {senha && <SenhaForm temSenha={p.temSenha} aoFechar={() => setSenha(false)} />}
    </>
  );
}
