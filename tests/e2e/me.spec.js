import { test, expect } from '@playwright/test';
import { seedLoggedIn, seedMemory, loginAs, USER, ALI, BERK, CEM } from './helpers.js';

const ME = { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', name: 'test_Mesih', emoji: '🐼', color: '#4b8ff0', user_id: USER.id, created_by: null, deleted_at: null };
const OTHER = { id: '22222222-2222-4222-8222-222222222299', username: 'test_diger', password: 'sifre123', is_admin: false };

let n = 0;
const match = (a, b, winner = 0) => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`, played_at: new Date(Date.now() - n * 60000).toISOString(), start_score: 301,
  teams: [{ name: a.name, players: [a.id] }, { name: b.name, players: [b.id] }], winner_team: winner,
  created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null,
  turns: [{ seq: 0, team: 0, player_id: a.id, round: 1, score: 60, bust: false, finish: false }],
});
const openMe = async page => {
  await page.goto('/?store=memory');
  await page.locator('#tabs').getByRole('button', { name: 'Ben', exact: true }).click();
};
const tab = (page, name) => page.locator('#tabs').getByRole('button', { name, exact: true }).click();

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1')); });

test('me shows own card with avatar and avatar change updates it', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME] });
  await openMe(page);
  await expect(page.locator('.pcard .phead')).toContainText('test_Mesih');
  await expect(page.locator('.pcard .avatar').first()).toHaveText('🐼');
  await page.locator('#me-av [data-emoji="🦊"]').click();
  await expect(page.locator('.pcard .avatar').first()).toHaveText('🦊');
});

test('rename to existing name shows error', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME, ALI] });
  await openMe(page);
  await page.locator('#me-name').fill('test_ali');
  await page.locator('#me-name-ok').click();
  await expect(page.locator('#me-name-err')).toHaveText('Bu isimde bir oyuncu var, başka bir isim yaz');
  await page.locator('#me-name').fill('test_Yeni');
  await page.locator('#me-name-ok').click();
  await expect(page.locator('.pcard .phead h2')).toHaveText('test_Yeni');
});

test('backup downloads json with matches', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME, ALI], matches: [match(ME, ALI)] });
  await openMe(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#me-backup').click()]);
  expect(dl.suggestedFilename()).toMatch(/^bust-yedek-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8'));
  expect(data.matches).toHaveLength(1);
  expect(data.players.map(p => p.name)).toContain('test_Ali');
  expect(data.exported_at).toBeTruthy();
});

test('admin section hidden for non admin', async ({ page }) => {
  await seedMemory(page, { users: [USER, OTHER], players: [{ ...ME, user_id: OTHER.id }] });
  await loginAs(page, OTHER.id);
  await openMe(page);
  await expect(page.locator('#me-backup')).toBeVisible();
  await expect(page.locator('#me-admin')).toHaveCount(0);
});

test('admin merges players and table updates', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME, ALI, BERK, CEM], matches: [match(ALI, CEM), match(BERK, CEM)] });
  await openMe(page);
  await page.locator('#ad-keep').click();
  await page.locator('#sheet [data-pick="' + ALI.id + '"]').click();
  await page.locator('#ad-drop').click();
  await expect(page.locator('#sheet [data-pick="' + ALI.id + '"]')).toBeDisabled();
  await page.locator('#sheet [data-pick="' + BERK.id + '"]').click();
  await page.locator('#ad-merge').click();
  await page.locator('#mbs').getByRole('button', { name: 'Birleştir' }).click();
  await tab(page, 'Tablo');
  const names = await page.locator('.lrow .nm').allTextContents();
  expect(names).toContain('test_Ali');
  expect(names).not.toContain('test_Berk');
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  await expect(page.locator('.pcard .stats')).toContainText('2');
});

test('admin deletes player without matches, blocked with matches', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME, ALI, BERK], matches: [match(ALI, ME)] });
  await openMe(page);
  await page.locator('#ad-del').click();
  await page.locator('#sheet [data-pick="' + ALI.id + '"]').click();
  await page.locator('#mbs').getByRole('button', { name: 'Sil' }).click();
  await expect(page.locator('#ad-del-msg')).toHaveText('Maçı olan oyuncu silinemez');
  await page.locator('#ad-del').click();
  await page.locator('#sheet [data-pick="' + BERK.id + '"]').click();
  await page.locator('#mbs').getByRole('button', { name: 'Sil' }).click();
  await page.locator('#ad-del').click();
  await expect(page.locator('#sheet [data-pick="' + BERK.id + '"]')).toHaveCount(0);
});

test('invite link uses current path', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME] });
  await openMe(page);
  await page.locator('#ad-code').fill('ab');
  await page.locator('#ad-code-ok').click();
  await expect(page.locator('#ad-code-msg')).toContainText('4-32');
  await expect(page.locator('#ad-link')).toBeHidden();
  await page.locator('#ad-code').fill('YENI-kod1');
  await page.locator('#ad-code-ok').click();
  const link = page.locator('#ad-link-t');
  await expect(link).toBeVisible();
  const expected = await page.evaluate(() => location.origin + location.pathname + '#davet=YENI-kod1');
  await expect(link).toHaveValue(expected);
  await expect(page.locator('#ad-copy')).toBeVisible();
});

test('admin resets password', async ({ page }) => {
  await seedMemory(page, { users: [USER, OTHER], players: [ME] });
  await loginAs(page, USER.id);
  await openMe(page);
  await page.locator('#ad-user').fill('test_diger');
  await page.locator('#ad-pass').fill('abc');
  await page.locator('#ad-reset').click();
  await expect(page.locator('#ad-reset-msg')).toContainText('en az 6');
  await page.locator('#ad-pass').fill('yenisifre1');
  await page.locator('#ad-reset').click();
  await expect(page.locator('#ad-reset-msg')).toHaveText('Şifre değişti, kişiye ilet.');
  await page.locator('#ad-user').fill('yok_kimse');
  await page.locator('#ad-pass').fill('yenisifre1');
  await page.locator('#ad-reset').click();
  await expect(page.locator('#ad-reset-msg')).toHaveText('Böyle bir kullanıcı yok');
});

test('sign out warns about pending matches', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME] });
  await openMe(page);
  await page.evaluate(() => window.__bust.sync.finishMatch({
    id: '33333333-3333-4333-8333-333333333333', played_at: '2026-12-14T10:00:00.000Z', start_score: 301,
    teams: [{ name: 'A', players: [] }, { name: 'B', players: [] }], winner_team: 0,
    created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null, turns: [],
  }));
  await page.locator('#me-out').click();
  await expect(page.locator('#mp')).toHaveText('Gönderilmemiş 1 maç var. Bu telefonda bekler, aynı hesapla tekrar girince gönderilir.');
  await page.locator('#mbs').getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.locator('#me-out')).toBeVisible();
  await page.locator('#me-out').click();
  await page.locator('#mbs').getByRole('button', { name: 'Yine de çık' }).click();
  await expect(page.locator('#au-submit')).toBeVisible();
});

test('sign out clears the running game and setup but keeps the queue, tagged with the user (Q7)', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME] });
  await openMe(page);
  await page.evaluate(() => {
    window.__bust.sync.finishMatch({
      id: '44444444-4444-4444-8444-444444444444', played_at: '2026-12-14T10:00:00.000Z', start_score: 301,
      teams: [{ name: 'A', players: [] }, { name: 'B', players: [] }], winner_team: 0,
      created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null, turns: [],
    });
    localStorage.setItem('bust.game', '{"screen":"game"}');
    localStorage.setItem('bust.setup', '{"start":301}');
  });
  await page.locator('#me-out').click();
  await page.locator('#mbs').getByRole('button', { name: 'Yine de çık' }).click();
  await expect(page.locator('#au-submit')).toBeVisible();
  const st = await page.evaluate(() => ({
    game: localStorage.getItem('bust.game'), setup: localStorage.getItem('bust.setup'),
    queue: JSON.parse(localStorage.getItem('bust.queue')),
  }));
  expect(st.game).toBeNull();
  expect(st.setup).toBeNull();
  expect(st.queue).toHaveLength(1);
  expect(st.queue[0].userId).toBeTruthy();
});

test('sign out without pending goes to auth', async ({ page }) => {
  await seedLoggedIn(page, { players: [ME] });
  await openMe(page);
  await page.locator('#me-out').click();
  await expect(page.locator('#au-submit')).toBeVisible();
});

test('user without player can create one', async ({ page }) => {
  await seedLoggedIn(page, { players: [] });
  await openMe(page);
  await page.locator('#me-create').click();
  await page.locator('#av-done').click();
  await tab(page, 'Ben');
  await expect(page.locator('.pcard .phead')).toContainText('mesih');
  await expect(page.locator('.pcard .avatar').first()).not.toBeEmpty();
});
