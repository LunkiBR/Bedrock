// Ícones só da barra da árvore (ordenar, expandir, recolher), do protótipo. Texto SVG constante, para <Svg de={...} />.
const IC = (d: string): string => '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';

export const ORDENAR = IC('<path d="M5.5 15.5v-11M3 7l2.5-2.5L8 7M11 5.5h6M11 10h4.5M11 14.5h3"/>');
export const EXPANDIR = IC('<path d="M6.5 7.5 10 4l3.5 3.5M6.5 12.5 10 16l3.5-3.5"/>');
export const PAINEL = IC('<rect x="3" y="4" width="14" height="12" rx="2.5"/><path d="M8 4v12"/>');
// Pendências: o círculo aberto com o ponto, como uma issue em aberto. Voltar e avançar: as setas do histórico de telas.
export const PENDENCIAS = IC('<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="1.7" fill="currentColor" stroke="none"/>');
export const VOLTAR = IC('<path d="M11.5 4.5 6 10l5.5 5.5"/>');
export const AVANCAR = IC('<path d="M8.5 4.5 14 10l-5.5 5.5"/>');
export const RECOLHER = IC('<path d="M6.5 4 10 7.5 13.5 4M6.5 16 10 12.5 13.5 16"/>');
export const GRAFO = IC('<circle cx="5" cy="6" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="10" cy="15" r="2"/><path d="M6.8 7 8.8 13M13.4 6.6 11.2 13.2M7 5.8h6"/>');
export const FECHAR = IC('<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>');
