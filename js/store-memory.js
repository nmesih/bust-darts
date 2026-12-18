// MemoryStore: Store sozlesmesinin gelistirme ve e2e icin bellek/localStorage uygulamasi.
//
// DIKKAT: sifreler duz metin saklanir. Bu yalniz gelistirme ve test deposudur,
// canli ortamda kullanilmaz (canli depo SupabaseStore'dur).
//
// Ortak veri `storage` icinde tek anahtar altinda ('bust.mem') JSON olarak durur:
// {
//   "invite_code": "DENEME",              // setInviteCode ile degisir; yoksa createMemoryStore secenegi
//   "users":   [{ "id", "username", "password", "is_admin" }],   // ilk kayit olan is_admin: true
//   "players": [Player],                  // { id, name, emoji, color, user_id, created_by, deleted_at }
//   "matches": [MatchRecord],             // silinmisler deleted_at dolu olarak durur
//   "tournaments": [Tournament],
//   "claims":  [{ "tournament_id", "slot", "user_id", "claimed_at" }]
// }
// Oturum paylasilan veride degil, `sessionKey` altinda tutulur: { "userId": uuid }.
// Ayni storage'i paylasan istemciler ayni veriyi, farkli sessionKey'ler ayri oturumu gorur.

import { uuid, normalizeName, sameName, validUsername, validPlayerName } from './util.js';
import { bracketState, canDeleteMatch } from './bracket.js';
import { IMPOSSIBLE_SCORES, validGameLog } from './game.js';

export class StoreError extends Error {
  constructor(code, message, reason) {
    super(message || code);
    this.name = 'StoreError';
    this.code = code;
    if (reason) this.reason = reason; // ayni kodun alt turu (ornek: conflict / tournament_busy)
  }
}

const DATA_KEY = 'bust.mem';
const CLAIM_TTL_MS = 30 * 60 * 1000;
const clone = v => JSON.parse(JSON.stringify(v));
const sameInvite = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toUpperCase() === b.trim().toUpperCase();
const fail = (code, msg, reason) => { throw new StoreError(code, msg, reason); };

// Arayuzun uretebildigi sinirlar (ui/play.js: MAX_TEAMS, MAX_PLAYERS, ozel baslangic 2..9999). SQL _check_match ile ayni.
const MAX_TEAMS = 4, MAX_PLAYERS = 4, MAX_TURNS = 3000, MAX_ROUND = 1000;
const FUTURE_SLACK_MS = 60 * 60 * 1000;

export function createMemoryStore({ storage, inviteCode = 'DENEME', now = () => new Date(), sessionKey = 'bust.mem.session' }) {
  const load = () => {
    let d = null;
    try { d = JSON.parse(storage.getItem(DATA_KEY)); } catch (e) { d = null; }
    d = d || {};
    return {
      invite_code: d.invite_code ?? inviteCode,
      users: d.users || [], players: d.players || [], matches: d.matches || [],
      tournaments: d.tournaments || [], claims: d.claims || [],
    };
  };
  const save = d => storage.setItem(DATA_KEY, JSON.stringify(d));
  const iso = () => now().toISOString();

  const sessionUserId = () => {
    try { return JSON.parse(storage.getItem(sessionKey))?.userId ?? null; } catch (e) { return null; }
  };
  const toSession = (d, user) => {
    const p = d.players.find(x => x.user_id === user.id && !x.deleted_at);
    return { userId: user.id, username: user.username, isAdmin: !!user.is_admin, playerId: p ? p.id : null };
  };
  const me = d => {
    const id = sessionUserId();
    const u = id && d.users.find(x => x.id === id);
    return u || fail('auth', 'Oturum yok');
  };
  const adminOnly = d => { const u = me(d); if (!u.is_admin) fail('forbidden', 'Yalnız yönetici'); return u; };
  const livePlayer = (d, id) => d.players.find(p => p.id === id && !p.deleted_at) || fail('not_found', 'Oyuncu yok');
  const nameTaken = (d, name, exceptId) =>
    d.players.some(p => !p.deleted_at && p.id !== exceptId && sameName(p.name, name));

  // Turnuvanin durumunu maclardan turet: sampiyon varsa done, yoksa active.
  const refreshTournament = (d, t) => {
    if (!t || t.status === 'cancelled') return;
    const champ = bracketState(t, d.matches).champion;
    t.status = champ === null ? 'active' : 'done';
    t.champion_team = champ;
  };

  // Mac kaydi dogrulamasi (SQL _check_match ile ayni kurallar). Gecersizse 'invalid'.
  const checkMatch = (d, rec) => {
    const bad = () => fail('invalid', 'Geçersiz maç');
    if (!rec || typeof rec.id !== 'string' || !Array.isArray(rec.teams)) bad();
    const n = rec.teams.length;
    if (n < 2 || n > MAX_TEAMS) bad();
    if (!Number.isInteger(rec.winner_team) || rec.winner_team < 0 || rec.winner_team >= n) bad();
    if (!Number.isInteger(rec.start_score) || rec.start_score < 2 || rec.start_score > 9999) bad();
    if (typeof rec.played_at === 'string') {
      const t = Date.parse(rec.played_at);
      if (isNaN(t) || t > now().getTime() + FUTURE_SLACK_MS) bad();
    }
    const seen = new Set();
    for (const tm of rec.teams) {
      if (!tm || typeof tm !== 'object' || !Array.isArray(tm.players)) bad();
      if (tm.players.length < 1 || tm.players.length > MAX_PLAYERS) bad();
      for (const pid of tm.players) {
        if (typeof pid !== 'string' || seen.has(pid)) bad();
        seen.add(pid);
        if (!d.players.some(p => p.id === pid && !p.deleted_at)) bad();
      }
      if (tm.tteam !== undefined && tm.tteam !== null && !Number.isInteger(tm.tteam)) bad();
    }
    if (rec.turns !== undefined && rec.turns !== null) {
      if (!Array.isArray(rec.turns) || rec.turns.length > MAX_TURNS) bad();
      for (const x of rec.turns) {
        if (!x || !Number.isInteger(x.seq) || x.seq < 0 || !Number.isInteger(x.team) || x.team < 0 || x.team >= n ||
            !Number.isInteger(x.round) || x.round < 1 || x.round > MAX_ROUND ||
            !Number.isInteger(x.score) || x.score < 0 || x.score > 180 || IMPOSSIBLE_SCORES.has(x.score) ||
            typeof x.bust !== 'boolean' || typeof x.finish !== 'boolean' ||
            !rec.teams[x.team].players.includes(x.player_id)) bad();
      }
    }
    // Turlar gercek bir oyunu anlatmali: bos ya da kurala aykiri kayitla galibiyet yazilamaz.
    if (!validGameLog(rec)) bad();
  };

  const prepMatch = (d, rec, user) => {
    checkMatch(d, rec);
    return {
      ...clone(rec),
      created_by: user.id,
      tournament_id: rec.tournament_id ?? null,
      tournament_slot: rec.tournament_slot ?? null,
      deleted_at: null,
      turns: clone(rec.turns || []),
    };
  };
  // Var olan maci yalniz giren ya da yonetici degistirebilir (silinmisi geri acmak dahil); giren degismez.
  const putMatch = (d, m, user) => {
    const i = d.matches.findIndex(x => x.id === m.id);
    if (i >= 0) {
      if (d.matches[i].created_by !== user.id && !user.is_admin) fail('forbidden', 'Bu maç başkasına ait');
      m.created_by = d.matches[i].created_by;
      d.matches[i] = m;
    } else d.matches.push(m);
  };

  return {
    async session() {
      const d = load();
      const id = sessionUserId();
      const u = id && d.users.find(x => x.id === id);
      return u ? toSession(d, u) : null;
    },
    async signUp(username, password, code) {
      const d = load();
      if (!validUsername(username) || typeof password !== 'string' || password.length < 6) fail('invalid', 'Geçersiz kullanıcı adı ya da şifre');
      if (!sameInvite(code, d.invite_code)) fail('invalid_invite', 'Davet kodu yanlış');
      if (d.users.some(u => normalizeName(u.username) === normalizeName(username))) fail('taken', 'Kullanıcı adı alınmış');
      const user = { id: uuid(), username: username.trim(), password, is_admin: d.users.length === 0 };
      d.users.push(user);
      save(d);
      storage.setItem(sessionKey, JSON.stringify({ userId: user.id }));
      return toSession(d, user);
    },
    async signIn(username, password) {
      const d = load();
      const u = d.users.find(x => normalizeName(x.username) === normalizeName(String(username)));
      if (!u || u.password !== password) fail('auth', 'Kullanıcı adı ya da şifre yanlış');
      storage.setItem(sessionKey, JSON.stringify({ userId: u.id }));
      return toSession(d, u);
    },
    async signOut() { storage.setItem(sessionKey, 'null'); },

    async listPlayers() {
      const d = load(); me(d);
      return clone(d.players.filter(p => !p.deleted_at));
    },
    async createPlayer({ id, name, emoji, color }) {
      const d = load(); const u = me(d);
      if (!validPlayerName(name)) fail('invalid', 'Geçersiz oyuncu adı');
      const existing = id && d.players.find(p => p.id === id);
      if (existing && sameName(existing.name, name) && !existing.deleted_at) return clone(existing);
      if (nameTaken(d, name)) fail('taken', 'Bu isim alınmış');
      const p = { id: id || uuid(), name: name.trim(), emoji, color, user_id: null, created_by: u.id, deleted_at: null };
      d.players.push(p);
      save(d);
      return clone(p);
    },
    async updatePlayer(id, patch) {
      const d = load(); const u = me(d);
      const p = livePlayer(d, id);
      if (p.user_id && p.user_id !== u.id && !u.is_admin) fail('forbidden', 'Bu oyuncu başkasına ait');
      if (patch.name !== undefined) {
        if (!validPlayerName(patch.name)) fail('invalid', 'Geçersiz oyuncu adı');
        if (nameTaken(d, patch.name, id)) fail('taken', 'Bu isim alınmış');
        p.name = patch.name.trim();
      }
      if (patch.emoji !== undefined) p.emoji = patch.emoji;
      if (patch.color !== undefined) p.color = patch.color;
      save(d);
      return clone(p);
    },
    async claimPlayer(playerId) {
      const d = load(); const u = me(d);
      const p = livePlayer(d, playerId);
      if (p.user_id) fail('conflict', 'Oyuncu zaten sahiplenilmiş');
      if (d.players.some(x => x.user_id === u.id && !x.deleted_at)) fail('conflict', 'Zaten bir oyuncun var');
      p.user_id = u.id;
      save(d);
      return clone(p);
    },
    async createOwnPlayer({ name, emoji, color }) {
      const d = load(); const u = me(d);
      if (!validPlayerName(name)) fail('invalid', 'Geçersiz oyuncu adı');
      if (d.players.some(x => x.user_id === u.id && !x.deleted_at)) fail('conflict', 'Zaten bir oyuncun var');
      if (nameTaken(d, name)) fail('taken', 'Bu isim alınmış');
      const p = { id: uuid(), name: name.trim(), emoji, color, user_id: u.id, created_by: u.id, deleted_at: null };
      d.players.push(p);
      save(d);
      return clone(p);
    },

    async listMatches() {
      const d = load(); me(d);
      return clone(d.matches);
    },
    async saveMatch(rec) {
      const d = load(); const u = me(d);
      const m = prepMatch(d, rec, u);
      // Turnuva maclari yalniz reportTournamentMatch ile girilir.
      if (m.tournament_id || m.tournament_slot) fail('invalid', 'Turnuva maçı bu yoldan kaydedilmez');
      const old = d.matches.find(x => x.id === m.id);
      if (old && old.tournament_id) fail('invalid', 'Turnuva maçı bu yoldan değiştirilmez');
      putMatch(d, m, u);
      save(d);
    },
    async deleteMatch(id) {
      const d = load(); const u = me(d);
      const m = d.matches.find(x => x.id === id) || fail('not_found', 'Maç yok');
      if (m.deleted_at) return;
      if (m.created_by !== u.id && !u.is_admin) fail('forbidden', 'Maçı yalnız giren ya da yönetici silebilir');
      const t = m.tournament_id && d.tournaments.find(x => x.id === m.tournament_id);
      if (t && t.status === 'done' && d.tournaments.some(x => x.id !== t.id && x.status === 'active')) {
        fail('conflict', 'Turnuva bitti, başka turnuva sürüyor', 'tournament_busy');
      }
      if (t && m.tournament_slot && !canDeleteMatch(t, d.matches, id)) fail('conflict', 'Sonraki turda oynanmış maç var');
      m.deleted_at = iso();
      refreshTournament(d, t);
      save(d);
    },

    async listTournaments() {
      const d = load(); me(d);
      return clone(d.tournaments);
    },
    async createTournament(t) {
      const d = load(); const u = me(d);
      if (!t || !t.name || !Array.isArray(t.teams) || t.teams.length < 3 || !t.draw || !Array.isArray(t.draw.pairs) ||
          ![1, 3].includes(t.final_best_of) || !Number.isInteger(t.start_score)) fail('invalid', 'Geçersiz turnuva');
      if (d.tournaments.some(x => x.status === 'active')) fail('conflict', 'Zaten aktif bir turnuva var');
      const rec = {
        id: t.id || uuid(), name: t.name, start_score: t.start_score, final_best_of: t.final_best_of,
        teams: clone(t.teams), draw: clone(t.draw),
        status: 'active', champion_team: null, created_by: u.id, created_at: iso(),
      };
      d.tournaments.push(rec);
      save(d);
      return clone(rec);
    },
    async cancelTournament(id) {
      const d = load();
      const u = me(d);
      const t = d.tournaments.find(x => x.id === id) || fail('not_found', 'Turnuva yok');
      if (t.created_by !== u.id && !u.is_admin) fail('forbidden', 'Turnuvayı yalnız kuran ya da yönetici iptal eder');
      if (t.status === 'active') t.status = 'cancelled';
      save(d);
    },
    async reportTournamentMatch(rec) {
      const d = load(); const u = me(d);
      const m = prepMatch(d, rec, u);
      const t = d.tournaments.find(x => x.id === m.tournament_id);
      let accepted = false;
      if (t && t.status === 'active') {
        const before = bracketState(t, d.matches.filter(x => x.id !== m.id));
        const s = before.rounds.flat().find(x => x.slot === m.tournament_slot);
        const tt = m.teams.map(x => x.tteam);
        accepted = !!s && s.playable && m.teams.length === 2 &&
          tt.every(x => s.teams.includes(x)) && tt[0] !== tt[1];
      }
      if (!accepted) { m.tournament_id = null; m.tournament_slot = null; }
      putMatch(d, m, u);
      if (accepted) refreshTournament(d, t);
      save(d);
      return { accepted };
    },
    async claimSlot(tid, slot) {
      const d = load(); const u = me(d);
      if (!d.tournaments.some(t => t.id === tid)) fail('not_found', 'Turnuva yok');
      d.claims = d.claims.filter(c => !(c.tournament_id === tid && c.slot === slot));
      d.claims.push({ tournament_id: tid, slot, user_id: u.id, claimed_at: iso() });
      save(d);
    },
    async listClaims(tid) {
      const d = load(); me(d);
      const cutoff = now().getTime() - CLAIM_TTL_MS;
      return d.claims
        .filter(c => c.tournament_id === tid && new Date(c.claimed_at).getTime() >= cutoff)
        .map(c => ({
          slot: c.slot, user_id: c.user_id,
          username: d.users.find(x => x.id === c.user_id)?.username ?? '',
          claimed_at: c.claimed_at,
        }));
    },

    async resetPassword(username, newPassword) {
      const d = load(); adminOnly(d);
      const u = d.users.find(x => normalizeName(x.username) === normalizeName(String(username))) || fail('not_found', 'Kullanıcı yok');
      if (typeof newPassword !== 'string' || newPassword.length < 6) fail('invalid', 'Şifre çok kısa');
      u.password = newPassword;
      save(d);
    },
    async setInviteCode(code) {
      const d = load(); adminOnly(d);
      if (typeof code !== 'string' || !code.trim()) fail('invalid', 'Geçersiz kod');
      d.invite_code = code.trim();
      save(d);
    },
    async mergePlayers(keepId, dropId) {
      const d = load(); adminOnly(d);
      if (keepId === dropId) fail('invalid', 'Aynı oyuncu');
      const keep = livePlayer(d, keepId), drop = livePlayer(d, dropId);
      if (keep.user_id && drop.user_id) fail('conflict', 'İkisi de bir kullanıcıya bağlı');
      const remap = ids => [...new Set(ids.map(x => (x === dropId ? keepId : x)))];
      for (const m of d.matches) {
        for (const tm of m.teams) tm.players = remap(tm.players);
        for (const turn of m.turns) if (turn.player_id === dropId) turn.player_id = keepId;
      }
      for (const t of d.tournaments) for (const tm of t.teams) tm.players = remap(tm.players);
      if (!keep.user_id && drop.user_id) keep.user_id = drop.user_id;
      drop.user_id = null;
      drop.deleted_at = iso();
      save(d);
    },
    async deletePlayer(id) {
      const d = load(); adminOnly(d);
      const p = livePlayer(d, id);
      if (d.matches.some(m => m.teams.some(tm => tm.players.includes(id)) || m.turns.some(t => t.player_id === id))) {
        fail('conflict', 'Oyuncunun maçı var');
      }
      p.deleted_at = iso();
      save(d);
    },
    async exportAll() {
      const d = load(); me(d);
      return clone({ exported_at: iso(), players: d.players, matches: d.matches, tournaments: d.tournaments });
    },
  };
}
