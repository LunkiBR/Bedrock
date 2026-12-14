import { describe, expect, it } from 'vitest';
import { extrairLacunas, tempoDe } from './lacunas';

const estado = { claims: [{ texto: 'Viagem a Amsterdã em janeiro, com pedido de upgrade enviado.', data: '2026-12-03' }, { texto: 'Falta comprar o seguro viagem.' }], resumo: 'Roteiro da viagem.' };
const nota = (md: string, caminho = 'Viagem/ESTADO-ATUAL.md') => [{ caminho, md }];

describe('tempoDe', () => {
  it('normaliza datas e horários escritos de jeitos diferentes', () => {
    expect(tempoDe('Chegada em 14/01 às 09h40, volta 2026-01-20 e 3 de fevereiro às 9:05')).toEqual(['20/01', '14/01', '03/02', '09:40', '09:05']);
    expect(tempoDe('Pedido às 18h')).toEqual(['18:00']);
  });
  it('não toma duração, fração ou número solto por horário ou data', () => {
    expect(tempoDe('2h de espera, 3/4 do orçamento em 120 dias')).toEqual(['03/04']);
    expect(tempoDe('versão 13/45 e 99/99')).toEqual([]);
  });
});

describe('extrairLacunas', () => {
  it('acha a data e o horário que o estado não tem, com a seção de onde vieram', () => {
    const r = extrairLacunas('viagem', nota('# Viagem\n\n## Voo\n\nChegada em Amsterdã em 14/01 às 09h40. Pedido de upgrade enviado em 12/01 às 18h.\n'), estado);
    expect(r.lacunas.map(l => [l.tipo, l.secao, l.sinais])).toEqual([['data', 'Voo', ['14/01', '09:40']], ['data', 'Voo', ['12/01', '18:00']]]);
    expect(r.lacunas[0]?.texto).toBe('Chegada em Amsterdã em 14/01 às 09h40.');
    expect(r.lacunas[0]?.caminho).toBe('Viagem/ESTADO-ATUAL.md');
  });

  it('a data que o estado já tem, no texto ou como data da afirmação, não volta', () => {
    const e = { claims: [{ texto: 'Chegada em Amsterdã às 09h40 do dia 14/01.' }, { texto: 'Pedido de upgrade enviado.', data: '2026-01-12' }], resumo: '' };
    expect(extrairLacunas('v', nota('Chegada em Amsterdã em 14/01 às 09h40.\n\n- 2026-01-12: pedido de upgrade enviado'), e).lacunas).toEqual([]);
  });

  it('condição e pendência que o estado não representa viram candidato; a que ele já tem, não', () => {
    const md = '## Pendências\n\n- Aguardando resposta da companhia sobre o upgrade\n- Falta comprar o seguro viagem\n\n## Regras\n\nSe o voo atrasar mais de 2 horas, remarcar o transfer.\nO hotel só confirma desde que o pagamento caia até sexta.\n';
    const r = extrairLacunas('v', nota(md), estado);
    expect(r.lacunas.map(l => [l.tipo, l.texto])).toEqual([
      ['pendencia', 'Aguardando resposta da companhia sobre o upgrade'],
      ['condicao', 'Se o voo atrasar mais de 2 horas, remarcar o transfer.'],
      ['condicao', 'O hotel só confirma desde que o pagamento caia até sexta.']
    ]);
  });

  it('lê item de checkbox aberto, linha de tabela e cita o mesmo texto uma vez só', () => {
    const md = '## Tarefas\n\n- [ ] Reservar o transfer do aeroporto\n\n| Dia | Evento |\n|---|---|\n| 15/01 | Museu às 10h |\n\n- Reservar o transfer do aeroporto\n';
    const r = extrairLacunas('v', [...nota(md), ...nota(md, 'Viagem/Outra.md')], estado);
    expect(r.lacunas.map(l => l.texto)).toEqual(['Reservar o transfer do aeroporto', '15/01 | Museu às 10h']);
  });

  it('o id é estável e o corte por projeto avisa', () => {
    const a = extrairLacunas('v', nota('Reunião em 14/01.'), estado).lacunas[0]?.id;
    expect(extrairLacunas('v', nota('Reunião em 14/01.'), estado).lacunas[0]?.id).toBe(a);
    const muitas = Array.from({ length: 80 }, (_, i) => `Entrega do lote ${i} no dia ${String(i % 28 + 1).padStart(2, '0')}/0${(i % 9) + 1} às ${(i % 20) + 1}h${String(i % 60).padStart(2, '0')}.`).join('\n\n');
    const r = extrairLacunas('v', nota(muitas), estado);
    expect(r.cortado).toBe(true);
    expect(r.lacunas.length).toBeLessThanOrEqual(12);
  });
});
