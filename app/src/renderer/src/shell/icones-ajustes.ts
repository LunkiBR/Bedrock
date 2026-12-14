// Ícones das seções das Configurações e do trilho da lateral. Texto SVG constante, para <Svg de={...} />.
const IC = (d: string): string => '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';

export const IC_CONTA = IC('<circle cx="10" cy="7.2" r="3"/><path d="M3.8 16.4c.7-3 3.1-4.6 6.2-4.6s5.5 1.6 6.2 4.6"/>');
export const IC_APARENCIA = IC('<circle cx="10" cy="10" r="6.6"/><path d="M10 3.4v13.2"/><path d="M10 3.4a6.6 6.6 0 0 1 0 13.2z" fill="currentColor" stroke="none" opacity=".35"/>');
export const IC_CONEXOES = IC('<path d="M8.2 11.8 11.8 8.2"/><path d="M9.3 5.9 10.6 4.6a2.8 2.8 0 0 1 4 4L13.3 9.9"/><path d="M10.7 14.1 9.4 15.4a2.8 2.8 0 0 1-4-4L6.7 10.1"/>');
export const IC_DADOS = IC('<ellipse cx="10" cy="5.2" rx="5.6" ry="2.2"/><path d="M4.4 5.2v9.6c0 1.2 2.5 2.2 5.6 2.2s5.6-1 5.6-2.2V5.2"/><path d="M4.4 10c0 1.2 2.5 2.2 5.6 2.2s5.6-1 5.6-2.2"/>');
export const IC_SOBRE = IC('<circle cx="10" cy="10" r="6.8"/><path d="M10 9.2v4.2"/><circle cx="10" cy="6.7" r=".5" fill="currentColor"/>');
export const IC_FECHAR = IC('<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>');
export const IC_TECLADO = IC('<rect x="2.5" y="5" width="15" height="10" rx="2"/><path d="M5.5 8.2h.01M8.5 8.2h.01M11.5 8.2h.01M14.5 8.2h.01M6 11.8h8"/>');
export const IC_SOBE_DESCE = IC('<path d="M7 8.2 10 5.2l3 3M7 11.8l3 3 3-3"/>');
export const IC_FEEDBACK = IC('<path d="M4.2 5.2h11.6a1.7 1.7 0 0 1 1.7 1.7v6.6a1.7 1.7 0 0 1-1.7 1.7H9l-3.6 2.6v-2.6H4.2a1.7 1.7 0 0 1-1.7-1.7V6.9a1.7 1.7 0 0 1 1.7-1.7Z"/>');
