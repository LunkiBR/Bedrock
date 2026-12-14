// Widget das tools de escrita (`anotar`, `escrever`, `editar`, `organizar`), ui://bedrock/memoria.html.
// O que foi gravado e onde; o diff, o que foi substituído e o caminho ficam atrás de "Ver".
import { el, iniciarWidget, nomeCurto, detalhe, diffEl, caminhoEl, acaoEl } from '../comum.mjs';
import { navegador, vistaPilha } from '../vistas.mjs';

const nav = navegador();

const ANOTADO = { decisao: 'Decisão salva', fato: 'Fato salvo', em_aberto: 'Pendência salva' };
const SUBSTITUI = { decisao: '1 decisão', fato: '1 fato', em_aberto: '1 pendência' };
const CRIADO = { frente: 'Frente criada', subfrente: 'Subfrente criada', projeto: 'Projeto criado', pessoa: 'Pessoa criada', nota: 'Nota criada' };
const FEITO = {
  mover: 'Movido', renomear: 'Renomeado', arquivar: 'Arquivado', lixeira: 'Foi para a lixeira',
  atalho: 'Atalho criado', atalho_removido: 'Atalho removido', atualizar_meta: 'Metadados atualizados',
};
const FAZENDO = {
  criar: 'Criando', mover: 'Movendo', renomear: 'Renomeando', arquivar: 'Arquivando', lixeira: 'Mandando para a lixeira',
  atalho: 'Criando atalho', atalho_removido: 'Tirando o atalho', atualizar_meta: 'Atualizando',
};

function formatarEntrada(a) {
  if (a.acao) return { titulo: FAZENDO[a.acao] || 'Organizando', ligacao: '', assunto: { nome: nomeCurto(a.alvo || a.novoTitulo || a.titulo) } };
  if (a.nota) return { titulo: 'Editando', ligacao: '', assunto: { nome: nomeCurto(a.nota) } };
  if (a.conteudo !== undefined) return { titulo: 'Escrevendo', ligacao: '', assunto: { nome: a.titulo } };
  return { titulo: 'Gravando', ligacao: 'em', assunto: { nome: nomeCurto(a.entidade) } };
}

function vistaAnotar(d) {
  // O motor devolve um título curto (o do agente, ou a primeira frase cortada em palavra inteira); o texto inteiro fica no detalhe.
  const titulo = d.titulo || d.texto;
  const longo = Boolean(d.texto && d.texto !== titulo);
  return {
    feito: true,
    titulo: ANOTADO[d.tipo] || 'Anotado',
    ligacao: 'em',
    assunto: { nome: nomeCurto(d.entidade), cor: d.cor },
    acoes: [acaoEl('Abrir', () => nav.escopo(d.entidade))],
    corpo: [
      el('p', { class: `resumo${d.titulo ? '' : ' curto'}`, text: titulo }),
      detalhe(d.diff ? `Ver o que mudou · substitui ${SUBSTITUI[d.tipo] || '1 item'}` : longo ? 'Ver o texto inteiro' : 'Ver onde foi salvo', [
        d.diff ? diffEl(d.diff.antes, d.diff.depois) : longo ? el('p', { class: 'apoio', text: d.texto }) : null,
        caminhoEl(d.arquivo, d.estadoArquivo),
      ]),
    ],
  };
}

function vistaEscrever(d) {
  return {
    feito: true,
    titulo: d.notaSubstituida ? 'Nota reescrita' : 'Nota salva',
    ligacao: 'em',
    assunto: { nome: nomeCurto(d.entidade), cor: d.cor },
    acoes: [acaoEl('Abrir', () => nav.nota(d.arquivo))],
    corpo: [
      el('p', { class: 'resumo', text: d.titulo }),
      d.resumo ? el('p', { class: 'apoio tres', text: d.resumo }) : null,
      detalhe(d.diff ? 'Ver o que mudou' : 'Ver onde foi salvo', [
        d.diff ? diffEl(d.diff.antes, d.diff.depois) : null,
        d.notaSubstituida ? el('p', { class: 'meta' }, ['Substituiu', el('span', { class: 'riscado', text: d.notaSubstituida })]) : null,
        caminhoEl(d.arquivo),
      ]),
    ],
  };
}

function vistaEditar(d) {
  return {
    feito: true,
    titulo: 'Nota editada',
    ligacao: '·',
    assunto: { nome: d.titulo, cor: d.cor },
    acoes: [acaoEl('Abrir', () => nav.nota(d.arquivo))],
    corpo: [
      el('p', { class: 'apoio', text: `${d.resumoAcao || 'Editada'}, em ${nomeCurto(d.entidade)}.` }),
      detalhe(d.diff ? 'Ver o que mudou' : 'Ver onde foi salvo', [d.diff ? diffEl(d.diff.antes, d.diff.depois) : null, caminhoEl(d.arquivo)]),
    ],
  };
}

function vistaOrganizar(d) {
  const lixeira = d.acao === 'lixeira';
  const nota = String(d.arquivo || '').endsWith('.md') && !lixeira;
  return {
    feito: true,
    titulo: d.acao === 'criar' ? (CRIADO[d.tipo] || 'Criado') : FEITO[d.acao] || 'Organizado',
    ligacao: '·',
    assunto: { nome: d.titulo, cor: d.cor },
    acoes: [nota ? acaoEl('Abrir', () => nav.nota(d.arquivo)) : null],
    corpo: [
      lixeira ? el('p', { class: 'apoio', text: 'Nada foi apagado: a nota fica guardada em .bedrock/lixeira.' })
        : d.acao === 'mover' ? el('p', { class: 'apoio' }, ['Agora em ', el('strong', { text: nomeCurto(d.entidade) }), '.'])
          : null,
      detalhe(d.diff ? 'Ver o que mudou' : 'Ver onde fica', [d.diff ? diffEl(d.diff.antes, d.diff.depois) : null, d.diff ? null : caminhoEl(d.arquivo)]),
    ],
  };
}

const VISTA = { anotar: vistaAnotar, escrever: vistaEscrever, editar: vistaEditar, organizar: vistaOrganizar };

await iniciarWidget('Memória', {
  formatarEntrada,
  tituloErro: 'Não gravou',
  renderizar: ctx => {
    const topo = nav.preparar(ctx);
    if (topo) return vistaPilha(topo, ctx, nav);
    return (VISTA[ctx.dados.operacao] || vistaAnotar)(ctx.dados);
  },
});
