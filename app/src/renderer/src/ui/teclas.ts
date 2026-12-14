// Atalhos por plataforma: no Mac o modificador é ⌘ (e Alt é ⌥), como nos apps nativos; no resto, Ctrl.
export const MAC = /Mac/.test(navigator.platform);
export const WIN = /Win/i.test(navigator.platform) || /Windows/i.test(navigator.userAgent);

export const teclas = (t: string): string => (MAC ? t.replace(/\bCtrl\b/g, '⌘').replace(/\bAlt\b/g, '⌥') : t);

export const comModificador = (ev: KeyboardEvent): boolean => (MAC ? ev.metaKey : ev.ctrlKey);
