import { tt, type Dicionario } from '@/i18n';
import { teclas } from '@/ui/teclas';

// Os atalhos que existem no app, na ordem em que aparecem em Configurações.
export function atalhos(t: Dicionario['ajustes']['atalhos'] = tt().ajustes.atalhos): [string, string][] {
  return ([
    ['Ctrl K', t.buscar], ['Alt N', t.novo], ['Ctrl Z', t.desfazer], ['Esc', t.fechar],
    ['Enter', t.abrir], ['Ctrl B', t.lateral], ['Ctrl ,', t.configuracoes], ['Ctrl /', t.atalhos]
  ] as [string, string][]).map(([k, x]) => [teclas(k), x]);
}
