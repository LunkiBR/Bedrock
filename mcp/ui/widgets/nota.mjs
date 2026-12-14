// Widget da tool `ler` (ui://bedrock/nota.html): o começo da nota; "Ler" abre ela inteira no mesmo cartão.
import { iniciarWidget, nomeCurto, vistaLeitor } from '../comum.mjs';
import { navegador, opcoesLeitor, vistaNota, vistaPilha } from '../vistas.mjs';

const nav = navegador();
let lendo = false;
await iniciarWidget('Nota', {
  formatarEntrada: a => ({ titulo: 'Lendo', ligacao: '', assunto: a.nota ? { nome: nomeCurto(a.nota) } : null, extra: a.secao ? `· ${a.secao}` : null }),
  tituloErro: 'A nota não abriu',
  renderizar: ctx => {
    const topo = nav.preparar(ctx);
    if (topo) return vistaPilha(topo, ctx, nav);
    if (lendo || ctx.ehPainel) return vistaLeitor(ctx.dados, opcoesLeitor(ctx, nav, lendo ? () => { lendo = false; ctx.desenhar(); } : null));
    return vistaNota(ctx.dados, ctx, nav, () => { lendo = true; ctx.desenhar(); });
  },
});
