// Bancada dos widgets sem o host: cada caso é um iframe com o HTML de ui/dist, falando com um AppBridge como o do Claude.
// Parâmetros na URL: widget=<id>, tema=escuro|claro|ambos, brilho=sim|nao, so=<nome do caso>.
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';

const { widgets, exemplos } = JSON.parse(document.getElementById('dados').textContent);
const NOMES = { memoria: 'Escrita', busca: 'Busca', escopo: 'Escopo', nota: 'Nota', mapa: 'Mapa', revisar: 'Revisão' };
const ORDEM = ['memoria', 'busca', 'escopo', 'nota', 'mapa', 'revisar'];
const ROTULO_ESTADO = { carregando: 'Carregando', concluido: 'Concluído', vazio: 'Vazio', erro: 'Erro', painel: 'Painel' };
const params = new URLSearchParams(location.search);
const opcoes = {
  widget: params.get('widget') || 'todos',
  tema: params.get('tema') || 'ambos',
  brilho: params.get('brilho') || 'sim',
  so: params.get('so') || '',
};
const ESPERA_CARGA = 1600;

const el = (tag, attrs = {}, filhos = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const f of filhos) if (f) n.append(f);
  return n;
};

// Resposta às chamadas que o widget faz sozinho (Abrir, próximo lote, Porteiro): o exemplo da mesma ferramenta mais parecido.
function responder(nome, args = {}) {
  const daFerramenta = exemplos.filter(e => e.ferramenta === nome && !e.resultado.isError);
  const alvo = String(args.nota || args.nome || args.pergunta || '').toLowerCase();
  const achado = daFerramenta.find(e => {
    const d = e.resultado.structuredContent || {};
    return alvo && [d.nota?.caminho, d.nota?.titulo, e.args.nota, e.args.nome, e.args.pergunta].some(v => v && String(v).toLowerCase() === alvo);
  });
  return (achado || daFerramenta.find(e => e.estado === 'concluido') || daFerramenta[0])?.resultado
    || { content: [{ type: 'text', text: `A bancada não tem exemplo de ${nome}.` }], isError: true };
}

function casosDe(widget) {
  const lista = exemplos.filter(e => e.widget === widget);
  const primeiro = lista.find(e => e.estado === 'concluido');
  const casos = [{ estado: 'carregando', nome: primeiro.nome, ferramenta: primeiro.ferramenta, args: primeiro.args, resultado: null }, ...lista];
  if (widget === 'mapa') casos.push({ estado: 'painel', nome: 'Painel lateral', ferramenta: 'orientar', args: null, resultado: null, painel: true });
  return casos;
}

const vivos = new Set();
function montarCaso(caso, widget, tema) {
  const slug = `${widget}-${caso.estado}-${caso.nome}-${tema}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const quadro = el('div', { class: `chat ${tema}`, 'data-foto': slug });
  const iframe = el('iframe', { sandbox: 'allow-scripts', title: `${NOMES[widget]}: ${caso.nome}` });
  let html = widgets[widget];
  html = html.replace('<html lang="pt-BR"', `<html lang="pt-BR" data-brilho="${opcoes.brilho}"`);
  iframe.srcdoc = html;
  quadro.append(iframe);

  const ligar = async () => {
    const bridge = new AppBridge(null, { name: 'Bancada Bedrock', version: '1.0.0' }, { openLinks: {}, serverTools: {}, logging: {}, updateModelContext: { text: {} }, message: { text: {} } }, {
      hostContext: {
        theme: tema === 'claro' ? 'light' : 'dark',
        displayMode: 'inline',
        containerDimensions: caso.painel ? { height: 640, width: 360 } : { maxHeight: 900, maxWidth: 680 },
        locale: 'pt-BR',
        platform: 'desktop',
      },
    });
    bridge.oncalltool = async ({ name, arguments: args }) => {
      await new Promise(r => setTimeout(r, 700));
      return name === 'ver' ? responder(args.vista, args.args) : responder(name, args);
    };
    bridge.onupdatemodelcontext = async () => ({});
    bridge.onmessage = async () => ({});
    bridge.onsizechange = ({ height }) => { if (!caso.painel && height) iframe.style.height = `${Math.ceil(height)}px`; };
    bridge.oninitialized = () => {
      if (caso.args) bridge.sendToolInput({ arguments: caso.args });
      if (caso.resultado) setTimeout(() => bridge.sendToolResult(caso.resultado), opcoes.parado ? 0 : ESPERA_CARGA);
    };
    await bridge.connect(new PostMessageTransport(iframe.contentWindow, iframe.contentWindow));
    vivos.add(bridge);
  };
  if (caso.painel) iframe.style.height = '640px';
  queueMicrotask(ligar);
  return quadro;
}

function desenhar() {
  const raiz = document.getElementById('casos');
  raiz.textContent = '';
  vivos.forEach(b => b.close?.());
  vivos.clear();
  const temas = opcoes.tema === 'ambos' ? ['escuro', 'claro'] : [opcoes.tema];
  for (const widget of ORDEM) {
    if (opcoes.widget !== 'todos' && opcoes.widget !== widget) continue;
    const secao = el('section', { class: 'widget', id: widget }, [el('h2', { text: NOMES[widget] })]);
    for (const caso of casosDe(widget)) {
      if (opcoes.so && caso.nome !== opcoes.so) continue;
      secao.append(el('div', { class: `caso${caso.painel ? ' painel' : ''}` }, [
        el('p', { class: 'rotulo' }, [el('b', { text: ROTULO_ESTADO[caso.estado] }), ` · ${caso.nome}`, caso.ferramenta ? el('code', { text: caso.ferramenta }) : null]),
        el('div', { class: 'temas' }, temas.map(t => montarCaso(caso, widget, t))),
      ]));
    }
    raiz.append(secao);
  }
}

function controle(rotulo, chave, valores) {
  const sel = el('select', { 'aria-label': rotulo, onchange: e => { opcoes[chave] = e.target.value; params.set(chave, e.target.value); history.replaceState(null, '', `?${params}`); desenhar(); } },
    valores.map(([v, t]) => { const o = el('option', { value: v, text: t }); if (opcoes[chave] === v) o.selected = true; return o; }));
  return el('label', {}, [rotulo, sel]);
}

document.getElementById('controles').append(
  controle('Widget', 'widget', [['todos', 'Todos'], ...ORDEM.map(w => [w, NOMES[w]])]),
  controle('Tema', 'tema', [['ambos', 'Escuro e claro'], ['escuro', 'Escuro'], ['claro', 'Claro']]),
  controle('Brilho na chegada', 'brilho', [['sim', 'Com brilho'], ['nao', 'Sem brilho']]),
  el('button', { type: 'button', onclick: desenhar, text: 'Rodar de novo' }),
);
opcoes.parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
desenhar();
