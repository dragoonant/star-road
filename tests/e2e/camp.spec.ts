import { expect, test, type Page } from '@playwright/test';
import { expectClean, open, VIEWPORTS } from './helpers';

const hook = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const g = window.__starroad; return ${f}; })()`) as Promise<T>;
/** A mid-game profile: every pilgrim, spare weapons, every chapter cleared, tasks dealt, a Guiding Star ready. */
const rich = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const g = (window as any).__starroad; g.newProfile(5);
    const p = JSON.parse(JSON.stringify(g.profile()));
    for (const u of ['ishara', 'dob', 'maelis', 'junia', 'oren', 'kestrel', 'aurelle', 'vesk', 'corvane', 'pell', 'hesper', 'tamsin']) p.pilgrims[u] = { level: 12, xp: 40, uncap: 1, stars: 2 };
    const ids = ['w-ember-ssr', 'w-ember-ssr', 'w-tide-sr', 'w-stone-r', 'w-gale-ssr', 'w-dawn-sr', 'w-dusk-r', 'w-dusk-ssr', 'w-gale-r', 'w-tide-ssr', 'w-stone-sr', 'w-ember-r', 'w-dawn-ssr', 'w-gale-sr'];
    p.weapons = ids.map((id, i) => ({ uid: i + 1, id, level: 3, uncap: 0 })); p.nextWeaponUid = ids.length + 1;
    p.reliquary = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    p.constellations = ['archer', 'forge', 'shieldbearer', 'cupbearer', 'weaver', 'heron'];
    p.parties = [{ members: ['ishara', 'maelis', 'oren', 'kestrel', 'aurelle', 'vesk'], main: 'forge', subs: ['cupbearer', 'archer'] }, { members: ['junia', 'dob', 'corvane', 'pell'], main: 'shieldbearer', subs: [] }, { members: ['hesper', 'tamsin'], main: 'weaver', subs: [] }];
    for (const c of ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8']) p.clears[c] = 2;
    p.stardust = 123456; p.glass = 9876; p.leagues = 42; p.guiding = { 'bn-meridian': 150 };
    p.tasks = [{ kind: 'zeniths', goal: 10, text: 'Fire 10 Zeniths', progress: 4, done: false }, { kind: 'wins', goal: 2, text: 'Win 2 battles', progress: 2, done: true }, { kind: 'draws', goal: 1, text: 'Go Stargazing once', progress: 0, done: false }];
    g.setProfile(p);
  });
};
const VIEWS = ['camp', 'road', 'board', 'sky', 'gaze', 'party', 'reliquary', 'pilgrims'];

for (const vp of VIEWPORTS) {
  test(`UIX-2 every camp screen is clean at ${vp.width}x${vp.height}, with a new journey and with a full one`, async ({ page }) => {
    await open(page, vp);
    for (const full of [false, true]) {
      if (full) await rich(page); else await hook(page, 'g.newProfile(3)');
      for (const v of VIEWS) {
        await hook(page, `g.camp('${v}')`);
        await expect(page.locator(`.camp-body[data-view="${v}"]`)).toBeVisible();
        await expectClean(page);
        const clipped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.camp b, .camp h1, .camp h2')].filter((e) => e.getBoundingClientRect().width > 0 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => e.textContent));
        expect(clipped, `${v} clipped text`).toEqual([]);
      }
    }
  });
  test(`UIX-4 Stargazing at ${vp.width}x${vp.height}: banner, rates, cost, Guiding Star, and ten results with rarity and New`, async ({ page }) => {
    await open(page, vp);
    await hook(page, 'g.newProfile(3)');
    await hook(page, "g.camp('gaze')");
    await expect(page.locator('.banner h2')).toHaveText('Embers of the Meridian');
    await expect(page.locator('.featured .item')).toHaveCount(3);
    await expect(page.locator('.banner .dim')).toContainText('SSR 3% · SR 15% · R 82%');
    await expect(page.locator('[data-do="draw:10"]')).toContainText('3,000 Stardust');
    await page.locator('[data-do="draw:10"]').click();
    await expect(page.locator('.pulls .pull')).toHaveCount(10);
    expect(await page.locator('.pulls .r-SR, .pulls .r-SSR').count()).toBeGreaterThan(0); // GAZ-3 on screen
    await page.waitForTimeout(1200);
    await expectClean(page);
    await page.locator('[data-do="close"]').click();
    await expect(page.locator('.overlay')).toHaveCount(0);
    await expect(page.locator('.box .dim').last()).toContainText('10 of 150 draws');
    await expect(page.locator('[data-do="draw:1"]')).toBeDisabled(); // 3000 spent, unless a duplicate constellation paid some back
    await rich(page); await hook(page, "g.camp('gaze')");
    await page.locator('[data-do="claim:ishara"]').click();
    await expect(page.locator('.pulls .pull')).toHaveCount(1);
    await expectClean(page);
  });
}

test('UIX-1 the hub leads to every screen and back', async ({ page }) => {
  await open(page, VIEWPORTS[0]!);
  await hook(page, 'g.newProfile(3)');
  for (const v of VIEWS.slice(1)) {
    await page.locator(`[data-do="go:${v}"]`).click();
    expect(await hook(page, 'g.view()')).toBe(v);
    await page.locator('.btn.back').click();
    expect(await hook(page, 'g.view()')).toBe('camp');
  }
  await expect(page.locator('.tasks')).toContainText('first tasks after three leagues');
});

test('UIX-3 a chapter started from the Road returns to the camp with what was gained, and opens the next chapter', async ({ page }) => {
  await open(page, VIEWPORTS[0]!);
  await hook(page, 'g.newProfile(3)');
  await hook(page, "g.camp('road')");
  await expect(page.locator('.btn.node')).toHaveCount(8);
  await expect(page.locator('[data-node="ch2"]')).toBeDisabled();
  await page.locator('[data-node="ch1"]').click();
  await page.waitForSelector('.battle');
  expect(await hook(page, 'g.state().parties[0].members.map((m) => m.uid)')).toEqual(['dob', 'tamsin', 'hesper', 'maelis', 'pell']);
  await hook(page, "g.end('victory')");
  await page.locator('[data-act="quit"]').click();
  await expect(page.locator('.panel.gains h2')).toHaveText('Glass on the Road: cleared');
  await expect(page.locator('.panel.gains')).toContainText('Stardust (first clear)');
  await expect(page.locator('.panel.gains')).toContainText('+1,500');
  await expect(page.locator('.panel.gains')).toContainText('Level 1 → 3');
  await expectClean(page);
  await page.locator('[data-do="close"]').click();
  await expect(page.locator('[data-coin="dust"] b')).toHaveText('4,500');
  await expect(page.locator('[data-coin="league"] b')).toHaveText('1');
  await hook(page, "g.camp('road')");
  await expect(page.locator('[data-node="ch2"]')).toBeEnabled();
  await page.reload(); await page.waitForFunction(() => !!(window as any).__starroad); // PRF-1: the journey is saved
  await expect(page.locator('[data-coin="dust"] b')).toHaveText('4,500');
  await expect(page.locator('.continue')).toHaveCount(0);
});

test('UIX-3 a defeat pays a share of experience and nothing else', async ({ page }) => {
  await open(page, VIEWPORTS[3]!);
  await hook(page, 'g.newProfile(3)');
  await hook(page, "g.startNode('ch1', 2)");
  await hook(page, "g.end('defeat')");
  await page.locator('[data-act="quit"]').click();
  await expect(page.locator('.panel.gains h2')).toContainText('the lamps went out');
  await expect(page.locator('.panel.gains')).toContainText('+75');
  await page.locator('[data-do="close"]').click();
  await expect(page.locator('[data-coin="dust"] b')).toHaveText('3,000');
});

test('BLD-1 REL-1 on screen: the party builder moves a pilgrim, refuses a doubled one, and the Reliquary equips, levels and merges', async ({ page }) => {
  await open(page, VIEWPORTS[0]!);
  await rich(page);
  await hook(page, "g.camp('party')");
  await page.locator('[data-do="ptab:2"]').click();
  await page.locator('[data-unit="ishara"]').click(); // ishara is in party 1
  await expect(page.locator('.note')).toContainText('already in party 1');
  await page.locator('[data-unit="tamsin"]').click();
  expect(await hook(page, 'g.profile().parties[2].members')).toEqual(['hesper']);
  await page.locator('[data-unit="tamsin"]').click();
  expect(await hook(page, 'g.profile().parties[2].members')).toEqual(['hesper', 'tamsin']);
  await page.locator('[data-do="autofill"]').click();
  expect(await hook<number[]>(page, 'g.profile().parties.map((q) => q.members.length)')).toEqual([6, 4, 2]);
  await hook(page, "g.camp('reliquary')");
  await page.locator('[data-slot="0"]').click();
  await page.locator('[data-do^="wlevel"]').click();
  expect(await hook(page, 'g.profile().weapons[0].level')).toBe(4);
  expect(await hook(page, 'g.profile().glass')).toBe(9876 - 30);
  await page.locator('[data-do^="wmerge"]').click(); // the second Meridian Brand
  expect(await hook(page, 'g.profile().weapons.length')).toBe(13);
  await page.locator('[data-do="unequip"]').click();
  expect(await hook(page, 'g.profile().reliquary[0]')).toBeNull();
  await page.locator('.relics [data-do^="equip"]').first().click();
  expect(await hook(page, 'g.profile().reliquary[0]')).not.toBeNull();
  await hook(page, "g.camp('pilgrims')");
  await page.locator('[data-unit="vesk"]').click();
  await page.locator('[data-do="uncap:vesk"]').click();
  expect(await hook(page, 'g.profile().pilgrims.vesk')).toMatchObject({ uncap: 2, stars: 0 });
  await expect(page.locator('.sheet-p')).toContainText('Gloaming');
  await expect(page.locator('.sheet-p .keyrow').nth(3)).toContainText('Ready'); // UNC-2: the fourth skill is open
});

test('SKL-6 on screen: a pilgrim at uncap 2 has a fourth skill button in battle; others have three', async ({ page }) => {
  await open(page, VIEWPORTS[3]!);
  await rich(page);
  await page.evaluate(() => { const g = (window as any).__starroad; const p = JSON.parse(JSON.stringify(g.profile())); p.pilgrims.ishara.uncap = 2; g.setProfile(p); });
  await hook(page, "g.startNode('ch1', 2)");
  await page.keyboard.press('1');
  await expect(page.locator('.btn.skill:visible')).toHaveCount(4);
  await expect(page.locator('.btn.skill:visible').nth(3)).toContainText('Pyre Dance');
  await expectClean(page);
  await page.keyboard.press('2');
  await expect(page.locator('.btn.skill:visible')).toHaveCount(3);
});
