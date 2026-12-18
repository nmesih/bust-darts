// RLS: anonim ve uye olmayan kullanici hicbir tabloyu okuyamaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../../vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../js/config.js';
import { usernameToEmail } from '../../js/util.js';
import { prefix, memStorage, INVITE } from './live.js';

const TABLES = ['members', 'settings', 'players', 'matches', 'turns', 'tournaments', 'tournament_claims'];
const raw = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage: memStorage(), persistSession: true, autoRefreshToken: false },
});
// Tablo okuma: hata ya da bos liste "okunamadi" demektir; dolu liste sizinti.
const noRows = async (c, table) => {
  const { data, error } = await c.from(table).select('*').limit(5);
  assert.ok(error || (Array.isArray(data) && data.length === 0), `${table} leaked ${data && data.length} rows`);
};

test('anon cannot read any table', async () => {
  const c = raw();
  for (const t of TABLES) await noRows(c, t);
  const r = await c.rpc('list_matches');
  assert.ok(r.error, 'list_matches must fail for anon');
});

test('non member cannot read', async (t) => {
  if (!INVITE) return t.skip('BUST_TEST_INVITE is not set');
  const c = raw();
  const email = usernameToEmail(prefix + 'nm');
  // Auth hook'u (Q6) davet kodu olmadan hesap acmaz: hesap dogru kodla acilir ama join_league cagrilmaz.
  const { data, error } = await c.auth.signUp({ email, password: 'sifre123', options: { data: { invite: INVITE } } });
  assert.ifError(error);
  assert.ok(data.session, 'sign up should return a session (email confirm off)');
  for (const t of TABLES) await noRows(c, t);
  const me = await c.rpc('my_session');
  assert.ifError(me.error);
  assert.equal(me.data, null);
  const lp = await c.rpc('list_players');
  assert.ok(lp.error, 'list_players must fail for a non member');
  const j = await c.rpc('join_league', { invite_code: 'yanlis-kod-' + prefix, username: prefix + 'nm' });
  assert.equal(j.error?.message, 'invalid_invite');
});

test('ping works for anon', async () => {
  const { data, error } = await raw().rpc('ping');
  assert.ifError(error);
  assert.equal(data, true);
});
