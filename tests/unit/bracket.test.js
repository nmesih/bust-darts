import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDraw, roundsOf, slotId, finalSlot, bracketState, canDeleteMatch, seriesLabel, championDate, activeClaim } from '../../js/bracket.js';

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let n = 0;
function tour(pairs, { size = pairs.length * 2, bo = 1, teamCount } = {}) {
  const tc = teamCount ?? pairs.flat().filter(x => x !== null).length;
  return {
    id: 't1', name: 'T', start_score: 301, final_best_of: bo,
    teams: Array.from({ length: tc }, (_, i) => ({ name: 'K' + i, players: ['p' + i] })),
    draw: { size, pairs }, status: 'active', champion_team: null, created_by: 'u', created_at: '2026-12-14T10:00:00Z',
  };
}
// tteam indexes; winner is a tteam index
function mm(slot, a, b, winner, { at, deleted = null, tid = 't1' } = {}) {
  const i = n++;
  return {
    id: 'm' + i, played_at: at ?? new Date(Date.UTC(2026, 11, 14, 10, 0, i)).toISOString(), start_score: 301,
    teams: [{ name: 'K' + a, players: ['p' + a], tteam: a }, { name: 'K' + b, players: ['p' + b], tteam: b }],
    winner_team: winner === a ? 0 : 1, created_by: null,
    tournament_id: tid, tournament_slot: slot, deleted_at: deleted, turns: [],
  };
}

test('draw sizes', () => {
  const cases = [[3, 4, 1], [5, 8, 3], [6, 8, 2], [7, 8, 1], [8, 8, 0], [16, 16, 0]];
  for (const [tc, size, byes] of cases) {
    const d = makeDraw(tc, prng(tc));
    assert.equal(d.size, size, 'size for ' + tc);
    assert.equal(d.pairs.length, size / 2);
    assert.equal(d.pairs.flat().filter(x => x === null).length, byes, 'byes for ' + tc);
  }
  assert.throws(() => makeDraw(2));
  assert.throws(() => makeDraw(1));
});

test('helpers', () => {
  assert.equal(roundsOf(4), 2);
  assert.equal(roundsOf(16), 4);
  assert.equal(slotId(1, 0), 'r1m0');
  assert.equal(slotId(3, 2), 'r3m2');
  assert.equal(finalSlot(8), 'r3m0');
  assert.equal(finalSlot(4), 'r2m0');
});

test('byes never meet and every team appears once', () => {
  for (let tc = 3; tc <= 16; tc++) {
    for (let seed = 1; seed <= 50; seed++) {
      const d = makeDraw(tc, prng(seed * 1000 + tc));
      for (const [a, b] of d.pairs) assert.ok(a !== null || b !== null, 'two byes met');
      const ids = d.pairs.flat().filter(x => x !== null).sort((x, y) => x - y);
      assert.deepEqual(ids, Array.from({ length: tc }, (_, i) => i));
    }
  }
});

test('draw is shuffled by rng', () => {
  const seen = new Set();
  for (let s = 1; s <= 20; s++) seen.add(JSON.stringify(makeDraw(8, prng(s)).pairs));
  assert.ok(seen.size > 1);
});

test('bye advances automatically', () => {
  const t = tour([[0, null], [1, 2]], { size: 4 });
  const { rounds, champion } = bracketState(t, []);
  assert.equal(rounds.length, 2);
  assert.equal(rounds[0][0].bye, true);
  assert.equal(rounds[0][0].winner, 0);
  assert.equal(rounds[0][0].playable, false);
  assert.equal(rounds[0][1].playable, true);
  assert.equal(rounds[1][0].slot, 'r2m0');
  assert.deepEqual(rounds[1][0].teams, [0, null]);
  assert.equal(rounds[1][0].playable, false);
  assert.equal(champion, null);
});

test('winner advances to next round slot', () => {
  const t = tour([[0, 1], [2, 3]]);
  const m = mm('r1m1', 2, 3, 3);
  const { rounds } = bracketState(t, [m]);
  assert.equal(rounds[0][1].winner, 3);
  assert.deepEqual(rounds[0][1].matchIds, [m.id]);
  assert.deepEqual(rounds[1][0].teams, [null, 3]);
  assert.equal(rounds[1][0].playable, false);
  const m0 = mm('r1m0', 0, 1, 0);
  const s2 = bracketState(t, [m, m0]);
  assert.deepEqual(s2.rounds[1][0].teams, [0, 3]);
  assert.equal(s2.rounds[1][0].playable, true);
});

test('final best of three needs two wins', () => {
  const t = tour([[0, 1], [2, 3]], { bo: 3 });
  const base = [mm('r1m0', 0, 1, 0), mm('r1m1', 2, 3, 2)];
  assert.equal(bracketState(t, base).rounds[1][0].bestOf, 3);
  assert.equal(bracketState(t, base).rounds[0][0].bestOf, 1);
  const f1 = mm('r2m0', 0, 2, 0);
  let s = bracketState(t, [...base, f1]).rounds[1][0];
  assert.deepEqual(s.wins, [1, 0]);
  assert.equal(s.winner, null);
  assert.equal(s.playable, true);
  assert.equal(seriesLabel(s), '1-0');
  const f2 = mm('r2m0', 2, 0, 2);
  s = bracketState(t, [...base, f1, f2]).rounds[1][0];
  assert.deepEqual(s.wins, [1, 1]);
  assert.equal(s.winner, null);
  const f3 = mm('r2m0', 0, 2, 2);
  const st = bracketState(t, [...base, f1, f2, f3]);
  assert.equal(st.rounds[1][0].winner, 2);
  assert.equal(st.rounds[1][0].playable, false);
  assert.equal(st.champion, 2);
});

test('seriesLabel empty for best of one', () => {
  const s = bracketState(tour([[0, 1], [2, 3]]), []).rounds[0][0];
  assert.equal(seriesLabel(s), '');
});

test('extra matches after decision are ignored', () => {
  const t = tour([[0, 1], [2, 3]], { bo: 3 });
  const base = [mm('r1m0', 0, 1, 0), mm('r1m1', 2, 3, 2)];
  const f = [mm('r2m0', 0, 2, 0), mm('r2m0', 0, 2, 0), mm('r2m0', 0, 2, 2)];
  const s = bracketState(t, [...base, ...f]).rounds[1][0];
  assert.deepEqual(s.wins, [2, 0]);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.matchIds, [f[0].id, f[1].id]);
  // extra after a bo1 decision
  const extra = mm('r1m0', 1, 0, 1);
  const r = bracketState(t, [...base, extra]).rounds[0][0];
  assert.equal(r.winner, 0);
  assert.deepEqual(r.matchIds, [base[0].id]);
});

test('matches count in played_at order regardless of array order', () => {
  const t = tour([[0, 1], [2, 3]]);
  const late = mm('r1m0', 0, 1, 1, { at: '2026-12-14T12:00:00Z' });
  const early = mm('r1m0', 0, 1, 0, { at: '2026-12-14T11:00:00Z' });
  assert.equal(bracketState(t, [late, early]).rounds[0][0].winner, 0);
});

test('champion set when final decided', () => {
  const t = tour([[0, 1], [2, 3]]);
  const ms = [mm('r1m0', 0, 1, 1), mm('r1m1', 2, 3, 2), mm('r2m0', 1, 2, 1)];
  const st = bracketState(t, ms);
  assert.equal(st.champion, 1);
  assert.equal(st.rounds[1][0].winner, 1);
});

test('champion with bye in 3 team draw', () => {
  const t = tour([[0, null], [1, 2]], { size: 4 });
  const st = bracketState(t, [mm('r1m1', 1, 2, 2), mm('r2m0', 0, 2, 0)]);
  assert.equal(st.champion, 0);
});

test('deleted match reopens slot', () => {
  const t = tour([[0, 1], [2, 3]]);
  const a = mm('r1m0', 0, 1, 0);
  const b = mm('r1m1', 2, 3, 2);
  assert.equal(bracketState(t, [a, b]).rounds[1][0].playable, true);
  const del = { ...a, deleted_at: '2026-12-14T13:00:00Z' };
  const st = bracketState(t, [del, b]);
  assert.equal(st.rounds[0][0].winner, null);
  assert.equal(st.rounds[0][0].playable, true);
  assert.deepEqual(st.rounds[1][0].teams, [null, 2]);
});

test('ignores other tournaments, unplayable slots and mismatched teams', () => {
  const t = tour([[0, 1], [2, 3]]);
  const other = mm('r1m0', 0, 1, 0, { tid: 'zzz' });
  const early = mm('r2m0', 0, 2, 0); // slot not playable yet
  const wrong = mm('r1m0', 2, 3, 2); // teams do not belong to slot
  const st = bracketState(t, [other, early, wrong]);
  assert.equal(st.rounds[0][0].winner, null);
  assert.deepEqual(st.rounds[0][0].matchIds, []);
  assert.equal(st.rounds[1][0].winner, null);
  assert.deepEqual(st.rounds[1][0].matchIds, []);
  assert.equal(st.rounds[0][1].winner, null);
});

test('bigger bracket feeds floor(i/2)', () => {
  const t = tour([[0, 1], [2, 3], [4, 5], [6, 7]]);
  const ms = [mm('r1m2', 4, 5, 5), mm('r1m3', 6, 7, 6)];
  const st = bracketState(t, ms);
  assert.equal(st.rounds.length, 3);
  assert.deepEqual(st.rounds[1][1].teams, [5, 6]);
  assert.equal(st.rounds[1][1].playable, true);
  assert.equal(st.rounds[2][0].slot, 'r3m0');
});

test('canDeleteMatch false when winner already played next round', () => {
  const t = tour([[0, 1], [2, 3]]);
  const a = mm('r1m0', 0, 1, 0);
  const b = mm('r1m1', 2, 3, 2);
  assert.equal(canDeleteMatch(t, [a, b], a.id), true);
  const f = mm('r2m0', 0, 2, 0);
  assert.equal(canDeleteMatch(t, [a, b, f], a.id), false);
  assert.equal(canDeleteMatch(t, [a, b, f], b.id), false);
  assert.equal(canDeleteMatch(t, [a, b, f], f.id), true);
});

test('canDeleteMatch true for ignored extra and non tournament matches', () => {
  const t = tour([[0, 1], [2, 3]]);
  const a = mm('r1m0', 0, 1, 0);
  const b = mm('r1m1', 2, 3, 2);
  const f = mm('r2m0', 0, 2, 0);
  const extra = mm('r1m0', 1, 0, 1);
  assert.equal(canDeleteMatch(t, [a, b, f, extra], extra.id), true);
  const free = { ...mm('r1m0', 0, 1, 0), tournament_id: null, tournament_slot: null };
  assert.equal(canDeleteMatch(t, [a, b, f, free], free.id), true);
  assert.equal(canDeleteMatch(t, [a, b, f], 'nope'), true);
});

test('championDate is the deciding final match, else created_at (M4)', () => {
  const t = tour([[0, 1], [2, 3]], { bo: 3 });
  const ms = [
    mm('r1m0', 0, 1, 0, { at: '2026-12-15T09:00:00Z' }), mm('r1m1', 2, 3, 2, { at: '2026-12-15T09:10:00Z' }),
    mm('r2m0', 0, 2, 0, { at: '2026-12-16T09:00:00Z' }), mm('r2m0', 0, 2, 2, { at: '2026-12-17T09:00:00Z' }),
    mm('r2m0', 0, 2, 0, { at: '2026-12-18T09:00:00Z' }),
  ];
  assert.equal(championDate(t, ms), '2026-12-18T09:00:00Z');
  assert.equal(championDate(t, []), t.created_at);
});

test('activeClaim ignores expired claims and claims older than the slot latest match (M6)', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const claim = at => ({ slot: 'r2m0', user_id: 'other', claimed_at: at, username: 'x' });
  const ttlMs = 30 * 60000;
  const base = { tid: 't1', slot: 'r2m0', userId: 'me', now, ttlMs };
  assert.ok(activeClaim([claim('2026-12-14T11:50:00Z')], [], base));
  assert.equal(activeClaim([claim('2026-12-14T11:00:00Z')], [], base), null);
  assert.equal(activeClaim([{ ...claim('2026-12-14T11:50:00Z'), user_id: 'me' }], [], base), null);
  const leg1 = mm('r2m0', 0, 2, 0, { at: '2026-12-14T11:55:00Z' });
  assert.equal(activeClaim([claim('2026-12-14T11:50:00Z')], [leg1], base), null);
  assert.ok(activeClaim([claim('2026-12-14T11:56:00Z')], [leg1], base));
  assert.ok(activeClaim([claim('2026-12-14T11:50:00Z')], [{ ...leg1, deleted_at: '2026-12-14T11:57:00Z' }], base));
});
