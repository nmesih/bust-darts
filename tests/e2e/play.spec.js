import { test, expect } from '@playwright/test';
import { seedLoggedIn, PLAYERS, ALI, BERK, CEM, DENIZ, pickInto } from './helpers.js';

const noTip = page => page.addInitScript(() => localStorage.setItem('bust.a2hs', '1'));
const mem = page => page.evaluate(() => JSON.parse(localStorage.getItem('bust.mem')));
const enter = async (page, digits) => {
  for (const d of digits) await page.locator(`[data-k="${d}"]`).click();
  await page.locator('[data-k="ok"]').click();
};

async function setup(page) {
  await noTip(page);
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
}

async function startAliVsBerk(page) {
  await page.locator('[data-start="201"]').click();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
}

test('pick players, play, result saved and shows in store', async ({ page }) => {
  await setup(page);
  await startAliVsBerk(page);
  await expect(page.locator('.tc').first().locator('.avatar')).toBeVisible();
  await enter(page, '180');
  await enter(page, '100');
  await enter(page, '21');
  await expect(page.locator('.win .wl')).toHaveText('Kazanan');
  await expect(page.locator('.win .wn')).toHaveText('test_Ali');
  await expect(page.locator('#sv')).toHaveText('Kaydedildi ✓');
  const d = await mem(page);
  expect(d.matches).toHaveLength(1);
  const m = d.matches[0];
  expect(m.start_score).toBe(201);
  expect(m.teams.map(t => t.players)).toEqual([[ALI.id], [BERK.id]]);
  expect(m.teams[0].name).toBe('test_Ali');
  expect(m.winner_team).toBe(0);
  expect(m.turns.at(-1)).toMatchObject({ finish: true, score: 21 });
});

test('player cannot be picked twice', async ({ page }) => {
  await setup(page);
  await pickInto(page, '0-0', ALI);
  // baska takimda devre disi
  await page.locator('[data-slot="1-0"]').click();
  await expect(page.locator(`#sheet [data-pick="${ALI.id}"]`)).toBeDisabled();
  await page.locator('#sheet [data-close]').click();
  // ayni takimda da
  await page.locator('[data-slot="0-1"]').click();
  await expect(page.locator(`#sheet [data-pick="${ALI.id}"]`)).toBeDisabled();
  await expect(page.locator(`#sheet [data-pick="${BERK.id}"]`)).toBeEnabled();
  await page.locator('#sheet [data-close]').click();
  // takimsiz baslatma: ikinci takim bos
  await page.locator('#go').click();
  await expect(page.locator('#hint')).toContainText('en az 1 oyuncu');
  await expect(page.locator('#entry')).toHaveCount(0);
});

test('new player from picker becomes guest with avatar', async ({ page }) => {
  await setup(page);
  await page.locator('[data-slot="0-0"]').click();
  await page.locator('#sheet [data-new]').click();
  await page.locator('#np-name').fill('test_Ekrem');
  await page.locator('#sheet [data-emoji="🐙"]').click();
  await page.locator('#sheet [data-color="#8b6cf0"]').click();
  await page.locator('#np-ok').click();
  await expect(page.locator('[data-slot="0-0"]')).toContainText('test_Ekrem');
  const d = await mem(page);
  const p = d.players.find(x => x.name === 'test_Ekrem');
  expect(p).toMatchObject({ emoji: '🐙', color: '#8b6cf0', user_id: null });
  // ayni isim (harf farki) reddedilir
  await page.locator('[data-slot="0-1"]').click();
  await page.locator('#sheet [data-new]').click();
  await page.locator('#np-name').fill('TEST_ekrem');
  await page.locator('#np-ok').click();
  await expect(page.locator('#np-err')).toHaveText('Bu isimde bir oyuncu var');
});

test('team builder balanced fills setup and reshuffle changes', async ({ page }) => {
  await setup(page);
  await page.locator('#tb').click();
  for (const p of PLAYERS) await page.locator(`#sheet [data-who="${p.id}"]`).click();
  await page.locator('#sheet [data-mode="balanced"]').click();
  await page.locator('#tb-ok').click();
  const filled = async () => (await page.locator('.slot:not(.empty) .nm').allInnerTexts()).map(s => s.trim());
  const first = await filled();
  expect(first.sort()).toEqual(PLAYERS.map(p => p.name).sort());
  await expect(page.locator('#reshuffle')).toBeVisible();
  // rastgele moda gec ve karistirmayi birkac kez dene: dizilim degismeli
  await page.locator('#tb').click();
  await page.locator('#sheet [data-mode="random"]').click();
  await page.locator('#tb-ok').click();
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    await page.locator('#reshuffle').click();
    seen.add((await page.locator('.team').allInnerTexts()).join('|'));
  }
  expect(seen.size).toBeGreaterThan(1);
  await page.locator('#go').click();
  await expect(page.locator('#entry')).toBeVisible();
});

test('undo on result screen retracts', async ({ page }) => {
  await setup(page);
  await startAliVsBerk(page);
  await enter(page, '180');
  await enter(page, '100');
  await enter(page, '21');
  await expect(page.locator('#sv')).toHaveText('Kaydedildi ✓');
  const id = (await mem(page)).matches[0].id;
  await page.locator('#undo').click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect.poll(async () => (await mem(page)).matches[0].deleted_at).not.toBeNull();
  await page.reload();
  await expect(page.locator('#entry')).toBeVisible();
  await enter(page, '21');
  await expect(page.locator('.win .wl')).toHaveText('Kazanan');
  await expect(page.locator('#sv')).toHaveText('Kaydedildi ✓');
  const d = await mem(page);
  expect(d.matches).toHaveLength(1);
  expect(d.matches[0].id).toBe(id);
  expect(d.matches[0].deleted_at).toBeNull();
});

test('rematch keeps teams, change teams keeps picks', async ({ page }) => {
  await setup(page);
  await startAliVsBerk(page);
  await enter(page, '180');
  await enter(page, '100');
  await enter(page, '21');
  await page.locator('#rematch').click();
  await expect(page.locator('.tc h2').first()).toContainText('test_Ali');
  await expect(page.locator('.tc .rem').first()).toHaveText('201');
  await page.locator('#menu').click();
  await page.getByRole('button', { name: 'Oyunu bitir, takımları değiştir' }).click();
  await expect(page.locator('[data-slot="0-0"]')).toContainText('test_Ali');
  await expect(page.locator('[data-slot="1-0"]')).toContainText('test_Berk');
});

test('legacy game prompt', async ({ page }) => {
  await noTip(page);
  await seedLoggedIn(page, { players: [ALI] });
  const old = {
    screen: 'game', start: 301, ti: 1, starter: 0, round: 2, winner: null, hist: [], log: [{ t: 0, p: 0, v: 100, r: 1 }],
    teams: [
      { name: 'Takım 1', c: 0, rem: 201, pi: 0, players: [{ id: 'a1', name: 'test_ali', total: 100, turns: 1, best: 100, busts: 0 }] },
      { name: 'Takım 2', c: 1, rem: 301, pi: 0, players: [{ id: 'b1', name: 'test_Misafir', total: 0, turns: 0, best: 0, busts: 0 }] },
    ],
  };
  await page.addInitScript(o => {
    if (sessionStorage.getItem('bust.legacy')) return;
    sessionStorage.setItem('bust.legacy', '1');
    localStorage.setItem('dart.game', JSON.stringify(o));
    localStorage.setItem('dart.cfg', JSON.stringify({ start: 301, teams: [{ name: 'x', players: ['test_Ali', 'test_Eski'] }, { name: 'y', players: ['test_Misafir'] }] }));
  }, old);
  await page.goto('/?store=memory');
  await expect(page.locator('#mt')).toHaveText('Eski sürümden yarım maç var');
  await page.getByRole('button', { name: 'Bitir', exact: true }).click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('.tc .rem').nth(0)).toHaveText('201');
  await expect(page.locator('.tc .rem').nth(1)).toHaveText('301');
  await expect(page.locator('.turn .who')).toContainText('test_Misafir');
  expect(await page.evaluate(() => localStorage.getItem('dart.game'))).toBeNull();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bust.mem')).players.some(p => p.name === 'test_Misafir'));
  const d = await mem(page);
  expect(d.players.filter(p => p.name.toLowerCase() === 'test_ali')).toHaveLength(1);
  const guest = d.players.find(p => p.name === 'test_Misafir');
  expect(guest.user_id).toBeNull();
  // devam: misafir 301'i bitirmek icin 180 + 121 degil, sadece bir tur gir
  await enter(page, '60');
  await expect(page.locator('.tc .rem').nth(1)).toHaveText('241');
});

test('legacy game can be discarded and old names become suggestions', async ({ page }) => {
  await noTip(page);
  await seedLoggedIn(page, { players: [ALI] });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('bust.legacy')) return;
    sessionStorage.setItem('bust.legacy', '1');
    localStorage.setItem('dart.game', JSON.stringify({ screen: 'game', start: 301, ti: 0, starter: 0, round: 1, hist: [], log: [], winner: null, teams: [
      { name: 'a', c: 0, rem: 301, pi: 0, players: [{ id: 'a1', name: 'test_Ali', total: 0, turns: 0, best: 0, busts: 0 }] },
      { name: 'b', c: 1, rem: 301, pi: 0, players: [{ id: 'b1', name: 'test_Eski', total: 0, turns: 0, best: 0, busts: 0 }] }] }));
    localStorage.setItem('dart.cfg', JSON.stringify({ start: 301, teams: [{ name: 'x', players: ['test_Ali', 'test_Eski'] }] }));
  });
  await page.goto('/?store=memory');
  await page.getByRole('button', { name: 'At', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('dart.game'))).toBeNull();
  await expect(page.locator('#entry')).toHaveCount(0);
  await page.locator('[data-slot="0-0"]').click();
  await expect(page.locator('#sheet .sec').first()).toHaveText('Öneriler');
  await expect(page.locator('#sheet [data-sug]')).toHaveCount(1);
  await page.locator('#sheet [data-sug]').click();
  await expect(page.locator('[data-slot="0-0"]')).toContainText('test_Eski');
  expect((await mem(page)).players.some(p => p.name === 'test_Eski')).toBe(true);
});

test('Q10: a score that cannot be thrown with three darts is refused with a message and no finish button', async ({ page }) => {
  await setup(page);
  await startAliVsBerk(page); // 201
  await enter(page, '180');
  await enter(page, '0'); // Berk
  // Ali kalan 21; 179 atilamaz
  for (const d of '179') await page.locator(`[data-k="${d}"]`).click();
  await expect(page.locator('#pre')).toContainText('üç dartla atılamaz');
  await page.locator('[data-k="ok"]').click();
  await expect(page.locator('.tc.act h2')).toContainText('test_Ali'); // sira degismedi
  await expect(page.locator('.meta')).toContainText('2. tur');
  await expect(page.locator('.tc').first()).toContainText('21');
});

test('Q10: no finish button when the remaining score cannot be thrown', async ({ page }) => {
  await noTip(page);
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  await page.locator('[data-start="201"]').click();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
  await enter(page, '22'); // Ali 179 kalir
  await enter(page, '0');
  await expect(page.locator('.tc').first()).toContainText('179');
  await expect(page.locator('[data-q="179"]')).toHaveCount(0);
});

test('Q8: a game that cannot be written warns once', async ({ page }) => {
  await setup(page);
  await startAliVsBerk(page);
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'bust.game') throw new Error('QuotaExceededError'); return orig.call(this, k, v); };
  });
  await enter(page, '20');
  await expect(page.locator('#modal')).toContainText('depolama alanı dolu');
  await page.locator('#modal').getByRole('button', { name: 'Tamam' }).click();
  await enter(page, '20');
  await enter(page, '20');
  await expect(page.locator('#modal')).toBeHidden();
});
