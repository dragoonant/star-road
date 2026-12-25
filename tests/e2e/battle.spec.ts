import { expect, test } from '@playwright/test';
import { expectClean, open, startBattle, VIEWPORTS } from './helpers';

const zones = (page: import('@playwright/test').Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-zone]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset['zone']!, { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }]; })));
const state = (page: import('@playwright/test').Page, f: string) => page.evaluate(`(() => { const s = window.__starroad.state(); return ${f}; })()`);

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}x${vp.height}`, () => {
    test('HUD-3 every zone is at least 56 px on each side, 6 px apart, none overlapping, nothing cut off', async ({ page }) => {
      await open(page, vp);
      await startBattle(page);
      for (const step of ['idle', 'tray', 'constellations'] as const) {
        if (step === 'tray') await page.locator('.card').first().click();
        if (step === 'constellations') await page.locator('[data-act=constellations]').click();
        await page.waitForTimeout(60);
        const z = await zones(page);
        const names = Object.keys(z);
        expect(names).toEqual(expect.arrayContaining(['enemy', 'scene', 'party', 'tray', 'cmd']));
        for (const n of names) { expect(z[n]!.w, `${step} ${n} width`).toBeGreaterThanOrEqual(56); expect(z[n]!.h, `${step} ${n} height`).toBeGreaterThanOrEqual(56); }
        for (const a of names) for (const b of names) if (a < b) {
          const A = z[a]!, B = z[b]!;
          const gapX = Math.max(B.x - A.r, A.x - B.r), gapY = Math.max(B.y - A.b, A.y - B.b);
          expect(Math.max(gapX, gapY), `${step}: ${a} and ${b}`).toBeGreaterThanOrEqual(5.5);
        }
        await expectClean(page);
      }
    });
    test('HUD-1 HUD-2 portrait stacks the zones top to bottom; landscape gives the scene the full width with party left of tray and commands', async ({ page }) => {
      await open(page, vp);
      await startBattle(page);
      const z = await zones(page);
      if (vp.height > vp.width) {
        const order = ['enemy', 'scene', 'party', 'tray', 'cmd'].map((n) => z[n]!.y);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        expect(z['scene']!.w).toBeGreaterThan(vp.width - 20);
      } else {
        for (const n of ['party', 'tray', 'cmd']) expect(z[n]!.y).toBeGreaterThanOrEqual(z['scene']!.b - 1);
        for (const n of ['tray', 'cmd']) expect(z[n]!.x).toBeGreaterThanOrEqual(z['party']!.r);
        expect(z['scene']!.w).toBeGreaterThan(Math.min(vp.width, 1500) - 20);
        expect(z['scene']!.h).toBeGreaterThanOrEqual(120);
      }
      const card = page.locator('.card').first();
      await expect(card.locator('.cname')).toHaveText('Ishara');
      await expect(card.locator('.bar.hp .bartext')).toHaveText(/^\d+$/);
      await expect(page.locator('.enemy-plate').first().locator('.ename')).toHaveText('Glass Jackal');
    });
  });
}

test.describe('battle controls', () => {
  test.beforeEach(async ({ page }) => { await open(page, { width: 390, height: 844 }); await startBattle(page); });

  test('HUD-4 tap a card to open its tray and start Focus; tap a skill to command it; tap the Zenith bar to hold; tap an enemy to target', async ({ page }) => {
    expect(await page.evaluate(() => (window as any).__starroad.focus())).toBe(false);
    await page.locator('.card').first().click();
    await expect(page.locator('.btn.skill').first()).toBeVisible();
    await expect(page.locator('.btn.skill b').first()).toHaveText('Kindle');
    expect(await page.evaluate(() => (window as any).__starroad.focus())).toBe(true); // TIME-2
    await page.locator('.btn.skill').first().click();
    await page.evaluate(() => (window as any).__starroad.advance(0.1));
    expect(await state(page, "s.parties[0].members[0].effects.some((e) => e.kind === 'atkUp' && !e.permanent)")).toBe(true);
    await page.locator('.card .zen').nth(1).click();
    await page.evaluate(() => (window as any).__starroad.advance(0.1));
    expect(await state(page, 's.parties[0].members.slice(0, 4).map((m) => m.hold)')).toEqual([false, true, false, false]);
    await expect(page.locator('.btn.skill').first()).toBeVisible(); // the hold tap did not change the selection
    await page.locator('.enemy-plate').nth(1).click();
    await page.evaluate(() => (window as any).__starroad.advance(0.1));
    expect(await state(page, 's.parties[0].target')).toBe(1);
    await page.locator('[data-act=close]').click();
    expect(await page.evaluate(() => (window as any).__starroad.focus())).toBe(false);
  });

  test('HUD-5 keyboard: digits select, Q W E use skills, Space releases, H holds all, Tab targets, pause shows both control maps', async ({ page }) => {
    await page.keyboard.press('1');
    await expect(page.locator('.card').first()).toHaveClass(/selected/);
    await page.keyboard.press('q');
    await page.keyboard.press('h');
    await page.keyboard.press('Tab');
    await page.evaluate(() => (window as any).__starroad.advance(0.1));
    expect(await state(page, "s.log.map((l) => l[2].type)")).toEqual(['useSkill', 'setHold', 'setTarget']);
    expect(await state(page, 's.parties[0].members.slice(0, 4).every((m) => m.hold)')).toBe(true);
    await page.evaluate(() => { const g = (window as any).__starroad; for (let i = 0; i < 4; i++) g.state().parties[0].members[i].bar = 100; g.advance(5); }); // held members wait with a full bar
    await expect(page.locator('[data-act=release]')).toHaveText('Release 4');
    await page.keyboard.press('Space');
    await page.evaluate(() => (window as any).__starroad.advance(0.2));
    expect(await state(page, 's.parties[0].stats.zeniths')).toBeGreaterThanOrEqual(4);
    await page.keyboard.press('Escape');
    await expect(page.locator('.panel')).toContainText('Keyboard');
    await expect(page.locator('.panel')).toContainText('Gamepad');
    await expect(page.locator('.panel')).toContainText('Release held Zeniths');
    await expectClean(page);
    await page.keyboard.press('p');
    await expect(page.locator('.panel')).toHaveCount(0);
  });

  test('SAV-2 SAV-3 a battle is saved at its start, Continue reopens it after a reload, and a finished battle clears the save', async ({ page }) => {
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('starroad-save')!));
    expect(saved).toMatchObject({ game: 'star-road', version: 1 });
    await page.reload();
    await expect(page.locator('[data-continue]')).toBeVisible();
    await expect(page.locator('.continue')).toContainText('Glass on the Road');
    await expectClean(page);
    await page.locator('[data-continue]').click();
    await expect(page.locator('.battle')).toBeVisible();
    await page.evaluate(() => { const g = (window as any).__starroad; g.pause(true); g.advance(300); });
    await expect(page.locator('.panel.result')).toBeVisible();
    await expectClean(page);
    expect(await page.evaluate(() => localStorage.getItem('starroad-save'))).toBeNull();
    await page.locator('.panel.result [data-act=quit]').click();
    await expect(page.locator('.camp-head h1')).toHaveText('The Camp');
    await page.evaluate(() => localStorage.setItem('starroad-save', '{"game":"other"}'));
    await page.reload();
    await expect(page.locator('.continue')).toContainText('another game');
    await page.locator('[data-discard]').click();
    await expect(page.locator('.continue')).toHaveCount(0);
  });
});

for (const vp of VIEWPORTS) {
  test(`UIX-1 the camp hub is clean at ${vp.width}x${vp.height}`, async ({ page }) => {
    await open(page, vp);
    await expect(page.locator('.btn.tile')).toHaveCount(7);
    await expect(page.locator('[data-coin="dust"] b')).toHaveText('3,000');
    await expectClean(page);
  });
}

for (const vp of VIEWPORTS) {
  test(`HUD-6 raid at ${vp.width}x${vp.height}: party plates show HP, held Zeniths and orders; tapping one opens its behavior sheet`, async ({ page }) => {
    await open(page, vp);
    await startBattle(page, 'raid-vhal', 6);
    await expect(page.locator('.plate')).toHaveCount(3);
    await expect(page.locator('.plate').first()).toContainText('You');
    await expect(page.locator('.plate').nth(1)).toContainText(/Party 2 · \d held · chain/);
    await expectClean(page);
    await page.locator('.plate').nth(1).click();
    await expect(page.locator('.sheet.behavior')).toContainText('Party 2 orders');
    await expectClean(page);
    const z = await zones(page);
    for (const a of Object.keys(z)) for (const b of Object.keys(z)) if (a < b) {
      const A = z[a]!, B = z[b]!;
      expect(Math.max(Math.max(B.x - A.r, A.x - B.r), Math.max(B.y - A.b, A.y - B.b)), `${a} and ${b}`).toBeGreaterThanOrEqual(5.5);
    }
    await page.locator('[data-behavior]', { hasText: 'Zenith: at once' }).click();
    await page.evaluate(() => (window as any).__starroad.advance(0.1));
    expect(await state(page, 's.parties[1].behavior.zenith')).toBe('asap');
    await expect(page.locator('.plate').nth(1)).toContainText('asap');
    // summoned enemies get plates (ENM-4)
    await page.evaluate(() => { const g = (window as any).__starroad; g.state().enemies[0].hp = Math.floor(g.state().enemies[0].maxHp * 0.6); g.advance(3); });
    await expect(page.locator('.enemy-plate')).toHaveCount(3);
    await expectClean(page);
  });
}
