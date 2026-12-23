// Mede numa página aberta: o contraste de cada texto visível com o fundo pintado atrás dele (WCAG 2.2, AA) e o que sobra para o lado.
// O fundo é composto pelas cores dos ancestrais; imagem de fundo e desfoque não entram (para eles, olhe a captura).
export const medir = pagina => pagina.evaluate(() => {
  const tela = document.createElement('canvas'); tela.width = tela.height = 1;
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  // Qualquer cor CSS (oklch, color-mix) vira RGBA pelo próprio navegador.
  const rgba = c => {
    if (!cache.has(c)) { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; cache.set(c, [d[0], d[1], d[2], d[3] / 255]); }
    return cache.get(c);
  };
  const sobre = (a, b) => { const k = a[3]; return [0, 1, 2].map(i => a[i] * k + b[i] * (1 - k)).concat(1); };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const razao = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const fundoDe = el => { const p = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) { p.push(c); if (c[3] > 0.995) break; } } return p.reverse().reduce((b, c) => sobre(c, b), [255, 255, 255, 1]); };
  const topo = document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden]), .busca-caixa') ?? document.body;
  const contraste = [], vistos = new Set();
  const w = document.createTreeWalker(topo, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const texto = n.textContent.trim(), el = n.parentElement;
    if (!texto || !el || vistos.has(el) || el.closest('.so-leitor, script, style, [inert], [aria-disabled="true"], :disabled')) continue;
    vistos.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.color === 'rgba(0, 0, 0, 0)' || !el.checkVisibility({ opacityProperty: true })) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const fundo = fundoDe(el), cor = rgba(s.color), px = parseFloat(s.fontSize);
    const v = razao(sobre([cor[0], cor[1], cor[2], cor[3] * op], fundo), fundo);
    const minimo = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    if (v < minimo) contraste.push({ razao: Math.round(v * 100) / 100, minimo, px, quem: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''), texto: texto.slice(0, 40) });
  }
  const sobra = [];
  if (document.documentElement.scrollWidth > innerWidth) sobra.push('página ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
  const t = document.querySelector('main.tela');
  if (t && t.scrollWidth > t.clientWidth + 1) sobra.push('main.tela ' + t.scrollWidth + ' > ' + t.clientWidth);
  const tamanhos = {};
  for (const el of vistos) { const s = getComputedStyle(el); const k = parseFloat(s.fontSize); tamanhos[k] = (tamanhos[k] ?? 0) + 1; }
  return { contraste, sobra, tamanhos };
});
