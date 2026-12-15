// Sync: onbellek (bust.cache) + gonderim sirasi (bust.queue). DOM'a ve window olaylarina dokunmaz.
//
// Is turleri: {kind:'player', player}, {kind:'match', rec}, {kind:'tmatch', rec}, {kind:'delete', id}.
// Sira sirayla islenir; 'offline' / 'rate_limited' (ya da ag TypeError'u) akisi durdurur, is basta kalir.
// Kalici hatalarda (invalid/conflict/forbidden/not_found) is atilir ve 'bust.failed'a yazilir; auth ve bilinmeyen
// hatalarda is sirada kalir, akis durur (bilinmeyenlerde MAX_TRIES denemeden sonra atilir).
// Her is, siraya giren kullanicinin userId'sini tasir; yalniz oturumdaki kullanicinin isleri gonderilir ve sayilir,
// digerleri o kisi tekrar girene kadar bekler. userId'si olmayan eski isler mevcut oturumla gider.

import { uuid, sameName, setWithRoom, reportWrite, CRITICAL_KEYS } from './util.js';

const CACHE_KEY = 'bust.cache';
const QUEUE_KEY = 'bust.queue';
const FAILED_KEY = 'bust.failed';
const PERMANENT = new Set(['invalid', 'conflict', 'forbidden', 'not_found']);
const MAX_TRIES = 5;
const REFRESH_MIN_MS = 60000;
const clone = v => JSON.parse(JSON.stringify(v));

export function createSync({ store, storage, now = () => new Date(), userId = null }) {
  const read = (k, fallback) => {
    try { const v = JSON.parse(storage.getItem(k)); return v ?? fallback; } catch (e) { return fallback; }
  };
  // Basari ise true. Dolu depoda once onbellek silinip kuyruk bir kez daha denenir; kuyruk yazilamazsa kullaniciya bildirilir.
  const write = (k, v) => {
    let ok = false;
    try { ok = setWithRoom(storage, k, JSON.stringify(v)); } catch (e) { ok = false; }
    if (CRITICAL_KEYS.includes(k)) reportWrite(k, ok);
    return ok;
  };

  const cache = read(CACHE_KEY, {});
  const data = {
    players: cache.players || [], matches: cache.matches || [],
    tournaments: cache.tournaments || [], claims: cache.claims || [],
    fetchedAt: cache.fetchedAt || null,
  };
  let queue = Array.isArray(read(QUEUE_KEY, [])) ? read(QUEUE_KEY, []) : [];
  let failedList = Array.isArray(read(FAILED_KEY, [])) ? read(FAILED_KEY, []) : [];
  const listeners = new Set();
  const rejectedFns = new Set();
  const remapFns = new Set();
  const isM = j => j.kind === 'match' || j.kind === 'tmatch';
  let running = null; // gonderimi suren is
  let lastTry = 0;
  const state = { refreshOk: true };

  const persistQueue = () => write(QUEUE_KEY, queue);
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (e) {} } };
  const mine = j => !userId || !j.userId || j.userId === userId;
  const enqueue = j => { if (userId) j.userId = userId; queue.push(j); };
  const pending = () => queue.filter(j => isM(j) && mine(j)).length;
  const persistFailed = () => write(FAILED_KEY, failedList);
  const changed = () => { persistQueue(); emit(); };

  const putMatch = rec => {
    const i = data.matches.findIndex(m => m.id === rec.id);
    if (i >= 0) data.matches[i] = rec; else data.matches.push(rec);
  };

  // Gonderilmemis yerel durumu veri uzerine yeniden uygular.
  const reapply = () => {
    for (const j of queue) {
      if (!mine(j)) continue;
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

  // Kuyruk once yazilir: onbellek dolarsa kuyruktan once yer acilir, gonderilmemis mac kaybolmaz.
  const saveCache = () => { persistQueue(); return write(CACHE_KEY, {
    players: data.players, matches: data.matches, tournaments: data.tournaments,
    claims: data.claims, fetchedAt: data.fetchedAt,
  }); };

  // Ayni anda tek yenileme; calisirken gelen istek, eski okumaya guvenmeden bir tur daha calistirir.
  let refreshing = null, rerun = false;
  function refresh() {
    if (refreshing) { rerun = true; return refreshing; }
    refreshing = (async () => {
      let ok;
      do { rerun = false; ok = await doRefresh(); } while (rerun);
      return ok;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  // Son denemeden beri minMs gecmediyse hicbir sey yapmaz.
  function refreshIfStale(minMs = REFRESH_MIN_MS) {
    if (refreshing || now().getTime() - lastTry < minMs) return refreshing || Promise.resolve(null);
    return refresh();
  }

  async function doRefresh() {
    lastTry = now().getTime();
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
      state.refreshOk = true;
      emit();
      return true;
    } catch (e) {
      state.refreshOk = false;
      emit();
      return false;
    }
  }

  function addPlayer({ name, emoji, color }) {
    const player = { id: uuid(), name, emoji, color, user_id: null, created_by: null, deleted_at: null };
    data.players.push(player);
    enqueue({ kind: 'player', player: clone(player) });
    changed();
    return player;
  }

  function finishMatch(rec) {
    const r = clone({ ...rec, deleted_at: null });
    // Gonderimi suren is kalir (sonradan gelen is onun ustune yazar); digerleri yenilenir.
    queue = queue.filter(j => !(isM(j) && j.rec.id === r.id && j !== running));
    failedList = failedList.filter(f => f.id !== r.id);
    persistFailed();
    enqueue({ kind: r.tournament_id ? 'tmatch' : 'match', rec: r });
    putMatch(clone(r));
    changed();
  }

  function retractMatch(id) {
    const before = queue.length;
    queue = queue.filter(j => !(isM(j) && j.rec.id === id && j !== running));
    const removed = before - queue.length;
    const inflight = !!running && isM(running) && running.rec.id === id && queue.includes(running);
    // Zaten gonderilmis ya da su an gonderilen mac icin silme isi, gonderimden sonra calisir.
    if (!removed || inflight) enqueue({ kind: 'delete', id });
    failedList = failedList.filter(f => f.id !== id);
    persistFailed();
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
    for (const fn of [...remapFns]) { try { fn(from, to); } catch (e) {} }
  };

  const isStop = e => (e && e.name === 'StoreError' && (e.code === 'offline' || e.code === 'rate_limited'))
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
        for (let j = queue.find(mine); j; j = queue.find(mine)) {
          running = j;
          try {
            await runJob(j, out);
          } catch (e) {
            if (isStop(e)) break;
            const code = e && e.code ? e.code : 'error';
            if (!PERMANENT.has(code)) {
              // Gecici ya da oturum hatasi: is sirada kalir, akis durur. Bilinmeyen hata tekrarlanirsa atilir.
              j.tries = (j.tries || 0) + (code === 'auth' ? 0 : 1);
              if (j.tries < MAX_TRIES) { changed(); break; }
            }
            const f = { kind: j.kind, id: j.rec ? j.rec.id : j.id || j.player.id, code, message: e && e.message };
            out.failed.push(f);
            if (j.kind !== 'delete') { failedList.push(f); persistFailed(); }
          } finally {
            running = null;
          }
          queue = queue.filter(x => x !== j);
          changed();
        }
        if (out.sent || out.rejected.length || out.failed.length) await refresh();
        if (out.rejected.length) for (const fn of [...rejectedFns]) { try { fn(out.rejected.slice()); } catch (e) {} }
      } finally {
        inflight = null;
      }
      return out;
    })();
    return inflight;
  }

  return {
    data, state, refresh, refreshIfStale, addPlayer, finishMatch, retractMatch, flush, pending,
    // Mac kaydinin durumu: 'queued' (gonderilmeyi bekliyor) | 'failed' (atildi) | 'sent'.
    statusOf(id) {
      if (queue.some(j => isM(j) && j.rec.id === id)) return 'queued';
      return failedList.some(f => f.id === id) ? 'failed' : 'sent';
    },
    failedCount: () => failedList.length,
    failed: () => failedList.slice(),
    clearFailed() { failedList = []; persistFailed(); emit(); },
    // Cevrimdisi misafir sunucudaki oyuncuyla birlesince cagrilir: fn(eskiId, yeniId).
    onRemap(fn) { remapFns.add(fn); return () => remapFns.delete(fn); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Sunucunun kabul etmedigi turnuva maclari icin (maç ligde kalir): fn(matchIds[]).
    onRejected(fn) { rejectedFns.add(fn); return () => rejectedFns.delete(fn); },
  };
}
