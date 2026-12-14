import test from 'node:test';
import assert from 'node:assert/strict';
import { ratingsFrom, buildTeams } from '../../js/teams.js';

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const sums = (teams, r) => teams.map(t => t.reduce((s, p) => s + r.get(p), 0));
const spread = a => Math.max(...a) - Math.min(...a);

test('sizes differ by at most one', () => {
  for (const mode of ['random', 'balanced']) {
    const teams = buildTeams(ids(7), 3, mode, new Map(), seeded(1));
    assert.deepEqual(teams.map(t => t.length).sort(), [2, 2, 3]);
  }
});

test('every player appears exactly once', () => {
  const r = new Map(ids(9).map((p, i) => [p, i * 7]));
  for (const mode of ['random', 'balanced']) {
    const teams = buildTeams(ids(9), 4, mode, r, seeded(2));
    assert.deepEqual(teams.flat().sort(), ids(9).sort());
  }
});

test('balanced beats naive split', () => {
  const r = new Map([['p0', 80], ['p1', 70], ['p2', 40], ['p3', 30]]);
  for (let s = 1; s <= 10; s++) {
    const teams = buildTeams(ids(4), 2, 'balanced', r, seeded(s));
    assert.ok(spread(sums(teams, r)) <= 20);
  }
});

test('null ratings use median', () => {
  const r = new Map([['p0', 60], ['p1', null], ['p2', 40], ['p3', null]]);
  const teams = buildTeams(ids(4), 2, 'balanced', r, seeded(3));
  const filled = new Map([['p0', 60], ['p1', 50], ['p2', 40], ['p3', 50]]);
  assert.ok(spread(sums(teams, filled)) <= 20);
});

test('nobody rated: all equal, no error', () => {
  const teams = buildTeams(ids(5), 2, 'balanced', new Map(ids(5).map(p => [p, null])), seeded(4));
  assert.deepEqual(teams.map(t => t.length).sort(), [2, 3]);
});

test('balanced reshuffle can differ', () => {
  const r = new Map(ids(4).map(p => [p, 50]));
  const seen = new Set();
  for (let s = 1; s <= 20; s++) {
    const teams = buildTeams(ids(4), 2, 'balanced', r, seeded(s));
    seen.add(teams.map(t => [...t].sort().join()).sort().join('|'));
  }
  assert.ok(seen.size >= 2);
});

test('balanced improves on snake via swaps (spread minimal-ish)', () => {
  const r = new Map(ids(6).map((p, i) => [p, [90, 80, 70, 30, 20, 10][i]]));
  const teams = buildTeams(ids(6), 2, 'balanced', r, seeded(5));
  assert.ok(spread(sums(teams, r)) <= 20);
});

test('teamCount larger than players throws', () => {
  assert.throws(() => buildTeams(ids(2), 3, 'random', new Map()));
  assert.throws(() => buildTeams(ids(2), 0, 'random', new Map()));
});

function rec(id, pid, turns, deleted = null) {
  return {
    id, played_at: '2026-12-10T12:00:00Z', start_score: 301,
    teams: [{ name: 'A', players: [pid] }, { name: 'B', players: ['x'] }],
    winner_team: 0, deleted_at: deleted,
    turns: turns.map(([score, bust], seq) => ({ seq, team: 0, player_id: pid, round: seq + 1, score, bust: !!bust, finish: false })),
  };
}

test('ratingsFrom: avg per turn, null under 5 turns, deleted skipped', () => {
  const ms = [
    rec('m1', 'a', [[60], [60], [60]]),
    rec('m2', 'a', [[60], [180, true]]),                 // 5 turns total, bust adds turn not score
    rec('m3', 'b', [[100], [100], [100], [100], [100]]),
    rec('m4', 'b', [[0], [0], [0], [0], [0]], '2026-12-11T00:00:00Z'), // deleted
  ];
  const r = ratingsFrom(ms);
  assert.equal(r.get('a'), 240 / 5);
  assert.equal(r.get('b'), 100);
  assert.equal(r.get('x'), null);
  const few = ratingsFrom([rec('m5', 'c', [[50], [50], [50], [50]])]);
  assert.equal(few.get('c'), null);
});
