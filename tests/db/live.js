// Canli Supabase testleri icin ortak yardimcilar. Davet kodu ve yonetici bilgisi ortamdan gelir, repoya yazilmaz.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../js/config.js';
import { createSupabaseStore } from '../../js/store-supabase.js';

export const INVITE = process.env.BUST_TEST_INVITE || '';
export const ADMIN_USER = process.env.BUST_TEST_ADMIN_USER || '';
export const ADMIN_PASS = process.env.BUST_TEST_ADMIN_PASS || '';
export const prefix = 'test_' + crypto.randomUUID().replace(/-/g, '').slice(0, 3);

// Her istemcinin kendi bellek oturumu vardir (supabase-js varsayilan olarak localStorage kullanir).
export const memStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
export const newClient = () => createSupabaseStore({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, storage: memStorage(), autoRefresh: false });
