// O Registro-Decisoes.md, a vista gerada do estado de um projeto. Sem dependência: o PC que só sincroniza (nuvem/cliente.mjs) também usa.

const LISTAS = [['decisoes', 'Decisões'], ['agora', 'Fatos'], ['emAberto', 'Em aberto']];
const recentes = l => [...(l || [])].sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
const umaLinha = t => String(t).replace(/\s+/g, ' ').trim();

// O arquivo inteiro: as vigentes e, riscadas, as que deixaram de valer. A anotação desmembrada some: as partes dela estão na lista.
export function registroMarkdown(est, { id, entidade, rotulo, hoje }) {
  const partes = [
    '---', `id: ${id}`, 'tipo: decisao', `entidade: ${entidade}`, 'vigencia: vigente', 'gerado: true', `atualizado: ${hoje}`,
    `resumo: ${JSON.stringify(`Decisões, fatos e pendências de ${rotulo}, gerados do estado do projeto.`)}`, '---',
    `# Registro de Decisões - ${rotulo}`, '',
    `Gerado pelo Bedrock a partir de .bedrock/estado/${entidade}.json a cada mudança. Não edite aqui: o que mudar se anota, ou se revisa no deck. O que deixou de valer aparece riscado.`,
  ];
  for (const [campo, titulo] of LISTAS) {
    const itens = recentes(est[campo]).filter(x => !x.desmembradaEm);
    if (!itens.length) continue;
    partes.push('', `## ${titulo}`);
    for (const x of itens) partes.push(x.validaAte ? `- ~~[${x.data}] ${umaLinha(x.texto)}~~ (deixou de valer em ${x.validaAte})` : `- [${x.data}] ${umaLinha(x.texto)}`);
  }
  return partes.join('\n') + '\n';
}

// O que a busca indexa do Registro: só as vigentes, para nunca devolver o que deixou de valer.
export function registroVigentes(est) {
  const partes = [];
  for (const [campo, titulo] of LISTAS) {
    const itens = recentes(est[campo]).filter(x => !x.validaAte);
    if (itens.length) partes.push(`## ${titulo}`, ...itens.map(x => `- [${x.data}] ${umaLinha(x.texto)}`), '');
  }
  return partes.join('\n');
}
