export const COL = ['#e2392d', '#1fa35b', '#e9dcbc', '#4b8ff0'];
export const TX = ['#fff', '#fff', '#141414', '#fff'];

export const $ = s => document.querySelector(s);

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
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
