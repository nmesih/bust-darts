import { test, expect } from '@playwright/test';
import { seedMemory } from './helpers.js';

const BERK = { id: '33333333-3333-4333-8333-333333333333', name: 'test_Berk', emoji: '🦊', color: '#e9822b', user_id: null, created_by: null, deleted_at: null };
const ZEKI = { id: '44444444-4444-4444-8444-444444444444', name: 'test_Zeki', emoji: '🐸', color: '#1fa35b', user_id: null, created_by: null, deleted_at: null };
const A2HS = 'Bust\'ı ana ekrana ekle: uygulama gibi açılır';

const noTip = page => page.addInitScript(() => localStorage.setItem('bust.a2hs', '1'));
const players = page => page.evaluate(() => JSON.parse(localStorage.getItem('bust.mem')).players);

async function signUp(page, username, code) {
  await page.getByRole('button', { name: 'Kayıt', exact: true }).click();
  await page.locator('#au-user').fill(username);
  await page.locator('#au-pass').fill('sifre123');
  if (code !== undefined) await page.locator('#au-code').fill(code);
  await page.locator('#au-submit').click();
}

test('signup with invite link claims guest and picks avatar', async ({ page }) => {
  await noTip(page);
  await seedMemory(page, { players: [BERK, ZEKI] });
  await page.goto('/?store=memory#davet=DENEME');
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('bust.invite'))).toBe('DENEME');

  await page.getByRole('button', { name: 'Kayıt', exact: true }).click();
  await expect(page.locator('#au-code')).toBeHidden();
  await page.locator('#au-user').fill('test_berk_hesap');
  await page.locator('#au-pass').fill('sifre123');
  await page.locator('#au-submit').click();

  await expect(page.getByText('Listede zaten var mısın?')).toBeVisible();
  const names = await page.locator('[data-claim] .cn').allInnerTexts();
  expect(names.map(s => s.trim())).toEqual(['test_Berk', 'test_Zeki']);
  await page.locator('[data-claim]', { hasText: 'test_Berk' }).click();

  // mevcut avatar on secili
  await expect(page.locator('[data-emoji="🦊"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-emoji="🐙"]').click();
  await page.locator('[data-color="#8b6cf0"]').click();
  await page.locator('#av-done').click();

  await expect(page.locator('#tabs')).toBeVisible();
  const me = (await players(page)).find(p => p.name === 'test_Berk');
  expect(me.emoji).toBe('🐙');
  expect(me.color).toBe('#8b6cf0');
  expect(me.user_id).toBeTruthy();
  // Ben sekmesi gelince avatar orada da gorunur; simdilik oyuncu kaydi dogrulanir.
  await page.locator('#tabs').getByRole('button', { name: 'Ben', exact: true }).click();
  await expect(page.locator('#tabs [aria-current=page]')).toHaveText('Ben');
});

test('signup with no guests creates own player', async ({ page }) => {
  await noTip(page);
  await page.goto('/?store=memory&reset=1#davet=DENEME');
  await signUp(page, 'test_yeni');
  await expect(page.getByText('Listede zaten var mısın?')).toHaveCount(0);
  await page.locator('#av-done').click();
  await expect(page.locator('#tabs')).toBeVisible();
  const me = (await players(page)).find(p => p.name === 'test_yeni');
  expect(me.user_id).toBeTruthy();
});

test('wrong invite shows error', async ({ page }) => {
  await noTip(page);
  await page.goto('/?store=memory&reset=1');
  await signUp(page, 'test_kimse', 'YANLIS');
  await expect(page.locator('#au-err')).toHaveText('Davet kodu geçersiz');
  await expect(page.locator('#tabs')).toHaveCount(0);
});

test('short password and wrong login show errors', async ({ page }) => {
  await noTip(page);
  await page.goto('/?store=memory&reset=1#davet=DENEME');
  await page.getByRole('button', { name: 'Kayıt', exact: true }).click();
  await page.locator('#au-user').fill('test_kisa');
  await page.locator('#au-pass').fill('123');
  await page.locator('#au-submit').click();
  await expect(page.locator('#au-err')).toHaveText('Şifre en az 6 karakter olmalı');
  await page.getByRole('button', { name: 'Giriş', exact: true }).click();
  await page.locator('#au-user').fill('test_kisa');
  await page.locator('#au-pass').fill('yanlis1');
  await page.locator('#au-submit').click();
  await expect(page.locator('#au-err')).toHaveText('Kullanıcı adı ya da şifre yanlış');
});

test('login persists after reload', async ({ page }) => {
  await noTip(page);
  await page.goto('/?store=memory&reset=1#davet=DENEME');
  await signUp(page, 'test_kalici');
  await page.locator('#av-done').click();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.locator('#au-submit')).toHaveCount(0);
  // cikis yapip tekrar giris
  await page.evaluate(() => window.__bust.store.signOut());
  await page.reload();
  await page.locator('#au-user').fill('test_kalici');
  await page.locator('#au-pass').fill('sifre123');
  await page.locator('#au-submit').click();
  await expect(page.locator('#tabs')).toBeVisible();
});

test('name collision asks for another name', async ({ page }) => {
  await noTip(page);
  const guest = { ...BERK, name: 'Test_Kaan' };
  await seedMemory(page, { players: [guest] });
  await page.goto('/?store=memory#davet=DENEME');
  await signUp(page, 'test_kaan');
  await page.locator('#au-new').click();
  await expect(page.getByText('Bu isimde bir oyuncu var, başka bir isim yaz')).toBeVisible();
  await page.locator('#au-pname').fill('test_kaan2');
  await page.locator('#au-pname-ok').click();
  await page.locator('#av-done').click();
  await expect(page.locator('#tabs')).toBeVisible();
  expect((await players(page)).some(p => p.name === 'test_kaan2' && p.user_id)).toBe(true);
});

test('add to home screen tip shows once', async ({ page }) => {
  await page.goto('/?store=memory&reset=1');
  await expect(page.getByText(A2HS)).toBeVisible();
  await page.locator('#a2hs-x').click();
  await expect(page.getByText(A2HS)).toBeHidden();
  await page.reload();
  await expect(page.locator('#au-submit')).toBeVisible();
  await expect(page.getByText(A2HS)).toHaveCount(0);
});
