// Conectar um vault do Obsidian: o seletor de pasta, a importação e o aviso do que entrou. Usado pelas Configurações e pelo Início vazio.
import { api, avisar, falhou } from '@/loja';
import { f, plural, tt } from '@/i18n';

export async function conectarVault(): Promise<void> {
  try {
    const r = await api().importarVault();
    if (!r) return;
    const t = tt().ajustes.vault;
    avisar({ titulo: t.titulo, detalhe: f(t.detalhe, { notas: plural(r.notas, t.notas), pastas: plural(r.pastas, t.pastas), ignorados: r.ignorados ? plural(r.ignorados, t.ignorados) : '' }) });
  } catch (e) { falhou(e); }
}
