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

export const normalizeName = s => String(s).trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
