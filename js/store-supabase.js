// SupabaseStore: Store sozlesmesinin canli uygulamasi (supabase-js v2, RPC'ler supabase/migrations altinda).
// Hata esleme: Postgres `raise exception '<kod>'` mesajlari StoreError koduna, ag hatalari 'offline'a cevrilir.
// Tablolara dogrudan yazilmaz; her islem bir RPC'dir.

import { StoreError } from './store-memory.js';
import { usernameToEmail, validUsername } from './util.js';

const CODES = new Set(['auth', 'forbidden', 'invalid', 'invalid_invite', 'taken', 'conflict', 'not_found', 'offline', 'rate_limited']);
const NET_RE = /fetch|network|timeout|timed out|abort|load failed|ECONN|ENOTFOUND|EAI_AGAIN|socket/i;
const RATE_RE = /rate limit|too many requests/i;
const SESSION_KEY = 'bust.sb.session';

const fail = (code, msg) => { throw new StoreError(code, msg); };

// PostgREST / functions / auth hatasini StoreError'a cevirir. status: HTTP durumu (varsa).
export function mapError(error, status) {
  if (error instanceof StoreError) return error;
  const msg = String((error && error.message) || '');
  const code = error && error.code;
  // Auth "before user created" hook'u reddedince (HTTP 403) mesajda invalid_invite gecer.
  if (code !== 'P0001' && /invalid_invite/.test(msg)) return new StoreError('invalid_invite', msg);
  if (code === 'P0001' && CODES.has(msg)) return new StoreError(msg, msg, (error && error.hint) || undefined);
  if (code === '42501' || code === 'PGRST301' || code === 'PGRST302') return new StoreError('auth', msg);
  // Hiz siniri (429): baglanti var, sunucu bekletiyor; 'offline' sayilmaz.
  if (status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || code === 'rate_limited' || RATE_RE.test(msg)) return new StoreError('rate_limited', msg);
  const name = error && error.name;
  if (name === 'AuthRetryableFetchError' || name === 'FunctionsFetchError' || name === 'TypeError') return new StoreError('offline', msg);
  // Auth hatalari (supabase.auth)
  if (name && /^Auth/.test(name)) {
    if (code === 'invalid_credentials' || code === 'user_not_found' || /invalid login credentials/i.test(msg)) return new StoreError('auth', msg);
    if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) return new StoreError('taken', msg);
    if (code === 'weak_password' || code === 'validation_failed' || code === 'email_address_invalid') return new StoreError('invalid', msg);
    if (status === 0 || status >= 500) return new StoreError('offline', msg);
    return new StoreError('auth', msg);
  }
  if (status === 0 || status >= 500 || (!code && NET_RE.test(msg))) return new StoreError('offline', msg);
  if (status === 401) return new StoreError('auth', msg);
  return new StoreError('invalid', msg);
}

export function createSupabaseStore({ url, anonKey, storage, autoRefresh = true, client = null, createClient = null }) {
  // client: hazir supabase istemcisi (birim testler sahte verir). Yoksa vendor/supabase.js tembel yuklenir.
  let sbPromise = client ? Promise.resolve(client) : null;
  const getSb = () => sbPromise || (sbPromise = (async () => {
    const create = createClient || (await import('../vendor/supabase.js')).createClient;
    return create(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: autoRefresh, detectSessionInUrl: false, ...(storage ? { storage } : {}) },
    });
  })());

  const cacheStore = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const cacheGet = () => { try { return JSON.parse(cacheStore.getItem(SESSION_KEY)); } catch (e) { return null; } };
  const cacheSet = s => { try { s ? cacheStore.setItem(SESSION_KEY, JSON.stringify(s)) : cacheStore.removeItem(SESSION_KEY); } catch (e) {} };

  async function rpc(name, args) {
    const sb = await getSb();
    let res;
    try { res = await sb.rpc(name, args); } catch (e) { throw mapError(e, 0); }
    if (res.error) throw mapError(res.error, res.status);
    return res.data;
  }
  const authCall = async fn => {
    let res;
    try { res = await fn(await getSb()); } catch (e) { throw mapError(e, 0); }
    if (res.error) throw mapError(res.error, res.error.status);
    return res.data;
  };
  const withSession = s => { cacheSet(s); return s; };

  async function mySession() {
    const s = await rpc('my_session');
    return s || null;
  }

  return {
    async session() {
      const sb = await getSb();
      let has;
      try { has = (await sb.auth.getSession()).data.session; } catch (e) { has = null; }
      if (!has) { cacheSet(null); return null; }
      try {
        const s = await mySession();
        return withSession(s);
      } catch (e) {
        if (e.code === 'offline' || e.code === 'rate_limited') { const c = cacheGet(); if (c) return c; }
        if (e.code === 'auth') { cacheSet(null); return null; }
        throw e;
      }
    },

    async signUp(username, password, inviteCode) {
      if (!validUsername(username) || typeof password !== 'string' || password.length < 6) fail('invalid', 'Geçersiz kullanıcı adı ya da şifre');
      const name = username.trim();
      const email = usernameToEmail(name);
      let signedUp = false;
      try {
        await authCall(sb => sb.auth.signUp({ email, password, options: { data: { invite: inviteCode } } }));
        signedUp = true;
      } catch (e) {
        // Onceki bir deneme auth kaydini actiysa ama uyelik yarim kaldiysa: giris yapip uyeligi tamamla.
        if (e.code !== 'taken') throw e;
        try { await authCall(sb => sb.auth.signInWithPassword({ email, password })); } catch (e2) {
          throw e2.code === 'auth' ? new StoreError('taken', 'Kullanıcı adı alınmış') : e2;
        }
        if (await mySession()) {
          try { await (await getSb()).auth.signOut(); } catch (e3) {}
          fail('taken', 'Kullanıcı adı alınmış');
        }
      }
      try {
        return withSession(await rpc('join_league', { invite_code: inviteCode, username: name }));
      } catch (e) {
        try { await (await getSb()).auth.signOut(); } catch (e2) {}
        cacheSet(null);
        throw e;
      }
    },

    async signIn(username, password) {
      const email = usernameToEmail(String(username));
      await authCall(sb => sb.auth.signInWithPassword({ email, password }));
      const s = await mySession();
      if (!s) {
        try { await (await getSb()).auth.signOut(); } catch (e) {}
        fail('auth', 'Üyelik yok');
      }
      return withSession(s);
    },

    async signOut() {
      cacheSet(null);
      try { await (await getSb()).auth.signOut(); } catch (e) {}
    },

    async listPlayers() { return rpc('list_players'); },
    async createPlayer({ id, name, emoji, color }) { return rpc('create_player', { p: { id, name, emoji, color } }); },
    async updatePlayer(id, patch) {
      const p = {};
      for (const k of ['name', 'emoji', 'color']) if (patch && patch[k] !== undefined) p[k] = patch[k];
      return rpc('update_player', { player_id: id, patch: p });
    },
    async claimPlayer(playerId) { return rpc('claim_player', { player_id: playerId }); },
    async createOwnPlayer({ name, emoji, color }) { return rpc('create_own_player', { name, emoji, color }); },

    async listMatches() { return rpc('list_matches'); },
    async saveMatch(rec) { await rpc('save_match', { rec }); },
    async deleteMatch(id) { await rpc('delete_match', { match_id: id }); },

    async listTournaments() { return rpc('list_tournaments'); },
    async createTournament(t) { return rpc('create_tournament', { t }); },
    async cancelTournament(id) { await rpc('cancel_tournament', { tid: id }); },
    async reportTournamentMatch(rec) { return { accepted: !!(await rpc('report_tournament_match', { rec })) }; },
    async claimSlot(tid, slot) { await rpc('claim_slot', { tid, slot }); },
    async listClaims(tid) { return rpc('list_claims', { tid }); },

    async resetPassword(username, newPassword) {
      const sb = await getSb();
      let res;
      try { res = await sb.functions.invoke('admin-reset-password', { body: { username, newPassword } }); } catch (e) { throw mapError(e, 0); }
      if (!res.error) return;
      const ctx = res.error.context;
      let body = null;
      try { body = ctx && typeof ctx.json === 'function' ? await ctx.json() : null; } catch (e) {}
      const status = ctx && ctx.status;
      const code = body && body.error;
      if (code && CODES.has(code)) throw new StoreError(code);
      if (status === 401) throw new StoreError('auth');
      if (status === 403) throw new StoreError('forbidden');
      if (status === 404) throw new StoreError('not_found');
      if (status === 400) throw new StoreError('invalid');
      throw mapError(res.error, status ?? 0);
    },
    async setInviteCode(code) { await rpc('admin_set_invite', { code }); },
    async mergePlayers(keepId, dropId) { await rpc('admin_merge_players', { keep_id: keepId, drop_id: dropId }); },
    async deletePlayer(id) { await rpc('admin_delete_player', { player_id: id }); },

    async exportAll() { return rpc('export_all'); },
  };
}
