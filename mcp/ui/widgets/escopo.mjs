// Widget da tool `escopo` (ui://bedrock/escopo.html): a band, o nome, o que vale agora e o que está em aberto.
import { iniciarWidget, nomeCurto } from '../comum.mjs';
import { navegador, vistaEscopo, vistaPilha } from '../vistas.mjs';

const nav = navegador();
await iniciarWidget('Escopo', {
  formatarEntrada: a => ({ titulo: 'Abrindo', ligacao: '', assunto: a.nome ? { nome: nomeCurto(a.nome) } : null }),
  tituloErro: 'O escopo não abriu',
  renderizar: ctx => {
    const topo = nav.preparar(ctx);
    return topo ? vistaPilha(topo, ctx, nav) : vistaEscopo(ctx.dados, ctx, nav);
  },
});
