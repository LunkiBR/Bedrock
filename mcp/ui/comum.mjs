// Núcleo dos 6 widgets MCP App do Bedrock: um cartão só, do carregando ao concluído (zero innerHTML).
// O cartão fica montado a vida toda; a cabeça e o corpo trocam, e o fio violeta corre enquanto algo roda e assenta quando chega.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';

export const HUE = {
  azul: 245, anil: 270, roxo: 300, ameixa: 330, vinho: 355,
  ferrugem: 30, ocre: 70, musgo: 135, pinho: 165, agua: 200,
};
const SVG_NS = 'http://www.w3.org/2000/svg';
const CURVA = 'cubic-bezier(.2,.7,.2,1)';

export function el(tag, attrs = {}, filhos = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, String(v));
  }
  for (const f of Array.isArray(filhos) ? filhos.flat() : [filhos]) {
    if (f === undefined || f === null || f === false) continue;
    node.appendChild(typeof f === 'string' ? document.createTextNode(f) : f);
  }
  return node;
}

function svg(viewBox, tamanho, caminhos, attrs = {}) {
  const s = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox, width: tamanho, height: tamanho, 'aria-hidden': 'true', ...attrs })) s.setAttribute(k, String(v));
  for (const c of caminhos) {
    const p = document.createElementNS(SVG_NS, 'path');
    for (const [k, v] of Object.entries(c)) p.setAttribute(k, String(v));
    s.appendChild(p);
  }
  return s;
}

// A peça do app (ui/Peca.tsx): a face direita é a cor do assunto, oklch(0.58 0.12 h); topo e esquerda são o mesmo matiz.
// Sem assunto conhecido (carregando), a peça fica neutra: a cor só chega com o dado.
export function cuboSvg(cor, tamanho = 14) {
  const h = HUE[cor];
  const c = h === undefined ? 0.012 : 1;
  const tom = (l, ch) => `oklch(${l} ${(ch * c).toFixed(3)} ${h ?? 285})`;
  return svg('0 0 24 24', tamanho, [
    { d: 'M12 2.5 L20.5 7.4 L12 12.3 L3.5 7.4 Z', fill: tom(0.68, 0.11) },
    { d: 'M3.5 7.4 L12 12.3 L12 21.5 L3.5 16.6 Z', fill: tom(0.47, 0.11) },
    { d: 'M20.5 7.4 L12 12.3 L12 21.5 L20.5 16.6 Z', fill: tom(0.58, 0.12) },
  ], { class: 'cubo' });
}

// O BRILHO do app (ui/icones-svg.ts), o mesmo de "Em resumo".
const brilhoSvg = () => svg('0 0 16 16', 14, [{ d: 'M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4z' }], {
  class: 'brilho', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round',
});

// "Acadêmico/Layout da Fábrica" -> "Layout da Fábrica": o caminho completo fica no detalhe.
export const nomeCurto = chave => String(chave || '').split('/').filter(Boolean).pop() || '';

export function iniciais(nome) {
  const p = String(nome || '?').trim().split(/\s+/).filter(Boolean);
  return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase();
}

export function resumoLimpo(md) {
  return String(md || '')
    .replace(/^#{1,4}\s+.*$/gm, '')
    .replace(/^>\s*\[![^\]]+\]\s*/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a)
    .replace(/[*`_>|#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderInline(texto, onWiki) {
  const frag = document.createDocumentFragment();
  const rx = /(\[\[[^\]|#]+(?:[|#][^\]]*)?\]\]|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let pos = 0;
  let m;
  while ((m = rx.exec(texto)) !== null) {
    if (m.index > pos) frag.appendChild(document.createTextNode(texto.slice(pos, m.index)));
    const tok = m[0];
    if (tok.startsWith('[[')) {
      const [alvo, rotulo] = tok.slice(2, -2).split('|');
      const limpo = alvo.split('#')[0].trim();
      frag.appendChild(onWiki
        ? el('button', { type: 'button', class: 'wikilink', text: (rotulo || limpo).trim(), onclick: () => onWiki(limpo) })
        : el('span', { class: 'wikilink', text: (rotulo || limpo).trim() }));
    } else if (tok.startsWith('**')) {
      frag.appendChild(el('strong', { text: tok.slice(2, -2) }));
    } else if (tok.startsWith('`')) {
      frag.appendChild(el('code', { text: tok.slice(1, -1) }));
    } else if (tok.startsWith('*')) {
      frag.appendChild(el('em', { text: tok.slice(1, -1) }));
    }
    pos = rx.lastIndex;
  }
  if (pos < texto.length) frag.appendChild(document.createTextNode(texto.slice(pos)));
  return frag;
}

export function renderMarkdown(corpo, onWiki) {
  const box = el('div', { class: 'artigo' });
  const linhas = String(corpo || '').split(/\r?\n/);
  let i = 0;
  while (i < linhas.length) {
    const ln = linhas[i];
    const trim = ln.trim();
    if (!trim) { i++; continue; }
    if (trim.startsWith('```')) {
      const cod = [];
      i++;
      while (i < linhas.length && !linhas[i].trim().startsWith('```')) { cod.push(linhas[i]); i++; }
      i++;
      box.appendChild(el('pre', {}, el('code', { text: cod.join('\n') })));
      continue;
    }
    if (/^-{3,}$|^\*{3,}$/.test(trim)) { box.appendChild(el('hr')); i++; continue; }
    const mh = trim.match(/^(#{1,4})\s+(.+)$/);
    if (mh) {
      const h = el(`h${Math.min(4, mh[1].length)}`);
      h.appendChild(renderInline(mh[2].trim(), onWiki));
      box.appendChild(h);
      i++;
      continue;
    }
    if (trim.startsWith('>')) {
      const cit = [];
      while (i < linhas.length && linhas[i].trim().startsWith('>')) {
        let l = linhas[i].trim().replace(/^>\s?/, '');
        const mc = l.match(/^\[!(warning|caution|danger|important|info|note)\]\s*(.*)$/i);
        if (mc) l = mc[2] ? `**${mc[2]}**` : '';
        if (l) cit.push(l);
        i++;
      }
      const bq = el('blockquote');
      cit.forEach((c, idx) => {
        if (idx > 0) bq.appendChild(el('br'));
        bq.appendChild(renderInline(c, onWiki));
      });
      box.appendChild(bq);
      continue;
    }
    if (trim.includes('|') && i + 1 < linhas.length && /^\s*\|?[\s:-]+\|/.test(linhas[i + 1])) {
      const splitRow = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const headers = splitRow(linhas[i]);
      i += 2;
      const rows = [];
      while (i < linhas.length && linhas[i].trim().includes('|') && linhas[i].trim()) {
        rows.push(splitRow(linhas[i]));
        i++;
      }
      box.appendChild(el('div', { class: 'tabela' }, el('table', {}, [
        el('thead', {}, el('tr', {}, headers.map(h => { const th = el('th'); th.appendChild(renderInline(h, onWiki)); return th; }))),
        el('tbody', {}, rows.map(r => el('tr', {}, headers.map((_, ci) => { const td = el('td'); td.appendChild(renderInline(r[ci] || '', onWiki)); return td; })))),
      ])));
      continue;
    }
    if (/^\s*[-*]\s+/.test(ln)) {
      const ul = el('ul');
      while (i < linhas.length && /^\s*[-*]\s+/.test(linhas[i])) {
        const li = el('li');
        li.appendChild(renderInline(linhas[i].replace(/^\s*[-*]\s+/, ''), onWiki));
        ul.appendChild(li);
        i++;
      }
      box.appendChild(ul);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(ln)) {
      const ol = el('ol');
      while (i < linhas.length && /^\s*\d+\.\s+/.test(linhas[i])) {
        const li = el('li');
        li.appendChild(renderInline(linhas[i].replace(/^\s*\d+\.\s+/, ''), onWiki));
        ol.appendChild(li);
        i++;
      }
      box.appendChild(ol);
      continue;
    }
    const par = [trim];
    i++;
    while (i < linhas.length && linhas[i].trim() && !/^(#{1,4}\s|>|```|-{3,}$|\*{3,}$|\s*[-*]\s+|\s*\d+\.\s+)/.test(linhas[i].trim())) {
      par.push(linhas[i].trim());
      i++;
    }
    const p = el('p');
    p.appendChild(renderInline(par.join(' '), onWiki));
    box.appendChild(p);
  }
  return box;
}

// ---------- Peças do corpo ----------

// O detalhe mora atrás de um <details>: abre sem redesenhar o cartão, e o leitor de tela já sabe o que é.
export function detalhe(rotulo, filhos, { aberto = false, aoAlternar = null } = {}) {
  const d = el('details', { class: 'mais', open: aberto }, [el('summary', {}, rotulo), el('div', { class: 'mais-corpo' }, filhos)]);
  if (aoAlternar) d.addEventListener('toggle', () => aoAlternar(d.open));
  return d;
}

// Diff por palavra (prefixo e sufixo comuns), sem modelo: só aqui entram o verde e o vermelho.
export function diffEl(antes, depois) {
  const a0 = String(antes || '').trim();
  const b0 = String(depois || '').trim();
  if (!a0 && !b0) return null;
  const linha = (cls, sinal, partes) => el('div', { class: `diff-linha ${cls}` }, [el('span', { class: 'diff-sinal', 'aria-hidden': 'true', text: sinal }), el('span', {}, partes)]);
  if (a0 && b0 && !a0.includes('\n') && !b0.includes('\n') && a0.length <= 400 && b0.length <= 400) {
    const a = a0.split(/(\s+)/);
    const b = b0.split(/(\s+)/);
    let ini = 0;
    while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
    let fa = a.length - 1;
    let fb = b.length - 1;
    while (fa >= ini && fb >= ini && a[fa] === b[fb]) { fa--; fb--; }
    const pref = a.slice(0, ini).join('');
    const suf = a.slice(fa + 1).join('');
    const meioA = a.slice(ini, fa + 1).join('');
    const meioB = b.slice(ini, fb + 1).join('');
    return el('div', { class: 'diff' }, [
      linha('menos', '−', [pref, meioA ? el('del', { text: meioA }) : null, suf]),
      linha('mais', '+', [pref, meioB ? el('ins', { text: meioB }) : null, suf]),
    ]);
  }
  return el('div', { class: 'diff' }, [a0 ? linha('menos', '−', [el('del', { text: a0 })]) : null, b0 ? linha('mais', '+', [b0]) : null]);
}

export const caminhoEl = (...caminhos) => el('p', { class: 'caminho' }, caminhos.filter(Boolean).flatMap((c, i) => [i ? el('span', { class: 'sep', text: ' · ' }) : null, el('code', { text: c })]));

// Uma linha de lista; sem aoClicar ela é só leitura e não leva seta.
// dica: o texto inteiro, quando a linha mostra só o título curto.
export function linhaEl({ cor, frente, titulo, dica, sec, etiqueta, qtd, riscado = false, aoClicar }) {
  return el(aoClicar ? 'button' : 'div', { type: aoClicar ? 'button' : null, class: `linha${riscado ? ' riscado' : ''}${aoClicar ? '' : ' fixa'}`, title: dica && dica !== titulo ? dica : null, onclick: aoClicar }, [
    frente ?? (cor ? cuboSvg(cor, 13) : null),
    el('span', { class: 'linha-tit', text: titulo }),
    sec ? el('span', { class: 'linha-sec', text: sec }) : null,
    etiqueta ?? null,
    qtd !== undefined ? el('span', { class: 'qtd', text: String(qtd) }) : null,
    aoClicar ? el('span', { class: 'seta', 'aria-hidden': 'true', text: '›' }) : null,
  ]);
}

export function pilula({ cor, nome, qtd, aoClicar, avatar = false }) {
  return el(aoClicar ? 'button' : 'span', { type: aoClicar ? 'button' : null, class: 'pilula', onclick: aoClicar }, [
    avatar ? el('span', { class: 'avatar', text: iniciais(nome) }) : cor ? cuboSvg(cor, 13) : null,
    el('span', { text: nome }),
    qtd !== undefined && qtd !== null ? el('span', { class: 'qtd', text: String(qtd) }) : null,
  ]);
}

export const vazio = texto => el('p', { class: 'vazio', text: texto });

// A única ação da cabeça, sempre texto com seta.
export const acaoEl = (texto, aoClicar) => el('button', { type: 'button', class: 'acao', onclick: aoClicar }, [texto, el('span', { 'aria-hidden': 'true', text: ' ›' })]);

// "2026-12-08" -> "08/12"
export const dataCurta = iso => { const m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${m[2]}/${m[1]}` : ''; };

const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const diasDesde = iso => Math.round((Date.parse(hojeIso()) - Date.parse(String(iso).slice(0, 10))) / 864e5);
export const idade = iso => { const n = diasDesde(iso); return !iso || Number.isNaN(n) ? '' : n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`; };

// A força da arte é a atividade, como nos cartões do app (telas/entidade/Cartao.tsx): hoje cheia, semana 60%, parado 22%.
// Sem data, o app assume "semana"; aqui também.
export function atividade(datas = []) {
  const ultima = datas.filter(Boolean).map(d => String(d).slice(0, 10)).sort().pop();
  if (!ultima) return { ativ: 0.6, quando: '', curto: '' };
  const n = diasDesde(ultima);
  if (n <= 0) return { ativ: 1, quando: 'Mexido hoje', curto: 'hoje' };
  if (n <= 7) return { ativ: 0.6, quando: n === 1 ? 'Mexido ontem' : `Mexido em ${dataCurta(ultima)}`, curto: 'esta semana' };
  return { ativ: 0.22, quando: `Parado desde ${dataCurta(ultima)}`, curto: 'parado', parado: true };
}

// A band do projeto: o matiz por baixo e a arte (embutida pelo build em --arte-<cor>) por cima, com a força da atividade.
export const bandaEl = (cor, ativ = 0.6, mini = false) => el('i', {
  class: mini ? 'banda mini' : 'banda',
  'aria-hidden': 'true',
  style: `--h:${HUE[cor] ?? 285};--arte:var(--arte-${HUE[cor] === undefined ? 'nenhuma' : cor});--ativ:${ativ}`,
});

// Estado de um item: o rótulo do app ("seguro", "contestado"), com a cor do estado só no contorno.
const ROTULO_ESTADO = { conflito: 'contestado', incerto: 'incerto', firme: 'seguro', identidade: 'quem é?', nao_confirmada: 'não confirmada', em_aberto: 'em aberto', proposta: 'proposta', lacuna: 'ficou de fora' };
export const estadoEl = cat => el('span', { class: `estado ${cat}`, text: ROTULO_ESTADO[cat] || cat });

// O título e o aviso de substituída já estão no topo do cartão; o corpo começa depois deles.
export const semCabeca = n => String(n.corpo || '').replace(n.avisoPreambulo ? /^(?:>.*\n+)+/ : /^$/, '').replace(/^#\s+.*\n+/, '');

// Leitor de nota dentro do mesmo cartão: devolve a vista, e o cartão troca só a cabeça e o corpo.
export function vistaLeitor(notaDados, { onVoltar, onSecao, onWiki, onAnexar, ehPainel = false }) {
  const n = notaDados?.nota;
  if (!n) return { titulo: 'Nota', ligacao: '·', assunto: { nome: `"${notaDados?.consulta || ''}"` }, voltar: onVoltar, corpo: [vazio('Nenhuma nota com esse nome.')] };
  return {
    titulo: 'Nota',
    ligacao: '·',
    assunto: { nome: nomeCurto(n.escopo), cor: n.cor },
    voltar: onVoltar,
    acoes: [onAnexar ? acaoEl('Anexar', () => onAnexar(n.titulo, n.caminho, n.corpo)) : null],
    corpo: [
      el('p', { class: 'nome-nota' }, [el('span', { class: n.vigencia === 'substituida' ? 'riscado' : null, text: n.titulo }), n.secaoAtiva ? el('span', { class: 'sec', text: ` · ${n.secaoAtiva}` }) : null]),
      n.avisoPreambulo ? el('p', { class: 'avisa' }, renderInline(n.avisoPreambulo, onWiki)) : null,
      n.secoes?.length > 2 && onSecao
        ? el('div', { class: 'pilulas' }, [
            el('button', { type: 'button', class: `pilula${n.secaoAtiva ? '' : ' atual'}`, text: 'Inteira', onclick: () => onSecao(n.caminho, null) }),
            ...n.secoes.slice(1, 10).map(sec => el('button', { type: 'button', class: `pilula${n.secaoAtiva === sec ? ' atual' : ''}`, text: sec, onclick: () => onSecao(n.caminho, sec) })),
          ])
        : null,
      el('div', { class: `leitura${ehPainel ? ' painel' : ''}` }, renderMarkdown(semCabeca(n), onWiki)),
    ],
  };
}

const ERRO_REDE = /ECONNREFUSED|fetch failed|ECONNRESET|socket hang up/i;
const LEITURAS = new Set(['buscar', 'escopo', 'ler', 'pendencias']);

// ---------- O cartão e o fio ----------

export async function iniciarWidget(nomeWidget, {
  formatarEntrada = () => ({ titulo: 'Consultando o Bedrock' }),
  tituloErro = 'O Bedrock não respondeu',
  aoConectar = null,
  renderizar,
}) {
  const app = new App({ name: `Bedrock - ${nomeWidget}`, version: '0.5.0' }, {});
  const movimento = matchMedia('(prefers-reduced-motion: no-preference)');

  const cabeca = el('header', { class: 'cabeca' });
  const corredor = el('i');
  const anuncio = el('span', { class: 'so-leitor' });
  const fio = el('div', { class: 'fio', role: 'status' }, [corredor, anuncio]);
  const corpo = el('div', { class: 'corpo' });
  const cartao = el('article', { class: 'cartao' }, [cabeca, fio, corpo]);
  const toastEl = el('div', { class: 'toast', role: 'status' });
  document.getElementById('app').append(cartao, toastEl);

  // O fio: corre em laço enquanto algo roda; ao chegar, termina o percurso de onde está, enche e some; no erro, só some.
  let animFio = null;
  let correndo = false;
  const posicao = () => new DOMMatrix(getComputedStyle(corredor).transform).m41;
  function correr() {
    anuncio.textContent = 'Carregando';
    if (correndo) return;
    correndo = true;
    animFio?.cancel();
    corredor.className = movimento.matches ? 'corre' : 'calmo';
    if (!movimento.matches) return;
    animFio = corredor.animate(
      [{ transform: 'translateX(-100%)' }, { transform: 'translateX(280%)' }],
      { duration: 1150, iterations: Infinity, easing: 'cubic-bezier(.45,0,.55,1)' },
    );
  }
  function assentar() {
    anuncio.textContent = '';
    const vinha = correndo;
    correndo = false;
    if (!movimento.matches) { animFio?.cancel(); corredor.className = ''; return; }
    const x = vinha ? posicao() : 0;
    animFio?.cancel();
    corredor.className = 'assenta';
    animFio = corredor.animate([
      { transform: `translateX(${x}px)`, width: vinha ? '36%' : '0%', opacity: 1, easing: CURVA },
      { transform: 'translateX(0)', width: '100%', opacity: 1, offset: 0.55, easing: 'ease-out' },
      { transform: 'translateX(0)', width: '100%', opacity: 0 },
    ], { duration: 1100, fill: 'forwards' });
  }
  function parar() {
    anuncio.textContent = '';
    if (!correndo) return;
    correndo = false;
    if (!movimento.matches) { corredor.className = ''; return; }
    const x = posicao();
    animFio?.cancel();
    animFio = corredor.animate([{ transform: `translateX(${x}px)`, opacity: 1 }, { transform: `translateX(${x}px)`, opacity: 0 }], { duration: 320, fill: 'forwards' });
  }

  let chegou = false;
  const ctx = {
    app,
    dados: null,
    erro: null,
    carregando: true,
    rotulo: { titulo: 'Consultando o Bedrock' },
    ehPainel: false,
    podeAnexar: false,
    podeEnviarMsg: false,
    desenhar: () => {
      const v = ctx.erro ? vistaErro() : ctx.dados ? renderizar(ctx) : { ...ctx.rotulo };
      cabeca.replaceChildren(...montarCabeca(v, ctx.carregando && !ctx.erro && !ctx.dados));
      corpo.replaceChildren(...[v.corpo || []].flat(Infinity).filter(Boolean));
      corpo.hidden = !corpo.childElementCount;
      [...corpo.children].forEach((f, i) => f.style.setProperty('--i', i));
      cartao.classList.toggle('chega', chegou);
      cartao.setAttribute('aria-busy', String(ctx.carregando));
      chegou = false;
    },
    toast: msg => {
      toastEl.textContent = msg;
      toastEl.classList.add('visivel');
      clearTimeout(ctx.toastTimer);
      ctx.toastTimer = setTimeout(() => toastEl.classList.remove('visivel'), 2400);
    },
    // Chamada feita pelo próprio widget (Abrir, próximo lote, Porteiro): o mesmo fio corre no mesmo cartão.
    chamar: async (nome, args = {}) => {
      ctx.carregando = true;
      correr();
      cartao.setAttribute('aria-busy', 'true');
      try {
        // As leituras só devolvem texto ao modelo; os dados dos painéis vêm da ferramenta `ver`.
        const res = LEITURAS.has(nome)
          ? await app.callServerTool({ name: 'ver', arguments: { vista: nome, args } })
          : await app.callServerTool({ name: nome, arguments: args });
        ctx.carregando = false;
        if (res?.isError) throw new Error(res.content?.map(c => c.text).join(' ') || 'erro');
        assentar();
        chegou = true;
        return res?.structuredContent || null;
      } catch (err) {
        ctx.carregando = false;
        parar();
        cartao.setAttribute('aria-busy', 'false');
        ctx.toast(ERRO_REDE.test(String(err?.message)) ? 'O Bedrock não respondeu.' : String(err?.message || err));
        return null;
      }
    },
    anexar: async (titulo, caminho, texto) => {
      if (!ctx.podeAnexar) return;
      try {
        await app.updateModelContext({ content: [{ type: 'text', text: `[Bedrock - ${titulo} (${caminho})]\n${String(texto || '').slice(0, 1800)}` }] });
        ctx.toast(`"${titulo}" vai junto na próxima mensagem`);
      } catch { /* host sem suporte */ }
    },
  };

  // Marca (a peça na cor do assunto e o nome), o que é, o assunto e uma ação. Carregando, o título termina em reticências.
  function montarCabeca(v, rodando) {
    const reticencias = rodando ? '...' : '';
    const nome = v.assunto?.nome;
    const titulo = el('span', { class: `titulo${v.feito ? ' feito' : ''}` }, [
      v.feito ? brilhoSvg() : null,
      el('span', { class: 'verbo', text: v.titulo + (nome ? '' : reticencias) }),
      nome ? [(v.ligacao ?? 'em') ? el('span', { class: 'liga', text: v.ligacao ?? 'em' }) : null, el('span', { class: 'assunto', text: nome + (v.extra ? '' : reticencias) })] : null,
      v.extra ? el('span', { class: 'extra', text: v.extra + reticencias }) : null,
    ]);
    return [
      el('span', { class: 'marca' }, [cuboSvg(v.assunto?.cor ?? v.cor), el('span', { text: 'bedrock' })]),
      v.voltar ? el('button', { type: 'button', class: 'voltar', 'aria-label': 'Voltar', title: 'Voltar', text: '←', onclick: v.voltar }) : el('span', { class: 'ponto', 'aria-hidden': 'true', text: '·' }),
      titulo,
      el('span', { class: 'acoes' }, (v.acoes || []).filter(Boolean)),
    ];
  }

  function vistaErro() {
    const rede = ERRO_REDE.test(ctx.erro);
    return {
      ...ctx.rotulo,
      titulo: ctx.erro === 'cancelado' ? 'Cancelado' : tituloErro,
      ligacao: '·',
      corpo: ctx.erro === 'cancelado' ? [] : [
        el('p', { class: 'erro', text: rede ? 'O serviço local do Bedrock não está de pé. Ele volta sozinho na próxima chamada; se não voltar, rode npm start em mcp/.' : ctx.erro }),
        rede ? detalhe('Ver o erro', [caminhoEl(ctx.erro)]) : null,
      ],
    };
  }

  const aplicarTema = hc => {
    if (!hc) return;
    if (hc.styles?.variables) applyHostStyleVariables(hc.styles.variables);
    if (hc.styles?.css?.fonts) applyHostFonts(hc.styles.css.fonts);
    if (hc.theme) {
      applyDocumentTheme(hc.theme);
      document.documentElement.setAttribute('data-theme', hc.theme);
    }
    ctx.ehPainel = !hc.containerDimensions?.maxHeight;
  };

  app.ontoolinput = ({ arguments: args }) => {
    ctx.carregando = true;
    ctx.rotulo = formatarEntrada(args || {});
    correr();
    ctx.desenhar();
  };
  app.ontoolresult = res => {
    ctx.carregando = false;
    if (res?.isError) {
      ctx.erro = res.content?.map(c => c.text).filter(Boolean).join(' ') || 'Erro sem mensagem.';
      parar();
    } else {
      ctx.erro = null;
      if (res?.structuredContent) ctx.dados = res.structuredContent;
      assentar();
      chegou = true;
    }
    ctx.desenhar();
  };
  app.ontoolcancelled = () => {
    ctx.carregando = false;
    if (!ctx.dados) ctx.erro = 'cancelado';
    parar();
    ctx.desenhar();
  };
  app.onhostcontextchanged = hc => {
    aplicarTema(hc);
    ctx.desenhar();
  };

  correr();
  ctx.desenhar();
  await app.connect();
  aplicarTema(app.getHostContext());
  const caps = app.getHostCapabilities();
  ctx.podeAnexar = Boolean(caps?.updateModelContext);
  ctx.podeEnviarMsg = Boolean(caps?.message);
  if (aoConectar) await aoConectar(ctx);
  else ctx.desenhar();
  return ctx;
}
