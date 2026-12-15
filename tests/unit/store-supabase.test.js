// SupabaseStore hata eslemesi ve cagri sekilleri: sahte istemciyle, ag yok.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseStore, mapError } from '../../js/store-supabase.js';
import { StoreError } from '../../js/store-memory.js';
import { usernameToEmail } from '../../js/util.js';

const code = async p => { try { await p; } catch (e) { return e instanceof StoreError ? e.code : 'other:' + e; } return null; };
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

function fake({ rpc, auth = {} } = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => { calls.push([name, args]); return rpc(name, args); },
    auth: {
      getSession: async () => ({ data: { session: { user: {} } } }),
      signOut: async () => { calls.push(['signOut']); return {}; },
      signUp: async a => { calls.push(['signUp', a]); return { data: {}, error: null }; },
      signInWithPassword: async a => { calls.push(['signIn', a]); return { data: {}, error: null }; },
      ...auth,
    },
  };
}
const store = (client) => createSupabaseStore({ client, storage: mem() });

test('mapError: raise exception messages become StoreError codes', () => {
  for (const c of ['taken', 'conflict', 'forbidden', 'invalid_invite', 'not_found', 'invalid', 'auth']) {
    assert.equal(mapError({ code: 'P0001', message: c }, 400).code, c);
  }
  const busy = mapError({ code: 'P0001', message: 'conflict', hint: 'tournament_busy' }, 400);
  assert.equal(busy.code, 'conflict');
  assert.equal(busy.reason, 'tournament_busy');
  assert.equal(mapError({ code: 'P0001', message: 'conflict' }, 400).reason, undefined);
  assert.equal(mapError({ code: '42501', message: 'permission denied' }, 401).code, 'auth');
  assert.equal(mapError(new TypeError('fetch failed'), 0).code, 'offline');
  assert.equal(mapError({ message: 'x' }, 503).code, 'offline');
  assert.equal(mapError({ name: 'AuthRetryableFetchError', message: 'x' }, 0).code, 'offline');
  assert.equal(mapError({ name: 'AuthApiError', code: 'invalid_credentials', message: 'Invalid login credentials' }, 400).code, 'auth');
  assert.equal(mapError({ name: 'AuthApiError', message: 'User already registered' }, 422).code, 'taken');
  assert.equal(mapError({ name: 'AuthWeakPasswordError', code: 'weak_password', message: 'x' }, 422).code, 'invalid');
  assert.equal(mapError({ name: 'AuthApiError', code: 'over_request_rate_limit', message: 'x' }, 429).code, 'rate_limited');
});

test('mapError: rate limiting is rate_limited, not offline (M3)', () => {
  assert.equal(mapError({ message: 'x' }, 429).code, 'rate_limited');
  assert.equal(mapError({ name: 'AuthApiError', message: 'x' }, 429).code, 'rate_limited');
  assert.equal(mapError({ name: 'AuthApiError', code: 'over_request_rate_limit', message: 'x' }, 400).code, 'rate_limited');
  assert.equal(mapError({ name: 'AuthApiError', code: 'over_email_send_rate_limit', message: 'x' }, 400).code, 'rate_limited');
  assert.equal(mapError({ name: 'AuthApiError', message: 'Request rate limit reached' }, 0).code, 'rate_limited');
  assert.equal(mapError({ message: 'email rate limit exceeded' }, 0).code, 'rate_limited');
  assert.equal(mapError({ code: 'P0001', message: 'rate_limited' }, 400).code, 'rate_limited');
  assert.equal(mapError({ message: 'x' }, 503).code, 'offline');
  assert.equal(mapError(new TypeError('fetch failed'), 0).code, 'offline');
});

test('rpc errors surface as StoreError, network failure as offline', async () => {
  const s = store(fake({ rpc: () => ({ error: { code: 'P0001', message: 'conflict' }, status: 400 }) }));
  assert.equal(await code(s.listPlayers()), 'conflict');
  const down = store(fake({ rpc: () => { throw new TypeError('fetch failed'); } }));
  assert.equal(await code(down.listMatches()), 'offline');
});

test('rpc argument names match the SQL signatures', async () => {
  const f = fake({ rpc: () => ({ data: true, error: null }) });
  const s = store(f);
  await s.createPlayer({ id: 'i', name: 'n', emoji: 'e', color: 'c', extra: 1 });
  await s.updatePlayer('i', { name: 'n2', junk: 1 });
  await s.claimPlayer('i');
  await s.deleteMatch('m');
  await s.cancelTournament('t');
  await s.claimSlot('t', 'r1m0');
  await s.listClaims('t');
  await s.setInviteCode('k');
  await s.mergePlayers('a', 'b');
  await s.deletePlayer('p');
  assert.deepEqual((await s.reportTournamentMatch({ id: 'x' })), { accepted: true });
  assert.deepEqual(f.calls.map(c => [c[0], Object.keys(c[1] || {}).join(',')]), [
    ['create_player', 'p'], ['update_player', 'player_id,patch'], ['claim_player', 'player_id'],
    ['delete_match', 'match_id'], ['cancel_tournament', 'tid'], ['claim_slot', 'tid,slot'], ['list_claims', 'tid'],
    ['admin_set_invite', 'code'], ['admin_merge_players', 'keep_id,drop_id'], ['admin_delete_player', 'player_id'],
    ['report_tournament_match', 'rec'],
  ]);
  assert.deepEqual(f.calls[0][1].p, { id: 'i', name: 'n', emoji: 'e', color: 'c' });
  assert.deepEqual(f.calls[1][1].patch, { name: 'n2' });
});

test('signUp: auth signUp with derived e-mail, then join_league; failure signs out', async () => {
  const f = fake({ rpc: name => (name === 'join_league' ? { error: { code: 'P0001', message: 'invalid_invite' }, status: 400 } : { data: null, error: null }) });
  const s = store(f);
  assert.equal(await code(s.signUp('Test_Ali', 'sifre123', 'yanlis')), 'invalid_invite');
  assert.equal(f.calls[0][0], 'signUp');
  assert.equal(f.calls[0][1].email, usernameToEmail('Test_Ali'));
  assert.deepEqual(f.calls[1], ['join_league', { invite_code: 'yanlis', username: 'Test_Ali' }]);
  assert.equal(f.calls[2][0], 'signOut');
});

test('Q6: signUp sends the invite code as user metadata', async () => {
  const f = fake({ rpc: () => ({ data: { userId: 'u' }, error: null }) });
  await store(f).signUp('Test_Ali', 'sifre123', 'KOD1');
  assert.deepEqual(f.calls[0][1].options, { data: { invite: 'KOD1' } });
});

test('Q6: the before-user-created hook rejection maps to invalid_invite and creates no member', async () => {
  for (const err of [
    { name: 'AuthApiError', message: 'invalid_invite', status: 403 },
    { name: 'AuthApiError', message: 'Error running hook URI: invalid_invite', status: 422, code: 'unexpected_failure' },
  ]) {
    const f = fake({ rpc: () => ({ data: null, error: null }), auth: { signUp: async () => ({ data: {}, error: err }) } });
    assert.equal(await code(store(f).signUp('Test_Ali', 'sifre123', 'yanlis')), 'invalid_invite');
    assert.deepEqual(f.calls.map(c => c[0]), []);
  }
});

test('signUp retry after a half finished sign up signs in and joins', async () => {
  const sess = { userId: 'u', username: 'Test_Ali', isAdmin: false, playerId: null };
  let mine = null;
  const f = fake({
    rpc: name => (name === 'my_session' ? { data: mine, error: null } : { data: sess, error: null }),
    auth: { signUp: async () => ({ data: {}, error: { name: 'AuthApiError', message: 'User already registered', status: 422 } }) },
  });
  const s = store(f);
  assert.deepEqual(await s.signUp('Test_Ali', 'sifre123', 'kod'), sess);
  assert.deepEqual(f.calls.map(c => c[0]), ['signIn', 'my_session', 'join_league']);
  mine = sess; // gercekten alinmis kullanici adi
  assert.equal(await code(store(f).signUp('Test_Ali', 'sifre123', 'kod')), 'taken');
});

test('session: null without a cached login; non member counts as signed out; offline falls back to cache', async () => {
  const none = store(fake({ rpc: () => ({ data: null, error: null }), auth: { getSession: async () => ({ data: { session: null } }) } }));
  assert.equal(await none.session(), null);
  const sess = { userId: 'u', username: 'x', isAdmin: false, playerId: null };
  let down = false;
  const s = store(fake({ rpc: () => { if (down) throw new TypeError('fetch failed'); return { data: sess, error: null }; } }));
  assert.deepEqual(await s.session(), sess);
  down = true;
  assert.deepEqual(await s.session(), sess);
  const nonMember = store(fake({ rpc: () => ({ data: null, error: null }) }));
  assert.equal(await nonMember.session(), null);
});
