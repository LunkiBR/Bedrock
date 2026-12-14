// Fontes de uma entidade: PDFs, imagens e textos que viram contexto dela.
// O arquivo bruto fica guardado com hash; o texto (camada de texto do PDF ou o leitor Granite-Docling) aparece aqui.
import { useState, type ReactElement } from 'react';
import type { Base, Fonte } from '@contrato/base';
import { abrirAjustes, api, avisar, falhou, useLoja } from '@/loja';
import { f, localeAtual, plural, tt, useT } from '@/i18n';

export const fontesDe = (b: Base, id: string): Fonte[] =>
  Object.values(b.fontes).filter(f => f.entidade === id).sort((a, z) => z.criadaEm.localeCompare(a.criadaEm));

const tamanho = (n: number): string => {
  const t = tt().fontes;
  return n < 1024 * 1024
    ? f(t.kb, { n: Math.max(1, Math.round(n / 1024)) })
    : f(t.mb, { n: (n / 1024 / 1024).toLocaleString(localeAtual(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
};
const ehImagem = (f: Fonte): boolean => f.mime.startsWith('image/');

export async function adicionarFontes(entidade: string, caminhos: string[] | null): Promise<void> {
  const t = tt().fontes;
  try {
    const ids = await api().ingerir(caminhos, entidade);
    if (ids.length) avisar({ titulo: ids.length === 1 ? t.lendoArquivo : f(t.lendoArquivos, { n: ids.length }), detalhe: t.lendoDetalhe });
  } catch (e) { falhou(e); }
}

function Estado({ fonte }: { fonte: Fonte }): ReactElement {
  const t = useT().fontes;
  if (fonte.estado === 'lendo') {
    const a = fonte.andamento;
    return <span className="fonte-estado lendo"><i className="ponto p-incerto" />{a ? f(t.lendoPagina, { feita: Math.min(a.feitas + 1, a.total), total: a.total }) : t.lendo}</span>;
  }
  if (fonte.estado === 'falhou') return <span className="fonte-estado"><i className="ponto p-conflito" />{t.naoLeu}</span>;
  return <span className="fonte-estado"><i className="ponto p-firme" />{fonte.paginas > 1 ? f(t.paginas, { n: fonte.paginas }) : t.lido}{fonte.metodo.length ? ' · ' + fonte.metodo.map(m => t.metodo[m]).join(t.e) : ''}</span>;
}

function Linha({ fonte }: { fonte: Fonte }): ReactElement {
  const t = useT().fontes;
  const [aberto, setAberto] = useState(false);
  // A mensagem de erro vem do principal, no idioma do app.
  const leitorFalta = !!fonte.erro && /leitor|reader/i.test(fonte.erro);
  const tirar = async (): Promise<void> => {
    try { await api().tirarFonte(fonte.id); avisar({ titulo: f(t.saiu, { nome: fonte.nome }), detalhe: t.saiuDetalhe }); } catch (e) { falhou(e); }
  };
  return (
    <li className="fonte-linha">
      <div className="fonte-cabeca">
        <span className="fonte-ic" aria-hidden="true">{ehImagem(fonte) ? 'IMG' : fonte.mime === 'application/pdf' ? 'PDF' : 'TXT'}</span>
        <div className="fonte-txt">
          <b title={fonte.nome}>{fonte.nome}</b>
          <p><Estado fonte={fonte} /><span>{tamanho(fonte.bytes)}</span>{fonte.segredosRemovidos > 0 && <span>{plural(fonte.segredosRemovidos, t.segredos)}</span>}</p>
          {fonte.erro && <p className="fonte-erro">{fonte.erro}{leitorFalta && <> <button type="button" className="link-pu" onClick={() => abrirAjustes('conexoes')}>{t.configurarLeitor}</button></>}</p>}
        </div>
        <div className="fonte-acoes">
          {fonte.texto && <button type="button" className="btn btn-p" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? t.esconder : t.ver}</button>}
          {fonte.estado !== 'lendo' && <button type="button" className="btn btn-p" onClick={() => void tirar()}>{t.tirar}</button>}
        </div>
      </div>
      {aberto && <pre className="fonte-texto" tabIndex={0} aria-label={f(t.textoDe, { nome: fonte.nome })}>{fonte.texto}</pre>}
    </li>
  );
}

export function Fontes({ entidade }: { entidade: string }): ReactElement {
  const t = useT().fontes;
  const base = useLoja(e => e.base) as Base;
  const lista = fontesDe(base, entidade);
  return (
    <section className="fontes" aria-labelledby={'t-fontes-' + entidade}>
      <div className="cabeca-secao">
        <h3 id={'t-fontes-' + entidade}>{t.titulo}</h3>
        <span className="mono">{lista.length ? plural(lista.length, t.arquivos) : t.pdfsEImagens}</span>
        <button type="button" className="icone-btn" onClick={() => void adicionarFontes(entidade, null)}>{t.adicionar}</button>
      </div>
      {lista.length
        ? <ul className="fontes-lista">{lista.map(x => <Linha key={x.id} fonte={x} />)}</ul>
        : <p className="fontes-vazio">{t.vazio}</p>}
    </section>
  );
}
