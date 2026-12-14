// Widget do deck de revisão (`revisar`) e do Porteiro (`aplicar_revisao`), ui://bedrock/revisar.html.
// Uma carta por vez: vale, não vale ou pula; a observação vai junto com qualquer resposta. "Aplicar" chama o Porteiro.
import { el, cuboSvg, resumoLimpo, detalhe, diffEl, caminhoEl, linhaEl, vazio, acaoEl, estadoEl, dataCurta, nomeCurto, iniciarWidget } from '../comum.mjs';
import { navegador, vistaPilha } from '../vistas.mjs';

const nav = navegador();
const rev = { cards: [], idx: 0, escopoFiltro: null, nomeEscopo: '', totalDisponiveis: 0, decisoes: [], obs: '', aplicando: false };
let porteiro = null;
let visto = null;
let ctxRef = null;

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const juntar = partes => (partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0] || '');
const idadeTxt = dias => (dias == null ? '' : dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : dias < 60 ? `há ${dias} dias` : `há ${Math.round(dias / 30)} meses`);
const ehId = c => c?.origemTipo === 'vinculo_identidade' && c.candidatos?.length > 0;

function textoComTermo(texto, termo) {
  if (!termo) return el('p', { class: 'carta-txt', text: texto });
  const esc = termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return el('p', { class: 'carta-txt' }, String(texto || '').split(new RegExp(`(${esc})`, 'gi')).filter(Boolean)
    .map(p => (p.toLowerCase() === termo.toLowerCase() ? el('mark', { text: p }) : p)));
}

function carregarLote(d) {
  rev.cards = Array.isArray(d.cards) ? d.cards : [];
  rev.idx = 0;
  rev.escopoFiltro = d.escopoFiltro || null;
  rev.nomeEscopo = nomeCurto(d.escopoFiltro);
  rev.totalDisponiveis = d.totalDisponiveis ?? rev.cards.length;
  rev.decisoes = [];
  rev.obs = '';
  rev.aplicando = false;
  porteiro = null;
}

function decidir(acao, extra = {}) {
  const c = rev.cards[rev.idx];
  if (!c) return;
  const contexto = rev.obs.trim();
  if (acao === 'atualizar' && !contexto) {
    ctxRef.toast('Escreva na observação o texto novo.');
    document.querySelector('.obs')?.focus();
    return;
  }
  rev.decisoes.push({ card: c, acao, contexto, ...extra });
  rev.idx++;
  rev.obs = '';
  ctxRef.desenhar();
}
const vale = () => {
  const c = rev.cards[rev.idx];
  if (ehId(c)) decidir('vincular', { alvoEntidadeId: c.candidatos[0].id, alvoTitulo: c.candidatos[0].titulo });
  else decidir('confirmar');
};
function desfazer() {
  const u = rev.decisoes.pop();
  if (!u) return;
  rev.idx = Math.max(0, rev.idx - 1);
  rev.obs = u.contexto || '';
  ctxRef.desenhar();
}

async function aplicar() {
  const efetivas = rev.decisoes.filter(x => x.acao !== 'pular').map(x => ({
    uid: x.card.uid,
    origemTipo: x.card.origemTipo,
    entidadeId: x.card.entidadeId,
    entidadeTitulo: x.card.entidadeTitulo,
    campoEstado: x.card.campoEstado,
    itemId: x.card.itemId,
    textoOriginal: x.card.texto,
    fonteCaminho: x.card.fonteCaminho || null,
    acao: x.acao,
    contexto: x.contexto || undefined,
    alvoEntidadeId: x.alvoEntidadeId || undefined,
    termoAmbiguo: x.card.termoAmbiguo || undefined,
  }));
  if (!efetivas.length) { ctxRef.toast('Nenhuma resposta para aplicar.'); return; }
  rev.aplicando = true;
  ctxRef.desenhar();
  const r = await ctxRef.chamar('aplicar_revisao', { decisoes: efetivas });
  rev.aplicando = false;
  if (r) porteiro = r;
  ctxRef.desenhar();
}

async function novoLote() {
  const r = await ctxRef.chamar('revisar', { escopo: rev.escopoFiltro || undefined, limite: 8 });
  if (r) { carregarLote(r); ctxRef.desenhar(); }
}

async function levarAsNotas(d) {
  const linhas = d.comContexto.map(c => `- [${c.entidade}] Antes: "${c.antes}" -> Agora: "${c.depois}"${c.fonte ? ` (nota: ${c.fonte})` : ''}`).join('\n');
  const texto = `Porteiro: atualize as notas do Bedrock que ainda citam o texto antigo destes itens revisados:\n${linhas}`;
  try {
    if (ctxRef.podeEnviarMsg) await ctxRef.app.sendMessage({ role: 'user', content: [{ type: 'text', text: texto }] });
    else await ctxRef.app.updateModelContext({ content: [{ type: 'text', text: texto }] });
    ctxRef.toast('Pedido enviado ao agente.');
  } catch { ctxRef.toast('Não deu para enviar ao chat.'); }
}

function vistaPorteiro(d, ctx) {
  const restantes = Math.max(0, (rev.totalDisponiveis || 0) - (d.totalAplicadas || 0));
  const partes = [
    d.confirmadas ? plural(d.confirmadas, 'confirmada', 'confirmadas') : null,
    d.descartadas ? plural(d.descartadas, 'encerrada', 'encerradas') : null,
    d.atualizadas ? plural(d.atualizadas, 'reescrita', 'reescritas') : null,
  ].filter(Boolean);
  const mudou = d.comContexto || [];
  return {
    feito: true,
    titulo: 'Revisão aplicada',
    ligacao: '·',
    assunto: { nome: rev.nomeEscopo || plural(d.totalAplicadas || 0, 'resposta', 'respostas') },
    acoes: [restantes > 0 ? acaoEl('Próximo lote', novoLote) : null],
    corpo: [
      el('p', { class: 'resumo', text: partes.length ? `${juntar(partes)}.` : 'Nada mudou.' }),
      el('p', { class: 'apoio', text: restantes > 0 ? `Ainda há ${restantes} na fila.` : 'A fila de revisão está vazia.' }),
      mudou.length && (ctx.podeEnviarMsg || ctx.podeAnexar)
        ? el('div', { class: 'pe' }, [
            el('span', { class: 'meta', text: `${plural(mudou.length, 'item mudou', 'itens mudaram')} de texto; as notas ainda citam o antigo.` }),
            el('button', { type: 'button', class: 'btn', text: 'Atualizar as notas', onclick: () => levarAsNotas(d) }),
          ])
        : null,
      detalhe(mudou.length ? 'Ver o que mudou' : 'Ver os arquivos', [
        mudou.flatMap(c => [el('p', { class: 'grupo-rot', text: c.entidade }), diffEl(c.antes, c.depois)]),
        d.arquivosTocados?.length ? caminhoEl(...d.arquivosTocados) : null,
      ]),
    ],
  };
}

function carta(c) {
  const id = ehId(c);
  const cn = c.contextoNota;
  const obs = el('input', {
    type: 'text',
    class: 'obs',
    placeholder: 'Observação, se quiser: o que mudou, desde quando',
    'aria-label': 'Observação',
    value: rev.obs,
    oninput: e => { rev.obs = e.target.value; },
    onkeydown: e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); } },
  });
  const cartaEl = el('div', { class: 'carta' }, [
    el('span', { class: 'selo sim', 'aria-hidden': 'true', text: id ? c.candidatos[0].titulo : 'Vale' }),
    el('span', { class: 'selo nao', 'aria-hidden': 'true', text: id ? 'Ninguém' : 'Não vale' }),
    el('div', { class: 'carta-topo' }, [
      cuboSvg(c.cor, 14),
      el('span', { class: 'ent', text: c.entidadeTitulo }),
      estadoEl(c.categoria),
      el('span', { class: 'idade', text: idadeTxt(c.idadeDias) }),
    ]),
    // A proposta do Porteiro que fecha um item mostra o que deixa de valer e o que entra no lugar.
    c.diff ? diffEl(c.diff.antes, c.diff.depois) : textoComTermo(c.texto, c.termoAmbiguo),
    c.motivo ? el('p', { class: 'meta', text: c.motivo }) : null,
    id ? el('div', { class: 'candidatos' }, c.candidatos.slice(0, 4).map((k, i) => el('button', {
      type: 'button',
      class: 'candidato',
      onclick: () => decidir('vincular', { alvoEntidadeId: k.id, alvoTitulo: k.titulo }),
    }, [el('kbd', { text: String(i + 1) }), el('span', { text: k.titulo }), k.papel ? el('span', { class: 'papel', text: k.papel }) : null]))) : null,
    cn || c.quemDisse ? el('p', { class: 'meta', text: cn ? [cn.titulo, cn.secao, dataCurta(cn.data)].filter(Boolean).join(' · ') : c.fonteRotulo ? `Do vault: ${c.fonteRotulo}` : `Dito por ${c.quemDisse}` }) : null,
    cn?.trecho || c.entidadeResumo ? detalhe('Ver o contexto', [
      el('p', { class: 'trecho', text: resumoLimpo(cn?.trecho || c.entidadeResumo).slice(0, 420) }),
      cn?.caminho ? el('div', { class: 'pe' }, el('button', { type: 'button', class: 'btn-texto', text: 'Abrir a nota', onclick: () => nav.nota(cn.caminho, cn.secao) })) : null,
    ]) : null,
    obs,
  ]);

  // Arrastar a carta: direita vale, esquerda não vale.
  let x0 = 0;
  let dx = 0;
  let arrastando = false;
  cartaEl.addEventListener('pointerdown', e => {
    if (e.target.closest('button, input, summary, a, .mais-corpo')) return;
    x0 = e.clientX; dx = 0; arrastando = true;
    cartaEl.setPointerCapture?.(e.pointerId);
    cartaEl.classList.add('arrastando');
  });
  cartaEl.addEventListener('pointermove', e => {
    if (!arrastando) return;
    dx = e.clientX - x0;
    cartaEl.style.transform = `translateX(${dx}px) rotate(${(dx * 0.025).toFixed(2)}deg)`;
    cartaEl.classList.toggle('puxa-sim', dx > 42);
    cartaEl.classList.toggle('puxa-nao', dx < -42);
  });
  const soltar = () => {
    if (!arrastando) return;
    arrastando = false;
    cartaEl.classList.remove('arrastando', 'puxa-sim', 'puxa-nao');
    cartaEl.style.transform = '';
    if (dx > 84) vale();
    else if (dx < -84) decidir('descartar');
  };
  cartaEl.addEventListener('pointerup', soltar);
  cartaEl.addEventListener('pointercancel', soltar);
  return cartaEl;
}

function vistaDeck(ctx) {
  const total = rev.cards.length;
  const efetivas = rev.decisoes.filter(x => x.acao !== 'pular');
  const atual = rev.cards[rev.idx] || null;
  const pos = `${Math.min(rev.idx + 1, total)} de ${total}`;
  const cab = {
    titulo: 'Revisão',
    ligacao: '·',
    assunto: { nome: rev.nomeEscopo || pos, cor: atual?.cor },
    extra: rev.escopoFiltro && total ? `· ${pos}` : null,
    acoes: [efetivas.length && atual ? acaoEl(`Aplicar ${efetivas.length}`, aplicar) : null],
  };
  if (!total) return { ...cab, assunto: rev.nomeEscopo ? { nome: rev.nomeEscopo } : null, extra: null, corpo: [vazio('Nada incerto nem em aberto para revisar.')] };
  const trilha = el('div', { class: 'trilha', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.round((Math.min(rev.idx, total) / total) * 100)}%` }));

  if (!atual) {
    const conta = acoes => rev.decisoes.filter(x => acoes.includes(x.acao)).length;
    const partes = [
      conta(['confirmar', 'vincular']) ? plural(conta(['confirmar', 'vincular']), 'vale', 'valem') : null,
      conta(['descartar']) ? `${conta(['descartar'])} não ${conta(['descartar']) === 1 ? 'vale' : 'valem'}` : null,
      conta(['atualizar']) ? plural(conta(['atualizar']), 'reescrita', 'reescritas') : null,
      conta(['pular']) ? plural(conta(['pular']), 'pulada', 'puladas') : null,
    ].filter(Boolean);
    const ROT = { confirmar: 'vale', vincular: 'vale', descartar: 'não vale', atualizar: 'reescrita' };
    return {
      ...cab,
      corpo: [
        trilha,
        el('p', { class: 'resumo', text: `Lote revisado: ${juntar(partes)}.` }),
        efetivas.length ? detalhe('Ver as respostas', el('div', { class: 'linhas' }, efetivas.map(x => linhaEl({
          cor: x.card.cor,
          titulo: x.acao === 'vincular' ? `"${x.card.termoAmbiguo}" é ${x.alvoTitulo}` : x.acao === 'atualizar' ? x.contexto : x.card.texto,
          sec: x.contexto && x.acao !== 'atualizar' ? `obs: ${x.contexto}` : null,
          etiqueta: el('span', { class: 'estado', text: ROT[x.acao] }),
        })))) : null,
        el('div', { class: 'pe' }, [
          el('button', { type: 'button', class: 'btn-texto', text: 'Desfazer a última', onclick: desfazer }),
          efetivas.length
            ? el('button', { type: 'button', class: 'principal', disabled: rev.aplicando, text: rev.aplicando ? 'Aplicando...' : `Aplicar ${efetivas.length}`, onclick: aplicar })
            : el('button', { type: 'button', class: 'principal', text: 'Novo lote', onclick: novoLote }),
        ]),
      ],
    };
  }

  const id = ehId(atual);
  return {
    ...cab,
    corpo: [
      trilha,
      el('div', { class: 'deck' }, [rev.idx + 1 < total ? el('div', { class: 'por-baixo' }) : null, carta(atual)]),
      el('div', { class: 'acoes-deck' }, [
        el('button', { type: 'button', class: 'btn', onclick: () => decidir('descartar') }, [id ? '✕ Ninguém' : '✕ Não vale', el('kbd', { text: '←' })]),
        el('button', { type: 'button', class: 'btn', onclick: () => decidir('pular') }, ['Pular', el('kbd', { text: '↓' })]),
        id ? null : el('button', { type: 'button', class: 'btn-texto', title: 'Troca o texto pela observação', onclick: () => decidir('atualizar') }, ['Reescrever', el('kbd', { text: '↑' })]),
        el('button', { type: 'button', class: 'btn forte', onclick: vale }, [id ? `✓ ${atual.candidatos[0].titulo}` : '✓ Vale', el('kbd', { text: '→' })]),
      ]),
      el('p', { class: 'dica', text: `A observação vai junto com a resposta que você der, qualquer uma.${rev.decisoes.length ? ' Z desfaz a última.' : ''}` }),
    ],
  };
}

await iniciarWidget('Revisão', {
  formatarEntrada: a => (a.decisoes ? { titulo: 'Aplicando a revisão' } : { titulo: 'Montando a revisão', ligacao: '·', assunto: a.escopo ? { nome: a.escopo } : null }),
  tituloErro: 'A revisão falhou',
  renderizar: ctx => {
    ctxRef = ctx;
    if (ctx.dados !== visto) {
      visto = ctx.dados;
      if (ctx.dados?.vista === 'porteiro') porteiro = ctx.dados;
      else carregarLote(ctx.dados);
    }
    const topo = nav.preparar(ctx);
    if (topo) return vistaPilha(topo, ctx, nav);
    return porteiro ? vistaPorteiro(porteiro, ctx) : vistaDeck(ctx);
  },
});

window.addEventListener('keydown', e => {
  if (!ctxRef || porteiro || nav.preparar(ctxRef)) return;
  if (e.target?.closest?.('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') { e.preventDefault(); desfazer(); return; }
  const c = rev.cards[rev.idx];
  if (!c) return;
  if (ehId(c) && /^[1-4]$/.test(e.key)) {
    const k = c.candidatos[Number(e.key) - 1];
    if (k) { e.preventDefault(); decidir('vincular', { alvoEntidadeId: k.id, alvoTitulo: k.titulo }); }
    return;
  }
  const tecla = { ArrowRight: vale, ArrowLeft: () => decidir('descartar'), ArrowDown: () => decidir('pular'), ArrowUp: () => decidir('atualizar') }[e.key];
  if (tecla) { e.preventDefault(); tecla(); }
});
