// Small helpers for the page's HTML panels.

/** An element with a class and, optionally, text. */
export function el(tag: string, className = '', text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className !== '') e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A 0xRRGGBB colour as `#rrggbb`. */
export const hexColor = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

/** Seconds as m:ss. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
