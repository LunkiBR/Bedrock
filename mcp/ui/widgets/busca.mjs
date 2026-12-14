// Widget da tool `buscar` (ui://bedrock/busca.html): a melhor resposta primeiro, o resto embaixo.
import { iniciarWidget } from '../comum.mjs';
import { navegador, vistaBusca, vistaPilha } from '../vistas.mjs';

const nav = navegador();
await iniciarWidget('Busca', {
  formatarEntrada: a => ({ titulo: 'Buscando', ligacao: '', assunto: a.pergunta ? { nome: `"${a.pergunta}"` } : null }),
  tituloErro: 'A busca falhou',
  renderizar: ctx => {
    const topo = nav.preparar(ctx);
    return topo ? vistaPilha(topo, ctx, nav) : vistaBusca(ctx.dados, ctx, nav);
  },
});
