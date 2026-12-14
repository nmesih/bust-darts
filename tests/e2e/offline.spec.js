import { test, expect } from '@playwright/test';
import { seedLoggedIn, PLAYERS, ALI, BERK, pickInto } from './helpers.js';

test.use({ serviceWorkers: 'allow' });

test('app shell works offline after first load', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1'));
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-start="201"]')).toBeVisible();

  await page.locator('[data-start="201"]').click();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
  await expect(page.locator('#entry')).toBeVisible();
  for (const d of '60') await page.locator(`[data-k="${d}"]`).click();
  await page.locator('[data-k="ok"]').click();
  await expect(page.locator('.tc .rem').first()).toHaveText('141');
});
