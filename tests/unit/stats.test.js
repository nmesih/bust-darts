import test from 'node:test';
import assert from 'node:assert/strict';
import { periodFilter, playerStats, leaderboard, playerMatches } from '../../js/stats.js';

let n = 0;
// scores: array of [playerId, score, opts]; teams: [[ids],[ids]]
function m({ at = '2026-12-10T12:00:00Z', teams = [['a'], ['b']], winner = 0, turns = [], deleted = null } = {}) {
  return {
    id: 'm' + (n++), played_at: at, start_score: 301,
    teams: teams.map((p, i) => ({ name: 'T' + i, players: p })),
    winner_team: winner, created_by: null, tournament_id: null, tournament_slot: null, deleted_at: deleted,
    turns: turns.map(([pid, score, o = {}], seq) => ({
      seq, team: teams.findIndex(t => t.includes(pid)), player_id: pid, round: seq + 1,
      score, bust: !!o.bust, finish: !!o.finish,
    })),
  };
}
const NOW = new Date('2026-12-14T10:00:00Z');

test('bust turns count in turns but not total, best, t100', () => {
  const s = playerStats([m({ turns: [['a', 50], ['a', 180, { bust: true }], ['a', 100]] })], 'a');
  assert.equal(s.turns, 3);
  assert.equal(s.total, 150);
  assert.equal(s.best, 100);
  assert.equal(s.t100, 1);
  assert.equal(s.busts, 1);
  assert.equal(s.avg, 50);
});

test('t140 counts also in t100', () => {
  const s = playerStats([m({ turns: [['a', 100], ['a', 140], ['a', 99]] })], 'a');
  assert.equal(s.t100, 2);
  assert.equal(s.t140, 1);
});

test('wins go to every player of winning team', () => {
  const ms = [m({ teams: [['a', 'c'], ['b']], winner: 0, turns: [['a', 10], ['b', 10], ['c', 10]] })];
  assert.equal(playerStats(ms, 'a').wins, 1);
  assert.equal(playerStats(ms, 'c').wins, 1);
  assert.equal(playerStats(ms, 'b').wins, 0);
  assert.equal(playerStats(ms, 'b').played, 1);
  assert.equal(playerStats(ms, 'a').winPct, 100);
});

test('finishes counts only finishing turn player', () => {
  const ms = [m({ teams: [['a', 'c'], ['b']], turns: [['a', 20], ['c', 30, { finish: true }]] })];
  assert.equal(playerStats(ms, 'c').finishes, 1);
  assert.equal(playerStats(ms, 'a').finishes, 0);
});

test('deleted matches never count', () => {
  const ms = [m({ deleted: '2026-12-11T00:00:00Z', turns: [['a', 10]] })];
  assert.equal(playerStats(ms, 'a').played, 0);
  assert.equal(periodFilter(ms, 'all', NOW).length, 0);
  assert.equal(playerMatches(ms, 'a').length, 0);
  assert.equal(leaderboard(ms, [{ id: 'a' }], 'all', NOW).few.length, 0);
});

test('no matches gives zeroed stats', () => {
  const s = playerStats([], 'a');
  assert.equal(s.played, 0);
  assert.equal(s.winPct, 0);
  assert.equal(s.avg, 0);
  assert.deepEqual(s.form, []);
});

test('month filter uses Istanbul time', () => {
  const inside = m({ at: '2026-11-30T22:30:00Z' }); // 1 Dec 01:30 Istanbul
  const outside = m({ at: '2026-11-30T20:30:00Z' }); // 30 Nov 23:30 Istanbul
  const old = m({ at: '2026-10-05T10:00:00Z' });
  const r = periodFilter([inside, outside, old], 'month', NOW);
  assert.deepEqual(r, [inside]);
  assert.equal(periodFilter([inside, outside, old], 'all', NOW).length, 3);
});

test('leaderboard splits by 3 match threshold and breaks ties by avg', () => {
  const players = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id }));
  const ms = [];
  // a and b both 3 played, 3 wins (vs d): b has higher avg
  for (let i = 0; i < 3; i++) ms.push(m({ teams: [['a'], ['d']], winner: 0, turns: [['a', 30], ['d', 10]] }));
  for (let i = 0; i < 3; i++) ms.push(m({ teams: [['b'], ['d']], winner: 0, turns: [['b', 60], ['d', 10]] }));
  // c played 2
  for (let i = 0; i < 2; i++) ms.push(m({ teams: [['c'], ['d']], winner: 1, turns: [['c', 5]] }));
  const lb = leaderboard(ms, players, 'all', NOW);
  assert.deepEqual(lb.ranked.slice(0, 2).map(r => r.player.id), ['b', 'a']);
  const d = lb.ranked.find(r => r.player.id === 'd');
  assert.equal(d.played, 8);
  assert.equal(lb.ranked.at(-1).player.id, 'd');
  assert.deepEqual(lb.few.map(r => r.player.id), ['c']);
  assert.equal(lb.few[0].played, 2);
  assert.equal(lb.ranked[0].player.id, 'b');
});

test('leaderboard omits players without matches and orders few by played', () => {
  const players = ['a', 'b', 'z'].map(id => ({ id }));
  const ms = [
    m({ teams: [['a'], ['b']], turns: [['a', 1]] }),
    m({ teams: [['a'], ['x']], turns: [['a', 1]] }),
  ];
  const lb = leaderboard(ms, players, 'all', NOW);
  assert.equal(lb.ranked.length, 0);
  assert.deepEqual(lb.few.map(r => r.player.id), ['a', 'b']);
  assert.deepEqual(lb.few.map(r => r.played), [2, 1]);
  assert.ok(!lb.few.some(r => r.player.id === 'z'));
});

test('leaderboard respects period', () => {
  const players = [{ id: 'a' }, { id: 'b' }];
  const ms = [
    m({ at: '2026-12-02T10:00:00Z', turns: [['a', 1]] }),
    m({ at: '2026-10-02T10:00:00Z', turns: [['a', 1]] }),
  ];
  assert.equal(leaderboard(ms, players, 'month', NOW).few[0].played, 1);
  assert.equal(leaderboard(ms, players, 'all', NOW).few[0].played, 2);
});

test('form newest first max 5', () => {
  const ms = [];
  // oldest to newest: W W L L L L W  (a is team 0)
  const res = [0, 0, 1, 1, 1, 1, 0];
  res.forEach((w, i) => ms.push(m({ at: `2026-12-0${i + 1}T10:00:00Z`, winner: w, turns: [['a', 10]] })));
  const s = playerStats(ms.slice().reverse(), 'a');
  assert.deepEqual(s.form, ['W', 'L', 'L', 'L', 'L']);
  assert.equal(s.played, 7);
});

test('playerMatches newest first', () => {
  const x = m({ at: '2026-12-01T10:00:00Z' });
  const y = m({ at: '2026-12-05T10:00:00Z' });
  const z = m({ at: '2026-12-03T10:00:00Z', teams: [['q'], ['r']] });
  assert.deepEqual(playerMatches([x, y, z], 'a'), [y, x]);
});
