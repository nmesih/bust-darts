export const COL = ['#e2392d', '#1fa35b', '#e9dcbc', '#4b8ff0'];
export const TX = ['#fff', '#fff', '#141414', '#fff'];

export const $ = s => document.querySelector(s);

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Depolama yazma sonucu: ayni anahtar ust uste basarisiz olursa isleyici yalniz ilk basarisizlikta cagrilir
// (ekranda uyari yagmuru olmasin); anahtar bir kez yazilabilirse tekrar uyarabilir.
const failing = new Set();
let failHandler = null;
export const onWriteFail = fn => { failHandler = fn; };
export function reportWrite(k, ok) {
  if (ok) { failing.delete(k); return; }
  if (failing.has(k)) return;
  failing.add(k);
  try { failHandler && failHandler(k); } catch (e) {}
}
// Bunlar yazilamazsa devam eden mac ya da gonderilmemis mac kaybolur.
export const CRITICAL_KEYS = ['bust.queue', 'bust.game'];
export const CACHE_KEY_NAME = 'bust.cache';

// Dolu depoda onbellek (sunucudan yeniden dolar) silinir, kritik anahtar bir kez daha denenir.
export function setWithRoom(storage, k, text) {
  try { storage.setItem(k, text); return true; } catch (e) { /* dolu olabilir */ }
  if (k === CACHE_KEY_NAME) { try { storage.removeItem(k); } catch (e) {} return false; }
  try { storage.removeItem(CACHE_KEY_NAME); storage.setItem(k, text); return true; } catch (e) { return false; }
}

export const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  // Basari ise true. Kritik anahtarlarin basarisizligi kullaniciya bildirilir (onWriteFail).
  set(k, v) {
    let ok = false;
    try { ok = setWithRoom(localStorage, k, JSON.stringify(v)); } catch (e) { ok = false; }
    if (CRITICAL_KEYS.includes(k)) reportWrite(k, ok);
    return ok;
  },
};

export const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

export const uuid = () => crypto.randomUUID();

// Anahtar/karsilastirma icin: tr kucuk harf, sonra noktasiz ı -> i (ALI = Alı = ALİ = ali). Gorunen ad degismez.
export const normalizeName = s => String(s).trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr').replace(/ı/g, 'i');

const cpLen = s => [...s].length;

export const validUsername = s =>
  typeof s === 'string' && /^[\p{L}\p{N}_.]+$/u.test(s.trim()) && cpLen(s.trim()) >= 3 && cpLen(s.trim()) <= 20;

export const usernameToEmail = username => {
  const bytes = new TextEncoder().encode(normalizeName(username));
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return 'u' + hex + '@example.com';
};

export const validPlayerName = s => {
  if (typeof s !== 'string') return false;
  const t = s.trim();
  return cpLen(t) >= 1 && cpLen(t) <= 20 && !/\p{Cc}/u.test(t);
};

export const sameName = (a, b) => normalizeName(a) === normalizeName(b);
