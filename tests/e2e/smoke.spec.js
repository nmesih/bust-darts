import { test, expect } from '@playwright/test';
import { seedLoggedIn, PLAYERS, ALI, BERK, pickInto } from './helpers.js';

const enter = async (page, digits) => {
  for (const d of digits) await page.locator(`[data-k="${d}"]`).click();
};

test('legacy flow still works', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1'));
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  await page.locator('[data-start="201"]').click();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();

  // A 180 -> 21 left, B 180 -> 21 left
  await enter(page, '180');
  await page.locator('[data-k="ok"]').click();
  await enter(page, '180');
  await page.locator('[data-k="ok"]').click();
  await expect(page.locator('.tc .rem').first()).toHaveText('21');

  // A types 180 again: preview says bust
  await enter(page, '180');
  await expect(page.locator('#pre')).toContainText('Bust olur');

  // clear and finish with exactly 21
  for (let i = 0; i < 3; i++) await page.locator('[data-k="del"]').click();
  await enter(page, '21');
  await expect(page.locator('#pre')).toContainText('Bitiriyor!');
  await page.locator('[data-k="ok"]').click();
  await expect(page.locator('.win .wl')).toHaveText('Kazanan');

  // undo the last turn returns to the match screen
  await page.locator('#undo').click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('.tc .rem').first()).toHaveText('21');

  // reload keeps the match
  await page.reload();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('.tc .rem').first()).toHaveText('21');
});
