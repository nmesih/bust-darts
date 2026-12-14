// e2e yardimcilari: MemoryStore verisini ve oturumunu sayfa acilmadan once localStorage'a yazar.
// Kullanim: await seedMemory(page, {users:[...]}); await loginAs(page, id); await page.goto('/?store=memory');

export const USER = { id: '11111111-1111-4111-8111-111111111111', username: 'mesih', password: 'sifre123', is_admin: true };

export async function seedMemory(page, data) {
  await page.addInitScript(d => {
    if (sessionStorage.getItem('bust.seeded')) return; // yenilemede yeniden yazma
    sessionStorage.setItem('bust.seeded', '1');
    localStorage.setItem('bust.mem', JSON.stringify(d));
  }, data);
}

export async function loginAs(page, userId) {
  await page.addInitScript(id => {
    if (sessionStorage.getItem('bust.logged')) return;
    sessionStorage.setItem('bust.logged', '1');
    localStorage.setItem('bust.mem.session', JSON.stringify({ userId: id }));
  }, userId);
}

// Tek kullanicili hazir durum.
export async function seedLoggedIn(page, extra = {}) {
  await seedMemory(page, { users: [USER], ...extra });
  await loginAs(page, USER.id);
}

const mk = (n, name, emoji, color) => ({ id: `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`, name, emoji, color, user_id: null, created_by: null, deleted_at: null });
export const ALI = mk(5, 'test_Ali', '🎯', '#e2392d');
export const BERK = mk(6, 'test_Berk', '🦊', '#e9822b');
export const CEM = mk(7, 'test_Cem', '🐸', '#1fa35b');
export const DENIZ = mk(8, 'test_Deniz', '🐙', '#4b8ff0');
export const PLAYERS = [ALI, BERK, CEM, DENIZ];

// Kurulumdaki bir kutuya seciciden oyuncu atar.
export async function pickInto(page, slot, player) {
  await page.locator(`[data-slot="${slot}"]`).click();
  await page.locator(`#sheet [data-pick="${player.id}"]`).click();
}
