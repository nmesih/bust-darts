import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, StoreError } from '../../js/store-memory.js';
import { createSync } from '../../js/sync.js';
import { leaderboard } from '../../js/stats.js';

const fakeStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
const NOW = new Date('2026-12-14T10:00:00Z');
const now = () => NOW;
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

// MemoryStore sarmalayici: flag.offline iken async metotlar StoreError('offline') firlatir.
const offlineable = store => {
  const flag = { offline: false };
  const proxy = new Proxy(store, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      return async (...a) => { if (flag.offline) throw new StoreError('offline'); return v.apply(t, a); };
    },
  });
  return { store: proxy, flag };
};

const setup = async () => {
  const storage = fakeStorage();
  const raw = createMemoryStore({ storage, sessionKey: 's1' });
  await raw.signUp('test_admin', 'sifre123', 'DENEME');
  const { store, flag } = offlineable(raw);
  return { storage, raw, store, flag };
};

const mkMatch = (n, p1, p2, extra = {}) => ({
  id: id(n), played_at: NOW.toISOString(), start_score: 301,
  teams: [{ name: 'A', players: [p1] }, { name: 'B', players: [p2] }],
  winner_team: 0, created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null,
  turns: [{ seq: 0, team: 0, player_id: p1, round: 1, score: 100, bust: false, finish: true }],
  ...extra,
});

test('queue survives reload', async () => {
  const { storage, raw, store, flag } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  flag.offline = true;
  const s1 = createSync({ store, storage, now });
  s1.finishMatch(mkMatch(10, p1.id, p2.id));
  assert.equal(s1.pending(), 1);
  assert.equal(s1.data.matches.length, 1);
  const s2 = createSync({ store, storage, now });
  assert.equal(s2.pending(), 1);
  assert.equal(s2.data.matches.length, 1);
  assert.deepEqual(await s2.flush(), { sent: 0, failed: [], rejected: [] });
  assert.equal(s2.pending(), 1);
  flag.offline = false;
  const r = await s2.flush();
  assert.equal(r.sent, 1);
  assert.equal(s2.pending(), 0);
  assert.equal((await raw.listMatches()).length, 1);
});

test('offline new player merges with existing same name', async () => {
  const { storage, raw, store, flag } = await setup();
  const ali = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const veli = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  await sync.refresh();
  flag.offline = true;
  const dup = sync.addPlayer({ name: 'ALİ', emoji: 'y', color: '#000' });
  assert.ok(sync.data.players.some(p => p.id === dup.id));
  sync.finishMatch(mkMatch(10, dup.id, veli.id));
  flag.offline = false;
  const r = await sync.flush();
  assert.deepEqual(r.failed, []);
  const ms = await raw.listMatches();
  assert.equal(ms.length, 1);
  assert.equal(ms[0].teams[0].players[0], ali.id);
  assert.equal(ms[0].turns[0].player_id, ali.id);
  assert.equal((await raw.listPlayers()).length, 2);
  assert.ok(!sync.data.players.some(p => p.id === dup.id));
  assert.equal(sync.data.matches[0].teams[0].players[0], ali.id);
});

test('undo after send deletes then resaves', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  const rec = mkMatch(10, p1.id, p2.id);
  sync.finishMatch(rec);
  await sync.flush();
  sync.retractMatch(rec.id);
  assert.ok(sync.data.matches.find(m => m.id === rec.id).deleted_at);
  assert.equal(sync.pending(), 0);
  await sync.flush();
  assert.ok((await raw.listMatches())[0].deleted_at);
  sync.finishMatch(rec);
  assert.equal(sync.data.matches.find(m => m.id === rec.id).deleted_at, null);
  await sync.flush();
  const ms = (await raw.listMatches()).filter(m => !m.deleted_at);
  assert.equal(ms.length, 1);
  await sync.refresh();
  const lb = leaderboard(sync.data.matches.filter(m => !m.deleted_at), sync.data.players, 'all', NOW);
  assert.equal([...lb.ranked, ...lb.few].find(x => x.player.id === p1.id).played, 1);
});

test('retract of a still queued match just removes the job', async () => {
  const { storage, raw, store, flag } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  flag.offline = true;
  const sync = createSync({ store, storage, now });
  sync.finishMatch(mkMatch(10, p1.id, p2.id));
  sync.retractMatch(id(10));
  assert.equal(sync.pending(), 0);
  flag.offline = false;
  assert.equal((await sync.flush()).sent, 0);
  assert.equal((await raw.listMatches()).length, 0);
});

test('refresh failure keeps cache', async () => {
  const { storage, raw, store, flag } = await setup();
  await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  assert.equal(sync.data.fetchedAt, null);
  assert.equal(await sync.refresh(), true);
  assert.equal(sync.data.players.length, 1);
  assert.equal(sync.data.fetchedAt, NOW.toISOString());
  flag.offline = true;
  assert.equal(await sync.refresh(), false);
  assert.equal(sync.data.players.length, 1);
  const again = createSync({ store, storage, now });
  assert.equal(again.data.players.length, 1);
  assert.equal(again.data.fetchedAt, NOW.toISOString());
});

test('unsent local state stays visible after refresh', async () => {
  const { storage, raw, store, flag } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  flag.offline = true;
  const np = sync.addPlayer({ name: 'Yeni', emoji: 'y', color: '#000' });
  sync.finishMatch(mkMatch(10, p1.id, np.id));
  flag.offline = false;
  // flush yerine yalniz refresh: kuyruk dolu kalir
  await sync.refresh();
  assert.ok(sync.data.players.some(p => p.id === np.id));
  assert.equal(sync.data.matches.length, 1);
});

test('rejected tournament result reported', async () => {
  const { storage, raw, store } = await setup();
  const ps = [];
  for (let i = 1; i <= 4; i++) ps.push(await raw.createPlayer({ id: id(i), name: 'P' + i, emoji: 'x', color: '#fff' }));
  const sync = createSync({ store, storage, now });
  const rec = mkMatch(20, ps[0].id, ps[1].id, { tournament_id: id(99), tournament_slot: 'r1m0' });
  sync.finishMatch(rec);
  assert.equal(sync.pending(), 1);
  const wrapped = { ...store, reportTournamentMatch: async () => ({ accepted: false }) };
  const s2 = createSync({ store: new Proxy(store, { get: (t, k) => (k === 'reportTournamentMatch' ? wrapped.reportTournamentMatch : t[k]) }), storage, now });
  const seen = [];
  s2.onRejected(ids => seen.push(ids));
  const r = await s2.flush();
  assert.deepEqual(r.rejected, [rec.id]);
  assert.deepEqual(seen, [[rec.id]]);
  assert.equal(s2.pending(), 0);
});

test('other errors drop the job and are recorded; concurrent flush shares promise', async () => {
  const { storage, raw, store } = await setup();
  const bad = new Proxy(store, { get: (t, k) => (k === 'saveMatch' ? async () => { throw new StoreError('invalid'); } : t[k]) });
  const sync = createSync({ store: bad, storage, now });
  sync.finishMatch(mkMatch(10, id(1), id(2)));
  const a = sync.flush(), b = sync.flush();
  assert.equal(a, b);
  const r = await a;
  assert.equal(sync.pending(), 0);
  assert.equal(r.failed.length, 1);
  assert.equal(r.failed[0].code, 'invalid');
  assert.equal(r.sent, 0);
});

test('onChange fires and unsubscribes', async () => {
  const { storage, store } = await setup();
  const sync = createSync({ store, storage, now });
  let n = 0;
  const off = sync.onChange(() => { n++; });
  sync.addPlayer({ name: 'Ali', emoji: 'x', color: '#fff' });
  assert.ok(n > 0);
  off();
  const k = n;
  sync.addPlayer({ name: 'Veli', emoji: 'x', color: '#fff' });
  assert.equal(n, k);
});

test('flush on empty queue does not wedge later flushes', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  assert.deepEqual(await sync.flush(), { sent: 0, failed: [], rejected: [] });
  sync.finishMatch(mkMatch(10, p1.id, p2.id));
  assert.equal((await sync.flush()).sent, 1);
  assert.equal(sync.pending(), 0);
});

test('back-to-back flush on empty queue shares one run and the next flush works', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  const a = sync.flush(), b = sync.flush();
  assert.equal(a, b);
  await a;
  sync.finishMatch(mkMatch(10, p1.id, p2.id));
  assert.equal((await sync.flush()).sent, 1);
});

test('auth error keeps the job queued and does not record a failure (I3)', async () => {
  const { storage, raw, store } = await setup();
  let authFail = true;
  const s2 = new Proxy(store, { get: (t, k) => (k === 'saveMatch' ? async (...a) => { if (authFail) throw new StoreError('auth'); return t.saveMatch(...a); } : t[k]) });
  const sync = createSync({ store: s2, storage, now });
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  sync.finishMatch(mkMatch(10, p1.id, p2.id));
  const r = await sync.flush();
  assert.equal(r.sent, 0);
  assert.equal(sync.pending(), 1);
  assert.equal(sync.statusOf(id(10)), 'queued');
  assert.equal(sync.failedCount(), 0);
  authFail = false;
  assert.equal((await sync.flush()).sent, 1);
  assert.equal(sync.statusOf(id(10)), 'sent');
});

test('permanently rejected match is recorded in bust.failed and survives reload (I3)', async () => {
  const { storage, store } = await setup();
  const bad = new Proxy(store, { get: (t, k) => (k === 'saveMatch' ? async () => { throw new StoreError('invalid'); } : t[k]) });
  const sync = createSync({ store: bad, storage, now });
  assert.equal(sync.statusOf(id(10)), 'sent');
  sync.finishMatch(mkMatch(10, id(1), id(2)));
  assert.equal(sync.statusOf(id(10)), 'queued');
  await sync.flush();
  assert.equal(sync.statusOf(id(10)), 'failed');
  assert.equal(sync.failedCount(), 1);
  assert.equal(createSync({ store: bad, storage, now }).statusOf(id(10)), 'failed');
  // failed match is not shown as counted after the follow-up refresh (M7)
  assert.equal(sync.data.matches.some(m => m.id === id(10)), false);
  sync.clearFailed();
  assert.equal(sync.failedCount(), 0);
});

test('unknown error is retried and dropped after MAX_TRIES (I3)', async () => {
  const { storage, store } = await setup();
  const bad = new Proxy(store, { get: (t, k) => (k === 'saveMatch' ? async () => { throw new Error('boom'); } : t[k]) });
  const sync = createSync({ store: bad, storage, now });
  sync.finishMatch(mkMatch(10, id(1), id(2)));
  for (let i = 0; i < 4; i++) { await sync.flush(); assert.equal(sync.pending(), 1); }
  await sync.flush();
  assert.equal(sync.pending(), 0);
  assert.equal(sync.statusOf(id(10)), 'failed');
});

// saveMatch gecikmeli: gonderim sirasinda olusan olaylari simule eder.
const slowSave = (store, ms) => new Proxy(store, { get: (t, k) => (k === 'saveMatch' ? async (...a) => { await new Promise(r => setTimeout(r, ms)); return t.saveMatch(...a); } : t[k]) });

test('retract while the send is in flight ends with the server copy deleted (I4)', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store: slowSave(store, 40), storage, now });
  const rec = mkMatch(10, p1.id, p2.id);
  sync.finishMatch(rec);
  const f = sync.flush();
  await new Promise(r => setTimeout(r, 10));
  sync.retractMatch(rec.id);
  await f;
  const server = await raw.listMatches();
  assert.equal(server.length, 1);
  assert.ok(server[0].deleted_at);
  assert.equal(sync.pending(), 0);
  await sync.refresh();
  const lb = leaderboard(sync.data.matches.filter(m => !m.deleted_at), sync.data.players, 'all', NOW);
  assert.equal([...lb.ranked, ...lb.few].find(x => x.player.id === p1.id)?.played ?? 0, 0);
});

test('retract and re-finish while the send is in flight keeps one live match (I4)', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const sync = createSync({ store: slowSave(store, 40), storage, now });
  const rec = mkMatch(10, p1.id, p2.id);
  sync.finishMatch(rec);
  const f = sync.flush();
  await new Promise(r => setTimeout(r, 10));
  sync.retractMatch(rec.id);
  sync.finishMatch(rec);
  await f;
  const live = (await raw.listMatches()).filter(m => !m.deleted_at);
  assert.equal(live.length, 1);
});

test('onRemap reports the old and new id when an offline guest merges (I5)', async () => {
  const { storage, raw, store, flag } = await setup();
  const ali = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const sync = createSync({ store, storage, now });
  await sync.refresh();
  flag.offline = true;
  const dup = sync.addPlayer({ name: 'ALİ', emoji: 'y', color: '#000' });
  flag.offline = false;
  const seen = [];
  const off = sync.onRemap((from, to) => seen.push([from, to]));
  await sync.flush();
  assert.deepEqual(seen, [[dup.id, ali.id]]);
  off();
});

test('refreshIfStale throttles and refresh failure flips state.refreshOk (I2)', async () => {
  const { storage, store, flag } = await setup();
  let t = NOW.getTime();
  const sync = createSync({ store, storage, now: () => new Date(t) });
  assert.equal(await sync.refreshIfStale(60000), true);
  t += 30000;
  assert.equal(await sync.refreshIfStale(60000), null);
  t += 31000;
  flag.offline = true;
  assert.equal(await sync.refreshIfStale(60000), false);
  assert.equal(sync.state.refreshOk, false);
  flag.offline = false;
  await sync.refresh();
  assert.equal(sync.state.refreshOk, true);
});

test('refresh that overlaps a flush does not leave stale data (I2 regression)', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  // listMatches okur, sonra gecikir: gonderimden once okunan eski liste gec gelir.
  const slowList = new Proxy(store, { get: (t, k) => (k === 'listMatches' ? async () => { const r = await t.listMatches(); await new Promise(res => setTimeout(res, 40)); return r; } : t[k]) });
  const sync = createSync({ store: slowList, storage, now });
  const early = sync.refresh();
  sync.finishMatch(mkMatch(10, p1.id, p2.id));
  await sync.flush();
  await early;
  assert.equal(sync.data.matches.filter(m => !m.deleted_at).length, 1);
  assert.equal((await raw.listMatches()).length, 1);
});

test('rate_limited keeps the match queued like offline (M3)', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  let limited = true;
  const limiter = new Proxy(store, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      return async (...a) => { if (limited) throw new StoreError('rate_limited'); return v.apply(t, a); };
    },
  });
  const s = createSync({ store: limiter, storage, now });
  s.finishMatch(mkMatch(10, p1.id, p2.id));
  for (let i = 0; i < 8; i++) assert.deepEqual(await s.flush(), { sent: 0, failed: [], rejected: [] });
  assert.equal(s.pending(), 1);
  assert.equal(s.statusOf(id(10)), 'queued');
  limited = false;
  const r = await s.flush();
  assert.equal(r.sent, 1);
  assert.equal(s.pending(), 0);
});

test('Q7: queued jobs carry the user id and only that user sends them', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const a = createSync({ store, storage, now, userId: 'user-a' });
  a.finishMatch(mkMatch(10, p1.id, p2.id));
  assert.equal(JSON.parse(storage.getItem('bust.queue'))[0].userId, 'user-a');
  assert.equal(a.pending(), 1);
  // baska kullanici ayni telefonda: kuyrukta bekler, sayilmaz, gonderilmez
  const b = createSync({ store, storage, now, userId: 'user-b' });
  assert.equal(b.pending(), 0);
  assert.deepEqual(await b.flush(), { sent: 0, failed: [], rejected: [] });
  assert.equal(JSON.parse(storage.getItem('bust.queue')).length, 1);
  assert.equal((await raw.listMatches()).length, 0);
  // B kendi isini gonderirken A'nin isi yerinde kalir
  b.finishMatch(mkMatch(11, p1.id, p2.id));
  assert.equal(b.pending(), 1);
  assert.equal((await b.flush()).sent, 1);
  assert.deepEqual(JSON.parse(storage.getItem('bust.queue')).map(j => j.rec.id), [id(10)]);
  // A geri gelince kendi isi gider
  const a2 = createSync({ store, storage, now, userId: 'user-a' });
  assert.equal(a2.pending(), 1);
  assert.equal((await a2.flush()).sent, 1);
  assert.equal(JSON.parse(storage.getItem('bust.queue')).length, 0);
});

test('Q7: jobs without a user id (old queue) go out with the current session', async () => {
  const { storage, raw, store } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  storage.setItem('bust.queue', JSON.stringify([{ kind: 'match', rec: mkMatch(10, p1.id, p2.id) }]));
  const s = createSync({ store, storage, now, userId: 'user-z' });
  assert.equal(s.pending(), 1);
  assert.equal((await s.flush()).sent, 1);
});

// Q8: sinirli kotali depo
const quotaStorage = limit => {
  const m = new Map();
  const size = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0);
  return {
    m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      const old = m.has(k) ? m.get(k).length + k.length : 0;
      if (size() - old + k.length + String(v).length > limit) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: k => { m.delete(k); },
  };
};

test('Q8: a full store drops the cache so the queue is written, and the queue is saved before the cache', async () => {
  const { raw, store, flag } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const storage = quotaStorage(2500);
  storage.setItem('bust.cache', JSON.stringify({ players: [], matches: [], pad: 'x'.repeat(2000) }));
  const s = createSync({ store, storage, now, userId: 'u' });
  flag.offline = true;
  s.finishMatch(mkMatch(1, p1.id, p2.id));
  assert.equal(storage.getItem('bust.cache'), null);
  assert.equal(JSON.parse(storage.getItem('bust.queue')).length, 1);
});

test('Q8: an unwritable queue is reported once, not on every write', async () => {
  const { util } = { util: await import('../../js/util.js') };
  const seen = [];
  util.onWriteFail(k => seen.push(k));
  const { raw, store, flag } = await setup();
  const p1 = await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const p2 = await raw.createPlayer({ id: id(2), name: 'Veli', emoji: 'x', color: '#fff' });
  const s = createSync({ store, storage: quotaStorage(10), now, userId: 'u' });
  flag.offline = true;
  s.finishMatch(mkMatch(1, p1.id, p2.id));
  s.finishMatch(mkMatch(2, p1.id, p2.id));
  assert.deepEqual(seen, ['bust.queue']);
  util.onWriteFail(null);
});

test('Q8: an unwritable cache is removed instead of leaving a stale copy', async () => {
  const { raw, store } = await setup();
  await raw.createPlayer({ id: id(1), name: 'Ali', emoji: 'x', color: '#fff' });
  const storage = quotaStorage(250);
  storage.m.set('bust.cache', JSON.stringify({ players: [], pad: 'y'.repeat(300) }));
  const s = createSync({ store, storage, now, userId: 'u' });
  await s.refresh();
  assert.equal(storage.getItem('bust.cache'), null);
});
