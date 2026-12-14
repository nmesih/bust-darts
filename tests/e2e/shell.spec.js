import { test, expect } from '@playwright/test';
import { seedLoggedIn, PLAYERS, ALI, BERK, pickInto } from './helpers.js';

const rec = {
  id: '22222222-2222-4222-8222-222222222222', played_at: '2026-12-14T10:00:00.000Z', start_score: 301,
  teams: [{ name: 'A', players: [] }, { name: 'B', players: [] }], winner_team: 0,
  created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null, turns: [],
};

test('tabs switch and status shows pending', async ({ page, context }) => {
  await seedLoggedIn(page);
  await page.goto('/?store=memory');
  const tabs = page.locator('#tabs');
  await expect(tabs).toBeVisible();
  await expect(page.locator('[data-start="301"]')).toBeVisible();

  for (const name of ['Tablo', 'Turnuva', 'Ben']) {
    await tabs.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('#view')).toContainText('Yakında');
    await expect(tabs.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  }
  await tabs.getByRole('button', { name: 'Oyna', exact: true }).click();
  await expect(page.locator('#go')).toBeVisible();

  await expect(page.locator('#status')).toBeHidden();
  await page.evaluate(r => window.__bust.sync.finishMatch(r), rec);
  await expect(page.locator('#status')).toHaveText('1 maç gönderilmeyi bekliyor');

  await context.setOffline(true);
  await expect(page.locator('#status')).toContainText('Çevrimdışı');
  await context.setOffline(false);
  await expect(page.locator('#status')).not.toContainText('Çevrimdışı');
});

test('tab bar and status hide during a match', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  await expect(page.locator('#tabs')).toBeVisible();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('#tabs')).toBeHidden();
  await expect(page.locator('#status')).toBeHidden();
});

test('no session shows the auth screen; reset=1 clears bust keys and the url', async ({ page }) => {
  await page.goto('/?store=memory');
  await expect(page.locator('#app')).toContainText('Giriş');
  await page.evaluate(() => localStorage.setItem('bust.x', '1'));
  await page.goto('/?store=memory&reset=1');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('bust.x'))).toBeNull();
  await expect.poll(() => page.url()).toMatch(/\?store=memory$/);
});
