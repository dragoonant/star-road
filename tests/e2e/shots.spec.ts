// Screenshots for the status reports (rule 41). Run with: SHOTS=1 npx playwright test shots
import { test } from '@playwright/test';
import { open, startBattle } from './helpers';

test.skip(!process.env['SHOTS'], 'set SHOTS=1 to write screenshots');
for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1280, 800]] as const) {
  test(`screenshots ${name}`, async ({ page }) => {
    await open(page, { width, height });
    await page.evaluate(() => (window as any).__starroad.newProfile(11));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `docs/status/camp-${name}.png` });
    for (const v of ['road', 'party', 'reliquary', 'pilgrims', 'gaze']) { await page.evaluate((x) => (window as any).__starroad.camp(x), v); await page.waitForTimeout(250); await page.screenshot({ path: `docs/status/${v}-${name}.png` }); }
    await page.locator('[data-do="draw:10"]').click(); await page.waitForTimeout(1300);
    await page.screenshot({ path: `docs/status/draw-${name}.png` });
    await startBattle(page, 'quest-jackals', 14);
    await page.locator('.card').first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `docs/status/battle-${name}.png` });
    await startBattle(page, 'raid-vhal', 20);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `docs/status/raid-${name}.png` });
  });
}
