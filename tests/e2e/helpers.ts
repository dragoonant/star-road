import { expect, type Page } from '@playwright/test';

export const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 }, { name: 'small phone', width: 360, height: 640 },
  { name: 'phone landscape', width: 844, height: 390 }, { name: 'laptop', width: 1280, height: 800 }, { name: 'desktop', width: 1920, height: 1080 },
];
export async function open(page: Page, vp: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(vp);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__starroad);
}
export async function startBattle(page: Page, enc = 'quest-jackals', sec = 4): Promise<void> {
  await page.evaluate(([e, s]) => { const g = (window as any).__starroad; g.start(e, 7); g.advance(s); }, [enc, sec] as const);
  await page.waitForSelector('.battle');
  await page.waitForTimeout(80);
}
/** No page overflow, every visible control inside the viewport, and no clipped text in controls. */
export async function expectClean(page: Page, scope = 'body'): Promise<void> {
  const problems = await page.evaluate((sel) => {
    const out: string[] = [];
    const vw = window.innerWidth, vh = window.innerHeight;
    const de = document.documentElement;
    if (de.scrollWidth > vw + 1) out.push(`page scrolls sideways: ${de.scrollWidth} > ${vw}`);
    const scroller = (e: Element): boolean => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
    for (const e of document.querySelectorAll<HTMLElement>(`${sel} button, ${sel} [data-zone], ${sel} .card, ${sel} h1, ${sel} h2`)) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue; // hidden
      const name = `${e.tagName.toLowerCase()}.${e.className} "${(e.textContent ?? '').slice(0, 24)}"`;
      if (r.left < -0.5 || r.right > vw + 0.5) out.push(`${name} is cut off sideways (${Math.round(r.left)}..${Math.round(r.right)} of ${vw})`);
      if (!scroller(e) && (r.top < -0.5 || r.bottom > vh + 0.5)) out.push(`${name} is cut off vertically (${Math.round(r.top)}..${Math.round(r.bottom)} of ${vh})`);
      if (e.tagName === 'BUTTON' && (r.width < 40 || r.height < 24)) out.push(`${name} is too small to tap (${Math.round(r.width)}x${Math.round(r.height)})`);
      if (e.tagName === 'BUTTON' && e.scrollHeight > e.clientHeight + 2) out.push(`${name} clips its text vertically`);
    }
    return out;
  }, scope);
  expect(problems).toEqual([]);
}
