// Vistas de leitura dos widgets: busca, escopo, nota e mapa. Cada widget abre a sua e navega para as outras no mesmo cartão.
import {
  el, cuboSvg, nomeCurto, resumoLimpo, renderInline, detalhe, linhaEl, pilula, vazio, acaoEl,
  dataCurta, atividade, bandaEl, estadoEl, vistaLeitor, semCabeca,
} from './comum.mjs';

// Navegação no mesmo cartão: cada clique empilha uma vista e "←" volta. Um resultado novo do host zera a pilha.
export function navegador() {
  const pilha = [];
  let base = null;
  let ctx = null;
  const nav = {
    preparar(c) {
      ctx = c;
      if (c.dados !== base) { base = c.dados; pilha.length = 0; }
      return pilha.at(-1) || null;
    },
    async abrir(tipo, ferramenta, args) {
      const r = await ctx.chamar(ferramenta, args);
      if (r) { pilha.push({ tipo, dados: r }); ctx.desenhar(); }
    },
    voltar: () => { pilha.pop(); ctx.desenhar(); },
    nota: (nota, secao) => nav.abrir('ler', 'ler', { nota, secao: secao || undefined }),
    escopo: nome => nav.abrir('escopo', 'escopo', { nome }),
    busca: pergunta => nav.abrir('busca', 'buscar', { pergunta }),
    // Trocar de seção não empilha: a nota é a mesma.
    secao: async (nota, secao) => {
      const topo = pilha.at(-1);
      if (topo?.tipo !== 'ler') return nav.nota(nota, secao);
      const r = await ctx.chamar('ler', { nota, secao: secao || undefined });
      if (r) { topo.dados = r; ctx.desenhar(); }
    },
  };
  return nav;
}

export const opcoesLeitor = (ctx, nav, onVoltar) => ({
  ehPainel: ctx.ehPainel,
  onVoltar,
  onSecao: nav.secao,
  onWiki: alvo => nav.nota(alvo),
  onAnexar: ctx.podeAnexar ? ctx.anexar : null,
});

export function vistaPilha(item, ctx, nav) {
  if (item.tipo === 'escopo') return vistaEscopo(item.dados, ctx, nav, nav.voltar);
  if (item.tipo === 'busca') return vistaBusca(item.dados, ctx, nav, nav.voltar);
  return vistaLeitor(item.dados, opcoesLeitor(ctx, nav, nav.voltar));
}

const grupo = (rotulo, linhas) => linhas.length ? [el('p', { class: 'grupo-rot', text: rotulo }), el('div', { class: 'linhas' }, linhas)] : null;

// "a nota", "as 2 notas": nota, pessoa e decisão são todas femininas.
const conta = (n, um, varios) => (n === 1 ? `a ${um}` : `as ${n} ${varios}`);
const juntar = partes => (partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0] || '');

// ---------- Busca ----------

export function vistaBusca(d, ctx, nav, voltar = null) {
  // Dois trechos da mesma seção viram uma linha só.
  const vistos = new Set();
  const hits = (d.resultados || []).filter(r => { const k = `${r.caminho}#${r.secao}`; return !vistos.has(k) && vistos.add(k); });
  const decisoes = d.decisoesEstado || [];
  const dom = d.domProvavel;
  const cab = { titulo: 'Busca', ligacao: '·', assunto: { nome: `"${d.pergunta}"`, cor: dom?.cor ?? hits[0]?.cor }, voltar };
  if (!hits.length && !decisoes.length) {
    return { ...cab, corpo: [vazio('Nada no Bedrock fala disso. Tente outras palavras, ou diga o projeto.')] };
  }
  const abrir = r => () => nav.nota(r.caminho, r.secao);
  const linha = r => linhaEl({
    cor: r.cor,
    titulo: r.titulo,
    sec: r.secao || nomeCurto(r.escopo),
    etiqueta: r.vigencia === 'vigente' ? null : estadoEl(r.vigencia === 'substituida' ? 'substituída' : r.vigencia),
    riscado: r.vigencia === 'substituida',
    aoClicar: abrir(r),
  });
  // A decisão vigente que cobre a pergunta é a melhor resposta; sem ela, a nota que chegou mais perto.
  const [dec, ...outras] = decisoes[0]?.relevante ? decisoes : [null, ...decisoes];
  if (dec) {
    return {
      ...cab,
      acoes: [dom ? acaoEl('Abrir', () => nav.escopo(dom.key)) : null],
      corpo: [
        el('div', { class: 'melhor' }, [
          el('p', { class: 'rot', text: 'Melhor resposta · decisão vigente' }),
          el('p', { class: 'resp', text: dec.texto }),
          el('p', { class: 'meta' }, [cuboSvg(dom?.cor, 13), [dom?.titulo, dataCurta(dec.data), dec.substituiuEm && `substituiu a de ${dataCurta(dec.substituiuEm)}`].filter(Boolean).join(' · ')]),
        ]),
        grupo('Também fala disso', hits.slice(0, 3).map(linha)),
        grupo('Outras decisões em vigor', outras.map(x => linhaEl({ cor: dom?.cor, titulo: x.titulo || x.texto, dica: x.texto, sec: dataCurta(x.data) }))),
        hits.length > 3 ? detalhe(`Ver mais ${hits.length - 3}`, el('div', { class: 'linhas' }, hits.slice(3).map(linha))) : null,
      ],
    };
  }
  const [melhor, ...resto] = hits;
  return {
    ...cab,
    acoes: [melhor ? acaoEl('Abrir', abrir(melhor)) : null],
    corpo: [
      melhor ? el('div', { class: 'melhor' }, [
        el('p', { class: 'rot', text: d.confianca === 'alta' ? 'Melhor resposta' : 'O que chegou mais perto' }),
        el('p', { class: 'resp' }, [melhor.titulo, melhor.secao ? el('span', { class: 'sec', text: ` · ${melhor.secao}` }) : null]),
        melhor.avisoPreambulo ? el('p', { class: 'avisa', text: resumoLimpo(melhor.avisoPreambulo) }) : null,
        el('p', { class: 'trecho-busca', text: resumoLimpo(melhor.trecho) }),
        el('p', { class: 'meta' }, [cuboSvg(melhor.cor, 13), [nomeCurto(melhor.escopo), dataCurta(melhor.data)].filter(Boolean).join(' · ')]),
      ]) : null,
      grupo('Também fala disso', resto.slice(0, 3).map(linha)),
      grupo(dom ? `Decisões em vigor em ${dom.titulo}` : 'Decisões em vigor', outras.map(x => linhaEl({ cor: dom?.cor, titulo: x.titulo || x.texto, dica: x.texto, sec: dataCurta(x.data) }))),
      resto.length > 3 ? detalhe(`Ver mais ${resto.length - 3}`, el('div', { class: 'linhas' }, resto.slice(3).map(linha))) : null,
    ],
  };
}

// ---------- Escopo ----------

export function vistaEscopo(d, ctx, nav, voltar = null) {
  if (!d.encontrado) {
    return {
      titulo: 'Escopo', ligacao: '·', assunto: { nome: `"${d.consulta}"` }, voltar,
      corpo: [
        vazio('Nenhuma frente ou projeto com esse nome.'),
        d.disponiveis?.length ? [
          el('p', { class: 'grupo-rot', text: 'Os que existem' }),
          el('div', { class: 'pilulas' }, d.disponiveis.filter(k => k !== 'Entrada').slice(0, 12).map(k => pilula({ nome: nomeCurto(k), aoClicar: () => nav.escopo(k) }))),
        ] : null,
      ],
    };
  }
  const esc = d.escopo;
  const est = d.estado;
  const pai = String(esc.key || '').split('/').slice(0, -1).pop();
  const decisoes = [...(est?.decisoes || [])].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  // Em aberto é o que falta resolver: as pendências e as afirmações ainda incertas, não as firmes.
  // A afirmação que repete o começo de uma pendência (o item guarda o texto cortado) aparece uma vez só.
  const pendencias = est?.emAberto || [];
  const repete = texto => { const ini = String(texto).replace(/(\.{3}|…)$/, '').trim(); return pendencias.some(p => String(p.texto).startsWith(ini)); };
  const abertos = [
    ...(esc.itens || []).filter(([cat, texto]) => cat !== 'firme' && cat !== 'entregue' && !repete(texto)).map(([cat, texto]) => ({ titulo: texto, cat })),
    ...pendencias.map(x => ({ titulo: x.titulo || x.texto, texto: x.texto, data: x.data })),
  ];
  const notas = d.notas || [];
  const pessoas = d.pessoas || [];
  const subs = d.subEscopos || [];
  const { ativ, quando } = atividade([...decisoes.map(x => x.data), ...(est?.emAberto || []).map(x => x.data), ...notas.map(n => n.data)]);
  const antigas = decisoes.slice(3);
  const partes = [
    notas.length ? conta(notas.length, 'nota', 'notas') : null,
    antigas.length ? conta(antigas.length, 'decisão antiga', 'decisões antigas') : null,
    pessoas.length ? conta(pessoas.length, 'pessoa', 'pessoas') : null,
  ].filter(Boolean);
  const resumo = est?.resumo || esc.frase || esc.resumo;
  return {
    titulo: 'Escopo',
    ligacao: '·',
    assunto: { nome: pai || 'Frente', cor: esc.cor },
    voltar,
    corpo: [
      bandaEl(esc.cor, ativ),
      el('p', { class: 'nome-proj', text: esc.titulo }),
      quando ? el('p', { class: 'quando', text: quando }) : null,
      resumo ? el('p', { class: 'apoio' }, renderInline(resumo)) : null,
      grupo(esc.tipo === 'frente' ? 'Dentro dela' : 'Dentro dele', subs.map(s => linhaEl({ frente: bandaEl(s.cor, 0.6, true), titulo: s.titulo, qtd: s.total, aoClicar: () => nav.escopo(s.key) }))),
      grupo('Agora', decisoes.slice(0, 3).map(x => linhaEl({ cor: esc.cor, titulo: x.titulo || x.texto, dica: x.texto, sec: dataCurta(x.data) }))),
      grupo('Em aberto', abertos.slice(0, 4).map(x => linhaEl({ cor: esc.cor, titulo: x.titulo, dica: x.texto, sec: x.data ? dataCurta(x.data) : null, etiqueta: x.cat ? estadoEl(x.cat) : null }))),
      !subs.length && !decisoes.length && !abertos.length && !notas.length ? vazio('Nada anotado aqui ainda.') : null,
      partes.length ? detalhe(`Ver ${juntar(partes)}`, [
        notas.length ? el('div', { class: 'linhas' }, notas.map(n => linhaEl({
          titulo: n.titulo, sec: n.resumo, riscado: n.vigencia === 'substituida', aoClicar: () => nav.nota(n.caminho),
        }))) : null,
        antigas.length ? el('div', { class: 'linhas' }, antigas.map(x => linhaEl({ cor: esc.cor, titulo: x.titulo || x.texto, dica: x.texto, sec: dataCurta(x.data) }))) : null,
        pessoas.length ? el('div', { class: 'pilulas' }, pessoas.map(p => pilula({ nome: p.titulo, avatar: true, aoClicar: () => nav.nota(p.caminho) }))) : null,
      ]) : null,
    ],
  };
}

// ---------- Nota (resumo; "Ler" abre o leitor inteiro) ----------

export function vistaNota(d, ctx, nav, ler) {
  const n = d?.nota;
  if (!n) return vistaLeitor(d, {});
  const secoes = (n.secoes || []).filter(s => s !== n.titulo);
  return {
    titulo: 'Nota',
    ligacao: '·',
    assunto: { nome: nomeCurto(n.escopo), cor: n.cor },
    acoes: [acaoEl('Ler', ler)],
    corpo: [
      el('p', { class: 'nome-nota' }, [el('span', { class: n.vigencia === 'substituida' ? 'riscado' : null, text: n.titulo }), n.secaoAtiva ? el('span', { class: 'sec', text: ` · ${n.secaoAtiva}` }) : null]),
      n.avisoPreambulo ? el('p', { class: 'avisa' }, renderInline(n.avisoPreambulo, alvo => nav.nota(alvo)))
        : n.vigencia === 'vigente' && atividade([n.data]).parado ? el('p', { class: 'avisa', text: `Parada desde ${dataCurta(n.data)}.` }) : null,
      el('p', { class: 'apoio dois', text: resumoLimpo(semCabeca(n)) }),
      secoes.length > 1 ? detalhe(`Ver as ${secoes.length} seções`, el('div', { class: 'pilulas' }, secoes.map(sec => pilula({ nome: sec, aoClicar: () => nav.nota(n.caminho, sec) })))) : null,
    ],
  };
}

// ---------- Mapa ----------

export function vistaMapa(d, ctx, nav, estado) {
  const frentes = d.frentes || [];
  const cab = { titulo: 'Mapa', ligacao: '·', assunto: { nome: `${d.stats?.notas ?? 0} notas` } };
  if (!frentes.length) return { ...cab, corpo: [vazio('A base está vazia. Anote algo pelo chat, ou importe um vault do Obsidian pelo app.')] };
  const painel = ctx.ehPainel;
  // A arte de cada band tem a força da atividade; sem data, fica em "semana", como o app faz.
  const linhaFrente = (f, sub = false) => {
    const { ativ, curto } = atividade([f.ultima]);
    const l = linhaEl({ frente: bandaEl(f.cor, ativ, true), titulo: f.titulo, sec: curto, qtd: f.total, aoClicar: () => nav.escopo(f.key || f.titulo) });
    if (sub) l.classList.add('sub');
    return l;
  };
  const linhas = fs => fs.flatMap(f => [linhaFrente(f), ...(painel ? (f.subs || []).map(s => linhaFrente(s, true)) : [])]);
  const campo = el('input', { type: 'search', name: 'q', placeholder: 'Buscar no Bedrock', 'aria-label': 'Buscar no Bedrock', value: estado.consulta || '' });
  const form = el('form', {
    class: 'busca',
    onsubmit: e => {
      e.preventDefault();
      const q = campo.value.trim();
      if (!q) return;
      estado.consulta = q;
      nav.busca(q);
    },
  }, [campo, el('button', { type: 'submit', class: 'btn-texto', text: 'Buscar' })]);
  if (estado.buscando && !painel) queueMicrotask(() => campo.focus());
  const visiveis = painel ? frentes : frentes.slice(0, 6);
  return {
    ...cab,
    acoes: [painel ? null : acaoEl(estado.buscando ? 'Fechar a busca' : 'Buscar', () => { estado.buscando = !estado.buscando; ctx.desenhar(); })],
    corpo: [
      painel || estado.buscando ? form : null,
      el('div', { class: 'linhas' }, linhas(visiveis)),
      frentes.length > visiveis.length ? detalhe(`Ver mais ${frentes.length - visiveis.length} frentes`, el('div', { class: 'linhas' }, linhas(frentes.slice(visiveis.length)))) : null,
    ],
  };
}
