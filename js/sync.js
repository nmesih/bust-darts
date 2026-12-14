// Sync: onbellek (bust.cache) + gonderim sirasi (bust.queue). DOM'a ve window olaylarina dokunmaz.
//
// Is turleri: {kind:'player', player}, {kind:'match', rec}, {kind:'tmatch', rec}, {kind:'delete', id}.
// Sira sirayla islenir; 'offline' (ya da ag TypeError'u) akisi durdurur, is basta kalir.
// Diger hatalarda is atilir ve failed'a yazilir.

import { uuid, sameName } from './util.js';

const CACHE_KEY = 'bust.cache';
const QUEUE_KEY = 'bust.queue';
const clone = v => JSON.parse(JSON.stringify(v));

export function createSync({ store, storage, now = () => new Date() }) {
  const read = (k, fallback) => {
    try { const v = JSON.parse(storage.getItem(k)); return v ?? fallback; } catch (e) { return fallback; }
  };
  const write = (k, v) => { try { storage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  const cache = read(CACHE_KEY, {});
  const data = {
    players: cache.players || [], matches: cache.matches || [],
    tournaments: cache.tournaments || [], claims: cache.claims || [],
    fetchedAt: cache.fetchedAt || null,
  };
  let queue = Array.isArray(read(QUEUE_KEY, [])) ? read(QUEUE_KEY, []) : [];
  const listeners = new Set();
  const rejectedFns = new Set();

  const persistQueue = () => write(QUEUE_KEY, queue);
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (e) {} } };
  const pending = () => queue.filter(j => j.kind === 'match' || j.kind === 'tmatch').length;
  const changed = () => { persistQueue(); emit(); };

  const putMatch = rec => {
    const i = data.matches.findIndex(m => m.id === rec.id);
    if (i >= 0) data.matches[i] = rec; else data.matches.push(rec);
  };

  // Gonderilmemis yerel durumu veri uzerine yeniden uygular.
  const reapply = () => {
    for (const j of queue) {
      if (j.kind === 'player') {
        if (!data.players.some(p => p.id === j.player.id)) data.players.push(clone(j.player));
      } else if (j.kind === 'match' || j.kind === 'tmatch') {
        putMatch(clone(j.rec));
      } else if (j.kind === 'delete') {
        const m = data.matches.find(x => x.id === j.id);
        if (m && !m.deleted_at) m.deleted_at = now().toISOString();
      }
    }
  };
  reapply();

  const saveCache = () => write(CACHE_KEY, {
    players: data.players, matches: data.matches, tournaments: data.tournaments,
    claims: data.claims, fetchedAt: data.fetchedAt,
  });

  async function refresh() {
    try {
      const [players, matches, tournaments] = await Promise.all([
        store.listPlayers(), store.listMatches(), store.listTournaments(),
      ]);
      const active = tournaments.find(t => t.status === 'active');
      const claims = active ? await store.listClaims(active.id) : [];
      data.players = players; data.matches = matches; data.tournaments = tournaments;
      data.claims = claims; data.fetchedAt = now().toISOString();
      saveCache();
      reapply();
      emit();
      return true;
    } catch (e) {
      return false;
    }
  }

  function addPlayer({ name, emoji, color }) {
    const player = { id: uuid(), name, emoji, color, user_id: null, created_by: null, deleted_at: null };
    data.players.push(player);
    queue.push({ kind: 'player', player: clone(player) });
    changed();
    return player;
  }

  function finishMatch(rec) {
    const r = clone({ ...rec, deleted_at: null });
    queue = queue.filter(j => !((j.kind === 'match' || j.kind === 'tmatch') && j.rec.id === r.id));
    queue.push({ kind: r.tournament_id ? 'tmatch' : 'match', rec: r });
    putMatch(clone(r));
    changed();
  }

  function retractMatch(id) {
    const queued = queue.some(j => (j.kind === 'match' || j.kind === 'tmatch') && j.rec.id === id);
    if (queued) queue = queue.filter(j => !((j.kind === 'match' || j.kind === 'tmatch') && j.rec.id === id));
    else queue.push({ kind: 'delete', id });
    const m = data.matches.find(x => x.id === id);
    if (m) m.deleted_at = now().toISOString();
    changed();
  }

  const remapId = (from, to) => {
    const fix = rec => {
      for (const t of rec.teams) t.players = t.players.map(p => (p === from ? to : p));
      for (const t of rec.turns || []) if (t.player_id === from) t.player_id = to;
    };
    for (const j of queue) if (j.rec) fix(j.rec);
    for (const m of data.matches) fix(m);
  };

  const isStop = e => (e && e.name === 'StoreError' && e.code === 'offline')
    || (e && e.name !== 'StoreError' && e instanceof TypeError);

  async function runJob(j, out) {
    if (j.kind === 'player') {
      try {
        await store.createPlayer(j.player);
        out.sent++;
      } catch (e) {
        if (!(e && e.code === 'taken')) throw e;
        const server = await store.listPlayers();
        const found = server.find(p => sameName(p.name, j.player.name));
        if (!found) throw e;
        remapId(j.player.id, found.id);
        data.players = data.players.filter(p => p.id !== j.player.id);
        if (!data.players.some(p => p.id === found.id)) data.players.push(found);
        out.sent++;
      }
    } else if (j.kind === 'match') {
      await store.saveMatch(j.rec);
      out.sent++;
    } else if (j.kind === 'tmatch') {
      const res = await store.reportTournamentMatch(j.rec);
      if (res && res.accepted === false) out.rejected.push(j.rec.id); else out.sent++;
    } else if (j.kind === 'delete') {
      try { await store.deleteMatch(j.id); } catch (e) { if (!(e && e.code === 'not_found')) throw e; }
      out.sent++;
    }
  }

  let inflight = null;
  function flush() {
    if (inflight) return inflight;
    inflight = (async () => {
      await null; // finally, atamadan once calisip inflight'i takili birakmasin
      const out = { sent: 0, failed: [], rejected: [] };
      try {
        while (queue.length) {
          const j = queue[0];
          try {
            await runJob(j, out);
          } catch (e) {
            if (isStop(e)) break;
            out.failed.push({ kind: j.kind, id: j.rec ? j.rec.id : j.id || j.player.id, code: e && e.code ? e.code : 'error', message: e && e.message });
          }
          queue = queue.filter(x => x !== j);
          changed();
        }
        if (out.sent || out.rejected.length) await refresh();
        if (out.rejected.length) for (const fn of [...rejectedFns]) { try { fn(out.rejected.slice()); } catch (e) {} }
      } finally {
        inflight = null;
      }
      return out;
    })();
    return inflight;
  }

  return {
    data, refresh, addPlayer, finishMatch, retractMatch, flush, pending,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Sunucunun kabul etmedigi turnuva maclari icin (maç ligde kalir): fn(matchIds[]).
    onRejected(fn) { rejectedFns.add(fn); return () => rejectedFns.delete(fn); },
  };
}
