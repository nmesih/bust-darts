// Supabase baglantisi. Anon anahtari aciktir, gizli degildir (guvenlik RLS ile saglanir).
export const SUPABASE_URL = 'https://jsdmthkbgtwovnqtsdbf.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpzZG10aGtiZ3R3b3ZucXRzZGJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNzk1MTgsImV4cCI6MjExMjg1NTUxOH0.Yk2P-3MEAsxzzgzwLw_gzxjGmDu39QqhW3n9D9xalDY';

import { createMemoryStore } from './store-memory.js';

// ?store=memory ya da bos SUPABASE_URL: MemoryStore. &reset=1: 'bust.' ile baslayan her anahtari siler.
export async function pickStore(location, storage, { url = SUPABASE_URL, anonKey = SUPABASE_ANON_KEY } = {}) {
  const params = new URLSearchParams(location.search);
  const memory = params.get('store') === 'memory' || !url;
  if (params.get('reset') === '1') {
    for (const k of Object.keys(storage)) if (k.startsWith('bust.')) storage.removeItem(k);
    params.delete('reset');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }
  if (memory) return createMemoryStore({ storage });
  const { createSupabaseStore } = await import('./store-supabase.js');
  return createSupabaseStore({ url, anonKey });
}
