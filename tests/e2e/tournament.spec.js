import { test, expect } from '@playwright/test';
import { seedLoggedIn, seedMemory, loginAs, USER, ALI, BERK, CEM, DENIZ } from './helpers.js';
import { withTurns } from '../helpers/game-log.js';

const EMRE = { id: '99999999-9999-4999-8999-999999999999', name: 'test_Emre', emoji: '🦁', color: '#8b6cf0', user_id: null, created_by: null, deleted_at: null };
const FIVE = [ALI, BERK, CEM, DENIZ, EMRE];
const mem = page => page.evaluate(() => JSON.parse(localStorage.getItem('bust.mem')));
const tab = (page, name) => page.locator('#tabs').getByRole('button', { name, exact: true }).click();
const enter = async (page, digits) => {
  for (const d of digits) await page.locator(`[data-k="${d}"]`).click();
  await page.locator('[data-k="ok"]').click();
};
// Baslangic 201: birinci takim 180 + 21 ile, ikinci takim 180 + 21 ile kazanir.
async function playTo(page, winnerIdx) {
  if (winnerIdx === 0) { await enter(page, '180'); await page.locator('[data-q="0"]').click(); await enter(page, '21'); }
  else { await page.locator('[data-q="0"]').click(); await enter(page, '180'); await page.locator('[data-q="0"]').click(); await enter(page, '21'); }
}

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('bust.a2hs', '1')); });

const mkTeam = p => ({ name: p.name, players: [p.id] });
const mkMatch = (n, t, slot, ta, tb, winner) => withTurns({
  id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, '0')}`,
  played_at: new Date(Date.now() - (10 - n) * 60000).toISOString(), start_score: 201,
  teams: [{ name: t.teams[ta].name, players: t.teams[ta].players, tteam: ta }, { name: t.teams[tb].name, players: t.teams[tb].players, tteam: tb }],
  winner_team: winner, created_by: null, tournament_id: t.id, tournament_slot: slot, deleted_at: null,
});
const TID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const tour = (extra = {}) => ({
  id: TID, name: 'test_Kupa', start_score: 201, final_best_of: 1, teams: [ALI, BERK, CEM, DENIZ].map(mkTeam),
  draw: { size: 4, pairs: [[0, 1], [2, 3]] }, status: 'active', champion_team: null, created_by: USER.id, created_at: new Date().toISOString(), ...extra,
});

test('five team tournament plays to champion', async ({ page }) => {
  await seedLoggedIn(page, { players: FIVE });
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  await page.getByRole('button', { name: 'Yeni turnuva' }).click();
  await page.locator('#tn-name').fill('test_Kupa');
  await page.locator('[data-start="201"]').click();
  await page.locator('[data-final="3"]').click();
  // varsayilan 3 takim, 2 takim daha: 5 takim, her birinde 1 oyuncu
  await page.locator('#tn-addt').click();
  await page.locator('#tn-addt').click();
  const teamCount = await page.locator('[data-tteam]').count();
  expect(teamCount).toBe(5);
  for (let i = 0; i < 5; i++) {
    await page.locator(`[data-slot="${i}-0"]`).click();
    await page.locator(`#sheet [data-pick="${FIVE[i].id}"]`).click();
  }
  await page.locator('#tn-draw').click();
  await expect(page.locator('.tb-slot.bye')).toHaveCount(3);
  await expect(page.locator('.tb-round h3')).toHaveText(['1. Tur', 'Yarı final', 'Final']);
  await page.locator('#tn-redraw').click();
  await expect(page.locator('.tb-slot.bye')).toHaveCount(3);
  await page.locator('#tn-go').click();
  await expect(page.locator('.tb-slot.bye').first()).toContainText('Bay');
  expect((await mem(page)).tournaments).toHaveLength(1);

  const finalGames = [0, 1, 0];
  let fin = 0;
  for (let guard = 0; guard < 12; guard++) {
    if (await page.locator('.champ').count()) break;
    const b = page.locator('[data-startslot]').first();
    await expect(b).toBeVisible();
    const slot = await b.getAttribute('data-startslot');
    await b.click();
    await expect(page.locator('#entry')).toBeVisible();
    if (slot === 'r3m0') {
      await playTo(page, finalGames[fin++]);
      if (fin === 1) { await expect(page.locator('.tb-slot[data-slot="r3m0"] .tb-series')).toHaveText('1-0'); }
      if (fin === 2) { await expect(page.locator('.tb-slot[data-slot="r3m0"] .tb-series')).toHaveText('1-1'); }
    } else await playTo(page, 0);
    await expect(page.locator('#tabs button[aria-current=page]')).toHaveText('Turnuva');
  }
  await expect(page.locator('.champ h2')).toHaveText('Şampiyon');
  const champName = await page.locator('.champ .champ-name').innerText();
  await expect(page.locator('.champ .avatar').first()).toBeVisible();
  await page.getByRole('button', { name: 'Turnuvaya dön' }).click();
  await expect(page.locator('.champs li')).toHaveCount(1);
  await expect(page.locator('.champs li')).toContainText('test_Kupa');
  await expect(page.locator('.champs li')).toContainText(champName);
  await expect(page.locator('.champs li .avatar')).toHaveCount(1);
  expect((await mem(page)).tournaments[0].status).toBe('done');
  // sampiyon oyuncunun kartinda rozet
  await tab(page, 'Tablo');
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  await page.locator('.lrow', { hasText: champName }).click();
  await expect(page.locator('.trophy')).toHaveText('🏆 x 1');
});

test('second phone sees playing claim', async ({ page }) => {
  const other = { id: '22222222-2222-4222-8222-222222222222', username: 'zeynep', password: 'sifre123', is_admin: false };
  const t = tour();
  await seedMemory(page, {
    users: [USER, other], players: [ALI, BERK, CEM, DENIZ], tournaments: [t],
    claims: [{ tournament_id: TID, slot: 'r1m0', user_id: other.id, claimed_at: new Date().toISOString() }],
  });
  await loginAs(page, USER.id);
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  const slot = page.locator('.tb-slot[data-slot="r1m0"]');
  await expect(slot).toContainText('zeynep oynatıyor');
  await expect(page.locator('.tb-slot[data-slot="r1m1"]')).not.toContainText('oynatıyor');
  await slot.locator('[data-startslot]').click();
  await expect(page.locator('#mp')).toHaveText('zeynep oynatıyor. Yine de başlatılsın mı?');
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.locator('#entry')).toHaveCount(0);
  await slot.locator('[data-startslot]').click();
  await page.getByRole('button', { name: 'Yine de başlat' }).click();
  await expect(page.locator('#entry')).toBeVisible();
  await expect(page.locator('.tc h2').first()).toContainText('test_Ali');
  expect((await mem(page)).claims.find(c => c.slot === 'r1m0').user_id).toBe(USER.id);
});

const OTHER = { id: '22222222-2222-4222-8222-222222222222', username: 'baska', password: 'sifre123', is_admin: false };

test('Q4: a member who did not create the tournament has no cancel menu; the creator does', async ({ page }) => {
  await seedMemory(page, { users: [USER, OTHER], players: [ALI, BERK, CEM, DENIZ], tournaments: [tour()] });
  await loginAs(page, OTHER.id);
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  await expect(page.locator('.tb-slot[data-slot="r1m0"]')).toContainText('test_Ali');
  await expect(page.getByRole('button', { name: 'Menü' })).toHaveCount(0);
});

test('Q4: the creator without admin rights still sees the cancel menu', async ({ page }) => {
  await seedMemory(page, { users: [USER, OTHER], players: [ALI, BERK, CEM, DENIZ], tournaments: [tour({ created_by: OTHER.id })] });
  await loginAs(page, OTHER.id);
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  await page.getByRole('button', { name: 'Menü' }).click();
  await expect(page.getByRole('button', { name: 'Turnuvayı iptal et' })).toBeVisible();
});

test('cancel keeps league matches', async ({ page }) => {
  const t = tour();
  await seedLoggedIn(page, { players: [ALI, BERK, CEM, DENIZ], tournaments: [t], matches: [mkMatch(1, t, 'r1m0', 0, 1, 0)] });
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  await expect(page.locator('.tb-slot[data-slot="r1m0"]')).toContainText('test_Ali');
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Turnuvayı iptal et' }).click();
  await expect(page.locator('#mt')).toHaveText('Turnuva iptal edilsin mi? Oynanan maçlar ligde kalır.');
  await page.locator('#mbs').getByRole('button', { name: 'İptal et' }).click();
  await expect(page.getByRole('button', { name: 'Yeni turnuva' })).toBeVisible();
  const d = await mem(page);
  expect(d.tournaments[0].status).toBe('cancelled');
  expect(d.matches).toHaveLength(1);
  await tab(page, 'Tablo');
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  await expect(page.locator('.lrow', { hasText: 'test_Ali' })).toContainText('1');
});

test('delete blocked when winner played next round', async ({ page }) => {
  const t = tour({ status: 'done', champion_team: 0 });
  const ms = [mkMatch(1, t, 'r1m0', 0, 1, 0), mkMatch(2, t, 'r1m1', 2, 3, 0), mkMatch(3, t, 'r2m0', 0, 2, 0)];
  await seedLoggedIn(page, { players: [ALI, BERK, CEM, DENIZ], tournaments: [t], matches: ms });
  await page.goto('/?store=memory');
  await tab(page, 'Tablo');
  await page.getByRole('button', { name: 'Tüm zamanlar' }).click();
  await page.locator('.lrow', { hasText: 'test_Ali' }).click();
  await expect(page.locator('.mrow')).toHaveCount(2);
  const blocked = page.locator('.mrow', { has: page.locator('.why') });
  await expect(blocked).toHaveCount(1);
  await expect(blocked.locator('.del')).toBeDisabled();
  await expect(page.locator('.mrow .del:not([disabled])')).toHaveCount(1);
  // Ali'nin dun oynanan ilk tur maci (en eski) engelli satir
  await expect(page.locator('.mrow').last()).toContainText('Sonraki turda');
});

test('rejected tournament match is flashed and kept as league match', async ({ page }) => {
  // Turnuva baska telefonda bitmis (e1ik slot dolu); bu telefonun kaydi reddedilir.
  const t = tour();
  const done = mkMatch(1, t, 'r1m0', 0, 1, 1);
  await seedLoggedIn(page, { players: [ALI, BERK, CEM, DENIZ], tournaments: [t], matches: [done] });
  await page.goto('/?store=memory');
  await page.evaluate(async ({ rec }) => {
    const { sync } = window.__bust;
    sync.finishMatch(rec);
    sync.flush();
  }, { rec: { ...mkMatch(2, t, 'r1m0', 0, 1, 0), played_at: new Date().toISOString() } });
  await expect(page.locator('#flash span')).toHaveText('Bu eşleşme başka telefonda bitmiş, maç lig maçı olarak kaydedildi');
  const d = await mem(page);
  const m = d.matches.find(x => x.id.endsWith('000000000002'));
  expect(m.tournament_id).toBeNull();
});

test('team builder fills teams and an empty name is refused', async ({ page }) => {
  await seedLoggedIn(page, { players: [ALI, BERK, CEM, DENIZ] });
  await page.goto('/?store=memory');
  await tab(page, 'Turnuva');
  await page.getByRole('button', { name: 'Yeni turnuva' }).click();
  await page.locator('#tn-draw').click();
  await expect(page.locator('#tn-hint')).toHaveText('Turnuvaya bir ad ver');
  await page.locator('#tn-name').fill('test_Kupa');
  await page.locator('#tn-build').click();
  for (const p of [ALI, BERK, CEM, DENIZ]) await page.locator(`#sheet [data-who="${p.id}"]`).click();
  await page.locator('#tb-ok').click();
  await expect(page.locator('[data-tteam]')).toHaveCount(3);
  await expect(page.locator('.slot:not(.empty)')).toHaveCount(4);
  await expect(page.locator('#tn-name')).toHaveValue('test_Kupa');
  await page.locator('#tn-draw').click();
  await expect(page.locator('.tb-slot')).toHaveCount(3);
});
