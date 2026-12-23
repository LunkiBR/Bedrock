// A IA de dentro no servidor: o mesmo trabalho do iaClaude (site/interna.mjs), pela API da Anthropic, com a chave do dono e um teto de gasto por dia.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { escreverAtomico } from '../mcp/escrita-atomica.mjs';

const exigir = createRequire(new URL('../mcp/x.js', import.meta.url)), importar = m => import(pathToFileURL(exigir.resolve(m)));
const [{ default: Anthropic }, { betaZodTool }, { z }] = await Promise.all(['@anthropic-ai/sdk', '@anthropic-ai/sdk/helpers/beta/zod', 'zod'].map(importar));

// Dólares por milhão de tokens. O Haiku 5.5 muda de tabela quando o pedido passa de 100 mil tokens. Ler o cache custa um décimo; gravar, 1,25.
const PRECOS = { 'claude-haiku-5-5': n => (n > 100_000 ? [0.5, 2.5] : [0.1, 0.5]), 'claude-sonnet-5-6': () => [2, 10] };
export function custoDe(modelo, u) {
  const lido = u.cache_read_input_tokens ?? 0, gravado = u.cache_creation_input_tokens ?? 0, [e, s] = PRECOS[modelo](u.input_tokens + lido + gravado);
  return (u.input_tokens * e + gravado * e * 1.25 + lido * e * 0.1 + u.output_tokens * s) / 1e6;
}

const hoje = () => new Date().toLocaleDateString('sv-SE');

// modelo e esforço vêm da medida em research/site-para-agentes.md. baseURL e dia só mudam no teste.
export function iaApi({ chave, dados, limiteDia = 1, modelo = 'claude-haiku-5-5', esforco = 'high', baseURL = 'https://api.anthropic.com', dia = hoje }) {
  if (!Object.hasOwn(PRECOS, modelo)) throw new Error(`Não sei o preço do modelo ${modelo}, e sem ele o teto de gasto não vale.`);
  const cliente = new Anthropic({ apiKey: chave, authToken: null, baseURL }), arq = join(dados, 'ia-gastos.json');
  const gastos = () => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } };
  const somar = v => { const g = gastos(); g[dia()] = (g[dia()] ?? 0) + v; escreverAtomico(arq, JSON.stringify(g, null, 2)); return g[dia()]; };
  return async ({ sistema, pedido, ferramentas }) => {
    const passou = () => new Error(`o gasto de hoje chegou ao teto de US$ ${limiteDia}; processe de novo amanhã ou aumente o teto`);
    if ((gastos()[dia()] ?? 0) >= limiteDia) throw passou();
    const executor = cliente.beta.messages.toolRunner({
      model: modelo, max_tokens: 16_000, max_iterations: 60, thinking: { type: 'adaptive' }, output_config: { effort: esforco },
      // Sem guardar a conversa na API: cada volta manda tudo, e o cache deixa o que se repete por um décimo do preço.
      thread: false, cache_control: { type: 'ephemeral' },
      system: sistema, messages: [{ role: 'user', content: pedido }],
      tools: ferramentas.map(f => betaZodTool({ name: f.nome, description: f.descricao, inputSchema: z.object(f.esquema), run: v => f.fazer(v) })),
    });
    let custo = 0, turnos = 0, ultima = null;
    for await (const m of executor) {
      const c = custoDe(modelo, m.usage), total = somar(c);
      custo += c; turnos++; ultima = m;
      if (m.stop_reason === 'tool_use' && total >= limiteDia) throw passou();
    }
    if (ultima?.stop_reason !== 'end_turn') throw new Error(`o modelo parou antes do fim (${ultima?.stop_reason ?? 'sem resposta'})`);
    return { modelo, esforco, custo, turnos };
  };
}
