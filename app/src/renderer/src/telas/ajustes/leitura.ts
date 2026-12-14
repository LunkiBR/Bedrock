// Leitura e tema: o que o painel Leitura da barra e as Configurações dividem.
// Arrastar um controle de faixa aplica já na página e só grava depois de uma pausa, para não gravar o arquivo a cada pixel.
import { useSyncExternalStore } from 'react';
import type { Ajustes } from '@contrato/base';
import { lerEstado, salvarAjustes, temaEfetivo, useLoja } from '@/loja';
import { localeAtual } from '@/i18n';

type Faixa = Pick<Ajustes, 'corpo' | 'entrelinha'>;
const PAUSA_MS = 250;

let pendente: Partial<Faixa> = {};
let cronometro: ReturnType<typeof setTimeout> | undefined;
const ouvintes = new Set<() => void>();
const avisarTodos = (): void => { for (const o of ouvintes) o(); };

export function definirLeitura(p: Partial<Faixa>): void {
  pendente = { ...pendente, ...p };
  if (p.corpo !== undefined) document.body.style.setProperty('--corpo', p.corpo + 'px');
  if (p.entrelinha !== undefined) document.body.style.setProperty('--entrelinha', String(p.entrelinha));
  avisarTodos();
  clearTimeout(cronometro);
  cronometro = setTimeout(() => {
    const grava = pendente;
    pendente = {};
    void salvarAjustes(grava).then(avisarTodos);
  }, PAUSA_MS);
}

// O valor que a tela mostra: o que está sendo arrastado, ou o que está gravado.
export function useLeitura(): Faixa {
  const a = useLoja(e => e.ajustes);
  useSyncExternalStore(cb => { ouvintes.add(cb); return () => ouvintes.delete(cb); }, () => pendente);
  return { corpo: pendente.corpo ?? a?.corpo ?? 16, entrelinha: pendente.entrelinha ?? a?.entrelinha ?? 1.6 };
}

// A escolha gravada (sistema, escuro ou claro) e o tema que está na tela agora.
export const useEscolhaTema = (): Ajustes['tema'] => useLoja(e => e.ajustes?.tema ?? 'sistema');
export const useTema = (): 'abissal' | 'rasa' => useLoja(e => temaEfetivo(e.ajustes?.tema ?? 'sistema', e.claroNoSistema));
export const definirTema = (tema: Ajustes['tema']): Promise<void> => salvarAjustes({ tema });
// O botão da barra e o da conta trocam o que está na tela; voltar a seguir o sistema fica em Aparência.
export const alternarTema = (): Promise<void> => {
  const e = lerEstado();
  return definirTema(temaEfetivo(e.ajustes?.tema ?? 'sistema', e.claroNoSistema) === 'rasa' ? 'abissal' : 'rasa');
};

export const px = (v: number): string => v + ' px';
// O decimal segue o idioma: "1,6" em português, "1.6".
export const virgula = (v: number): string => v.toLocaleString(localeAtual());
