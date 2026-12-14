// Widget do `orientar` (ui://bedrock/mapa.html): as frentes com a band de cada uma, e a busca à mão.
// No painel lateral (sem altura máxima) ele mesmo pede o mapa, mostra tudo e deixa a busca aberta.
import { iniciarWidget } from '../comum.mjs';
import { navegador, vistaMapa, vistaPilha } from '../vistas.mjs';

const nav = navegador();
const estado = { buscando: false, consulta: '' };
await iniciarWidget('Mapa', {
  formatarEntrada: () => ({ titulo: 'Abrindo o mapa' }),
  tituloErro: 'O mapa não abriu',
  aoConectar: async ctx => {
    ctx.desenhar();
    if (!ctx.ehPainel || ctx.dados) return;
    const r = await ctx.chamar('orientar', {});
    if (r && !ctx.dados) { ctx.dados = r; ctx.desenhar(); }
  },
  renderizar: ctx => {
    const topo = nav.preparar(ctx);
    return topo ? vistaPilha(topo, ctx, nav) : vistaMapa(ctx.dados, ctx, nav, estado);
  },
});
