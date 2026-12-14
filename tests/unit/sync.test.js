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
  turns: [{ seq: 0, team: 0, player_id: p1, round: 1, score: 301, bust: false, finish: true }],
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
