export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
export function setText(e: HTMLElement, text: string): void { if (e.textContent !== text) e.textContent = text; }
export function setW(e: HTMLElement, frac: number): void { const v = `${Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10}%`; if (e.style.width !== v) e.style.width = v; }
export function toggle(e: HTMLElement, cls: string, on: boolean): void { if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on); }
