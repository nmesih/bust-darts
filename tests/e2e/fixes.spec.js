// Test turu sonrasi duzeltmeler (I1-I8, M1, M2, M8) icin uctan uca testler.
import { test, expect } from '@playwright/test';
import { seedLoggedIn, seedMemory, USER, PLAYERS, ALI, BERK, CEM, DENIZ, pickInto } from './helpers.js';

const mem = page => page.evaluate(() => JSON.parse(localStorage.getItem('bust.mem')));
const tab = (page, name) => page.locator('#tabs').getByRole('button', { name, exact: true }).click();
const enter = async (page, digits) => {
  for (const d of digits) await page.locator(`[data-k="${d}"]`).click();
  await page.locator('[data-k="ok"]').click();
};
// Store metodunu sayfada degistirir (yalniz ?store=memory icin).
const hook = (page, body) => page.evaluate(body);

let n = 0;
const match = (a, b, winner = 0, ago = 0) => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`, played_at: new Date(Date.now() - ago * 60000 - n).toISOString(), start_score: 301,
  teams: [{ name: a.name, players: [a.id] }, { name: b.name, players: [b.id] }], winner_team: winner,
  created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null,
  turns: [{ seq: 0, team: 0, player_id: a.id, round: 1, score: 60, bust: false, finish: false }],
});

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1')); });

test('I1: leaderboard names are fully readable at 375px', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS, matches: [match(ALI, BERK), match(CEM, DENIZ), match(DENIZ, BERK), match(CEM, ALI)] });
  await page.goto('/?store=memory');
  await tab(page, 'Tablo');
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  const names = page.locator('.lrow .n');
  await expect(names).toHaveCount(4);
  for (const el of await names.all()) {
    const m = await el.evaluate(e => ({ t: e.textContent, sw: e.scrollWidth, cw: e.clientWidth }));
    expect(m.sw, `${m.t} is truncated`).toBeLessThanOrEqual(m.cw);
  }
});

test('I2: data is refreshed when the app becomes visible again', async ({ page }) => {
  await page.clock.install();
  await seedLoggedIn(page, { players: PLAYERS, matches: [match(ALI, BERK)] });
  await page.goto('/?store=memory');
  await tab(page, 'Tablo');
  await expect(page.locator('.lrow')).toHaveCount(2);
  await page.evaluate(([m]) => {
    const d = JSON.parse(localStorage.getItem('bust.mem'));
    d.matches.push(m);
    localStorage.setItem('bust.mem', JSON.stringify(d));
  }, [match(CEM, DENIZ)]);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.lrow')).toHaveCount(2); // 60 sn dolmadi: kisitlama
  await page.clock.fastForward(61000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.lrow')).toHaveCount(4);
});

test('I2: opening the Tablo tab refreshes stale data', async ({ page }) => {
  await page.clock.install();
  await seedLoggedIn(page, { players: PLAYERS, matches: [match(ALI, BERK)] });
  await page.goto('/?store=memory');
  await tab(page, 'Ben');
  await page.evaluate(([m]) => {
    const d = JSON.parse(localStorage.getItem('bust.mem'));
    d.matches.push(m);
    localStorage.setItem('bust.mem', JSON.stringify(d));
  }, [match(CEM, DENIZ)]);
  await page.clock.fastForward(61000);
  await tab(page, 'Tablo');
  await expect(page.locator('.lrow')).toHaveCount(4);
});

test('I3: a rejected match is shown as failed, not saved', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  await hook(page, () => {
    window.__bust.store.saveMatch = async () => { const e = new Error('x'); e.name = 'StoreError'; e.code = 'invalid'; throw e; };
  });
  await page.locator('[data-start="201"]').click();
  await pickInto(page, '0-0', ALI);
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
  await enter(page, '180');
  await page.locator('[data-q="0"]').click();
  await enter(page, '21');
  await expect(page.locator('#sv')).toHaveText('Gönderilemedi, sunucu kabul etmedi');
  await expect(page.locator('#status')).toHaveText(/1 maç gönderilemedi/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bust.failed')).length)).toBe(1);
  await page.locator('#status').click();
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.locator('#status')).toBeHidden();
});

test('I5: offline guest merged into a server player keeps the running game valid', async ({ page }) => {
  const SERVER = { id: '12121212-1212-4212-8212-121212121212', name: 'test_zed', emoji: '🐸', color: '#1fa35b', user_id: null, created_by: null, deleted_at: null };
  await seedLoggedIn(page, { players: [ALI, BERK] });
  await page.goto('/?store=memory');
  await hook(page, () => {
    const s = window.__bust.store, orig = s.createPlayer.bind(s);
    let first = true;
    s.createPlayer = async (...a) => {
      if (first) { first = false; const e = new Error('o'); e.name = 'StoreError'; e.code = 'offline'; throw e; }
      return orig(...a);
    };
    const d = JSON.parse(localStorage.getItem('bust.mem'));
    d.players.push({ id: '12121212-1212-4212-8212-121212121212', name: 'test_zed', emoji: '🐸', color: '#1fa35b', user_id: null, created_by: null, deleted_at: null });
    localStorage.setItem('bust.mem', JSON.stringify(d));
  });
  await page.locator('[data-start="201"]').click();
  await page.locator('[data-slot="0-0"]').click();
  await page.locator('#sheet [data-new]').click();
  await page.locator('#np-name').fill('test_Zed');
  await page.locator('#np-ok').click();
  await pickInto(page, '1-0', BERK);
  await page.locator('#go').click();
  await expect(page.locator('#entry')).toBeVisible();
  await enter(page, '180');
  await page.locator('[data-q="0"]').click();
  // Oyun surerken kuyruk akar: misafir sunucudaki test_zed ile birlesir.
  await page.evaluate(() => window.__bust.sync.flush());
  expect((await mem(page)).players.filter(p => p.name.toLowerCase() === 'test_zed')).toHaveLength(1);
  await enter(page, '21');
  await expect(page.locator('.win .wl')).toHaveText('Kazanan');
  await expect(page.locator('#sv')).toHaveText('Kaydedildi ✓');
  const d = await mem(page);
  expect(d.matches).toHaveLength(1);
  const ids = new Set(d.players.map(p => p.id));
  expect(d.matches[0].teams[0].players).toEqual([SERVER.id]);
  for (const t of d.matches[0].turns) expect(ids.has(t.player_id)).toBe(true);
});

test('I6: ASCII capital I matches dotless/lowercase i when creating a player', async ({ page }) => {
  await seedLoggedIn(page, { players: [{ ...ALI, name: 'test_isil' }] });
  await page.goto('/?store=memory');
  await page.locator('[data-slot="0-0"]').click();
  await page.locator('#sheet [data-new]').click();
  await page.locator('#np-name').fill('TEST_ISIL');
  await page.locator('#np-ok').click();
  await expect(page.locator('#np-err')).toHaveText('Bu isimde bir oyuncu var');
});

const TID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const mkTeam = p => ({ name: p.name, players: [p.id] });
test('I7: tournament Başlat opens the match even if claimSlot never answers', async ({ page }) => {
  const t = {
    id: TID, name: 'test_Kupa', start_score: 201, final_best_of: 1, teams: [ALI, BERK, CEM, DENIZ].map(mkTeam),
    draw: { size: 4, pairs: [[0, 1], [2, 3]] }, status: 'active', champion_team: null, created_by: USER.id, created_at: new Date().toISOString(),
  };
  await seedLoggedIn(page, { players: PLAYERS, tournaments: [t] });
  await page.goto('/?store=memory');
  await hook(page, () => { window.__bust.store.claimSlot = () => new Promise(() => {}); });
  await tab(page, 'Turnuva');
  await page.locator('[data-startslot="r1m0"]').click();
  await expect(page.locator('#entry')).toBeVisible({ timeout: 1500 });
});

test('I8: a guest can be edited by anyone, a linked player only by owner or admin; no .win clash in card (M2)', async ({ page }) => {
  const OTHER = { id: '22222222-2222-4222-8222-222222222299', username: 'test_diger', password: 'sifre123', is_admin: false };
  const LINKED = { ...CEM, user_id: OTHER.id };
  await seedMemory(page, { users: [{ ...USER, is_admin: false }, OTHER], players: [ALI, BERK, LINKED], matches: [match(ALI, BERK), match(BERK, LINKED)] });
  await page.addInitScript(() => localStorage.setItem('bust.mem.session', JSON.stringify({ userId: '11111111-1111-4111-8111-111111111111' })));
  await page.goto('/?store=memory');
  await tab(page, 'Tablo');
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  await page.locator('.lrow', { hasText: 'test_Berk' }).click();
  await expect(page.locator('.mrow .win')).toHaveCount(0);
  await expect(page.locator('.mrow .tw').first()).toBeVisible();
  await page.getByRole('button', { name: '‹ Tablo' }).click();
  await page.locator('.lrow', { hasText: 'test_Cem' }).click();
  await expect(page.locator('[data-edit]')).toHaveCount(0);
  await page.getByRole('button', { name: '‹ Tablo' }).click();
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  await page.locator('[data-edit]').click();
  await page.locator('#ep-name').fill('test_Alis');
  await page.locator('#sheet [data-emoji="🐙"]').click();
  await page.locator('#ep-ok').click();
  await expect(page.locator('.phead h2')).toHaveText('test_Alis');
  await expect(page.locator('.phead .avatar')).toHaveText('🐙');
  const p = (await mem(page)).players.find(x => x.id === ALI.id);
  expect(p.name).toBe('test_Alis');
  expect(p.emoji).toBe('🐙');
});

test('M1: a stale invite code can be corrected', async ({ page }) => {
  await page.goto('/?store=memory&reset=1');
  await page.evaluate(() => localStorage.setItem('bust.invite', 'ESKIKOD'));
  await page.goto('/?store=memory');
  await page.getByRole('button', { name: 'Kayıt', exact: true }).click();
  await expect(page.locator('#au-code')).toHaveCount(0);
  await page.locator('#au-user').fill('test_yeni');
  await page.locator('#au-pass').fill('sifre123');
  await page.locator('#au-submit').click();
  await expect(page.locator('#au-err')).toHaveText('Davet kodu geçersiz');
  await expect(page.locator('#au-code')).toHaveValue('ESKIKOD');
  await expect(page.locator('#au-user')).toHaveValue('test_yeni');
  await page.locator('#au-code').fill('DENEME');
  await page.locator('#au-pass').fill('sifre123');
  await page.locator('#au-submit').click();
  await expect(page.locator('#au-code')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('bust.invite'))).toBeNull();
});

test('M8: invalid custom start is flagged and restored on blur', async ({ page }) => {
  await seedLoggedIn(page, { players: PLAYERS });
  await page.goto('/?store=memory');
  const c = page.locator('#custom');
  await c.fill('1');
  await expect(c).toHaveAttribute('aria-invalid', 'true');
  await c.blur();
  await expect(c).toHaveValue('');
  await expect(page.locator('#go')).toHaveText("301'den başlat");
  await c.fill('12345');
  await expect(c).toHaveAttribute('aria-invalid', 'true');
  await c.blur();
  await expect(c).toHaveValue('');
  await c.fill('250');
  await expect(c).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('#go')).toHaveText("250'den başlat");
});
