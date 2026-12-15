import { test, expect } from '@playwright/test';
import { seedLoggedIn, PLAYERS, ALI, BERK, CEM, DENIZ } from './helpers.js';

const DAY = 86400000;
let n = 0;
const id = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`;
// turns: ilk oyuncuya (t0 takimi) verilen skorlar
function match(ago, a, b, winner, scores = [60]) {
  const mid = id();
  return {
    id: mid, played_at: new Date(Date.now() - ago * DAY).toISOString(), start_score: 301,
    teams: [{ name: a.name, players: [a.id] }, { name: b.name, players: [b.id] }], winner_team: winner,
    created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null,
    turns: scores.map((s, i) => ({ seq: i, team: 0, player_id: a.id, round: i + 1, score: s, bust: false, finish: false })),
  };
}
const openTable = async page => { await page.goto('/?store=memory'); await page.locator('#tabs').getByRole('button', { name: 'Tablo', exact: true }).click(); };
const names = page => page.locator('.lrow .nm').allTextContents();

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1')); });

test('leaderboard ranks by win pct with 3 match threshold', async ({ page }) => {
  // Ali 3 mac 2 G (%67, ort 50,0), Berk 3 mac 1 G (%33), Cem 2 mac 2 G -> esik altinda
  const ms = [
    match(0, ALI, BERK, 0, [40, 60]), match(0.1, ALI, BERK, 0, [50, 50]), match(0.2, ALI, BERK, 1, [30, 70]),
    match(0.3, CEM, DENIZ, 0, [10]), match(0.4, CEM, DENIZ, 0, [10]),
  ];
  await seedLoggedIn(page, { players: PLAYERS, matches: ms });
  await openTable(page);
  const rows = page.locator('.lrow');
  await expect(rows).toHaveCount(4);
  expect(await names(page)).toEqual(['test_Ali', 'test_Berk', 'test_Cem', 'test_Deniz']);
  const ali = rows.nth(0);
  await expect(ali).toContainText('%67');
  await expect(ali).toContainText('50,0');
  await expect(page.locator('.lsec')).toHaveText('Az maç oynayanlar');
  // Cem esik altinda: ayri bolumde (basliktan sonra)
  await expect(page.locator('.lsec ~ .lrow').first()).toContainText('test_Cem');
});

test('month filter excludes last month', async ({ page }) => {
  const ms = [match(0, ALI, BERK, 0), match(40, CEM, DENIZ, 0)];
  await seedLoggedIn(page, { players: PLAYERS, matches: ms });
  await openTable(page);
  await expect(page.locator('.lrow .nm')).toHaveText(['test_Ali', 'test_Berk']);
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  expect((await names(page)).sort()).toEqual(['test_Ali', 'test_Berk', 'test_Cem', 'test_Deniz']);
});

test('empty month offers all time', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS, matches: [match(40, CEM, DENIZ, 0)] });
  await openTable(page);
  await expect(page.locator('.lempty')).toContainText('Bu ay henüz maç yok');
  await page.locator('.lempty').getByRole('button', { name: 'Tüm zamanlar' }).click();
  await expect(page.locator('.lrow')).toHaveCount(2);
});

test('card shows stats and delete removes match from table', async ({ page }) => {
  const m1 = match(0, ALI, BERK, 0, [100, 140]);
  const m2 = match(0.1, ALI, BERK, 1, [20]);
  await seedLoggedIn(page, { players: PLAYERS, matches: [m1, m2] });
  await openTable(page);
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  const card = page.locator('.pcard');
  await expect(card).toContainText('test_Ali');
  await expect(card.locator('.st', { hasText: 'Galibiyet %' })).toContainText('%50');
  await expect(card.locator('.st', { hasText: 'Ortalama' })).toContainText('86,7');
  await expect(card.locator('.st', { hasText: '140+' })).toContainText('1');
  await expect(card.locator('.mrow')).toHaveCount(2);
  await card.locator('.del').first().click();
  await page.locator('#modal').getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(card.locator('.mrow')).toHaveCount(1);
  await card.getByRole('button', { name: /Tablo/ }).click();
  await expect(page.locator('.lrow', { hasText: 'test_Ali' })).toContainText('1');
  await expect(page.locator('.lrow', { hasText: 'test_Ali' })).toContainText('%0');
});

test('card works for a player with no matches', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS, matches: [] });
  await page.goto('/?store=memory');
  await page.waitForFunction(() => window.__bust);
  await page.locator('#tabs').getByRole('button', { name: 'Tablo', exact: true }).click();
  await page.evaluate(async id => {
    const { renderPlayerCard } = await import('./js/ui/table.js');
    const v = document.querySelector('#view');
    const b = window.__bust;
    renderPlayerCard(v, { sync: b.sync, store: b.store, modal() {} }, id);
  }, DENIZ.id);
  await expect(page.locator('.pcard')).toContainText('Henüz maç yok');
});

test('delete refused because another tournament is running shows its own message (Q5)', async ({ page }) => {
  const m1 = match(0, ALI, BERK, 0, [100]);
  await seedLoggedIn(page, { players: PLAYERS, matches: [m1] });
  await openTable(page);
  await page.waitForFunction(() => window.__bust);
  await page.evaluate(() => {
    window.__bust.store.deleteMatch = async () => { const e = new Error('conflict'); e.name = 'StoreError'; e.code = 'conflict'; e.reason = 'tournament_busy'; throw e; };
  });
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  await page.locator('.pcard .del').first().click();
  await page.locator('#modal').getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(page.locator('#modal')).toContainText('Bu maçın turnuvası bitti ve şu an başka bir turnuva sürüyor, önce o turnuvayı bitir ya da iptal et.');
});

test('Q9: a match still waiting in the queue can be deleted from the card without a server call', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS, matches: [] });
  await openTable(page);
  await page.waitForFunction(() => window.__bust);
  const m = match(0, ALI, BERK, 0, [100]);
  await page.evaluate(r => {
    const b = window.__bust;
    window.__deleteCalls = 0;
    b.store.saveMatch = async () => { const e = new Error('offline'); e.name = 'StoreError'; e.code = 'offline'; throw e; };
    b.store.deleteMatch = async () => { window.__deleteCalls++; };
    b.sync.finishMatch(r);
  }, m);
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  await expect(page.locator('.pcard .mrow')).toHaveCount(1);
  await page.locator('.pcard .del').first().click();
  await page.locator('#modal').getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(page.locator('.pcard .mrow')).toHaveCount(0);
  expect(await page.evaluate(() => window.__deleteCalls)).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bust.queue')).length)).toBe(0);
});

test('Q13: a long player name does not push the edit button off a 320 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const LONG = { ...ALI, name: 'W'.repeat(20) };
  await seedLoggedIn(page, { players: [LONG, BERK], matches: [match(0, LONG, BERK, 0, [100])] });
  await openTable(page);
  await page.locator('.lrow').first().click();
  const btn = page.locator('.pcard [data-edit]');
  await expect(btn).toBeVisible();
  const box = await btn.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.width).toBeGreaterThan(40);
  const h2 = await page.locator('.pcard h2').evaluate(e => e.scrollWidth > e.clientWidth);
  expect(h2).toBe(true); // kisaltildi (ellipsis)
  await page.screenshot({ path: 'test-results/q13-320.png' });
});
