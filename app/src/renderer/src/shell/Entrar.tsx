// A entrada do app: escolher um perfil (com a senha, se ele tiver) ou criar um. Os perfis ficam só neste computador.
import { useState, type CSSProperties, type FormEvent, type ReactElement } from 'react';
import type { PerfilPublico } from '@contrato/perfil';
import { criarPerfil, entrarPerfil, useLoja } from '@/loja';
import { Avatar } from '@/ui/Avatar';
import { useTema } from '@/telas/ajustes/leitura';
import { useT } from '@/i18n';
import '@/estilos/ajustes.css';
import '@/estilos/entrar.css';

function Criar({ primeiro, aoVoltar }: { primeiro: boolean; aoVoltar: () => void }): ReactElement {
  const t = useT().shell.entrar;
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const enviar = async (ev: FormEvent<HTMLFormElement>): Promise<void> => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const senha = String(f.get('senha') ?? ''), confirma = String(f.get('confirma') ?? '');
    if (senha !== confirma) { setErro(t.senhasDiferentes); return; }
    setIndo(true);
    const e = await criarPerfil({ nome: String(f.get('nome') ?? ''), email: String(f.get('email') ?? '').trim(), senha: senha || null });
    setIndo(false);
    setErro(e);
  };
  return (
    <form className="entrar-form" onSubmit={ev => void enviar(ev)} noValidate>
      <h1>{primeiro ? t.primeiroTitulo : t.novoTitulo}</h1>
      <p className="entrar-texto">{primeiro ? t.primeiroTexto : t.novoTexto}</p>
      <label>{t.nome}<input className="aj-campo" name="nome" autoComplete="name" required autoFocus maxLength={60} /></label>
      <label><span>{t.email} <span className="opcional">{t.opcional}</span></span><input className="aj-campo" name="email" type="email" autoComplete="email" maxLength={200} /></label>
      <label><span>{t.senha} <span className="opcional">{t.opcional}</span></span><input className="aj-campo" name="senha" type="password" autoComplete="new-password" maxLength={200} /></label>
      <label>{t.repitaSenha}<input className="aj-campo" name="confirma" type="password" autoComplete="new-password" maxLength={200} /></label>
      <p className="entrar-erro" role="alert">{erro}</p>
      <div className="entrar-acoes">
        <button type="submit" className="btn primario" disabled={indo}>{t.criarEntrar}</button>
        {!primeiro && <button type="button" className="btn" onClick={aoVoltar}>{t.voltar}</button>}
      </div>
    </form>
  );
}

function ComSenha({ p, aoVoltar }: { p: PerfilPublico; aoVoltar: () => void }): ReactElement {
  const t = useT().shell.entrar;
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const enviar = async (ev: FormEvent<HTMLFormElement>): Promise<void> => {
    ev.preventDefault();
    const campo = ev.currentTarget.elements.namedItem('senha') as HTMLInputElement;
    setIndo(true);
    const e = await entrarPerfil(p.id, campo.value);
    setIndo(false);
    setErro(e);
    if (e) { campo.select(); }
  };
  return (
    <form className="entrar-form" onSubmit={ev => void enviar(ev)}>
      <div className="entrar-quem"><Avatar foto={p.foto} tamanho={40} /><div><b>{p.nome}</b>{p.email && <span>{p.email}</span>}</div></div>
      <label>{t.senha}<input className="aj-campo" name="senha" type="password" autoComplete="current-password" autoFocus required aria-invalid={!!erro} /></label>
      <p className="entrar-erro" role="alert">{erro}</p>
      <div className="entrar-acoes">
        <button type="submit" className="btn primario" disabled={indo}>{t.entrar}</button>
        <button type="button" className="btn" onClick={aoVoltar}>{t.outroPerfil}</button>
      </div>
    </form>
  );
}

export function Entrar(): ReactElement {
  const t = useT().shell.entrar;
  const rasa = useTema() === 'rasa';
  const perfis = useLoja(e => e.sessao?.perfis ?? []);
  const [modo, setModo] = useState<'escolher' | 'criar' | PerfilPublico>('escolher');
  const [erro, setErro] = useState<string | null>(null);

  const escolher = async (p: PerfilPublico): Promise<void> => {
    if (p.temSenha) { setModo(p); return; }
    setErro(await entrarPerfil(p.id, null));
  };

  let corpo: ReactElement;
  if (perfis.length === 0 || modo === 'criar') corpo = <Criar primeiro={perfis.length === 0} aoVoltar={() => setModo('escolher')} />;
  else if (typeof modo === 'object') corpo = <ComSenha p={modo} aoVoltar={() => setModo('escolher')} />;
  else corpo = (
    <div className="entrar-form">
      <h1>{t.quemEntra}</h1>
      <ul className="entrar-perfis">
        {perfis.map(p => (
          <li key={p.id}>
            <button type="button" className="entrar-perfil" onClick={() => void escolher(p)}>
              <Avatar foto={p.foto} tamanho={36} />
              <span className="entrar-nome"><b>{p.nome}</b>{p.email && <span>{p.email}</span>}</span>
              {p.temSenha && <span className="mono">{t.comSenha}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="entrar-erro" role="alert">{erro}</p>
      <div className="entrar-acoes"><button type="button" className="btn" onClick={() => setModo('criar')}>{t.criarOutro}</button></div>
    </div>
  );

  return (
    <div className="app entrar-app">
      <div className="janela-barra" />
      <main className="entrar" style={{ '--arte': 'url("' + new URL('arte/orbita-marca' + (rasa ? '-clara' : '') + '.webp', document.baseURI).href + '")' } as CSSProperties}>
        <div className="entrar-caixa">
          <p className="logo" aria-hidden="true">bedrock</p>
          {corpo}
          <p className="entrar-nota">{t.nota}</p>
        </div>
      </main>
    </div>
  );
}
