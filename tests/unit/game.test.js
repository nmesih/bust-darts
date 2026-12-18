import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, submit, undo, toMatchRecord, validGameLog, canThrow } from '../../js/game.js';

const P = (id, name) => ({ id, name });
const two = (start = 61) => newGame(start, [
  { name: 'A', players: [P('a1', 'Ali')] },
  { name: 'B', players: [P('b1', 'Berk')] },
], 0);

test('bust leaves remaining unchanged and passes turn', () => {
  const S = two(61);
  assert.equal(submit(S, 40), 'turn');
  assert.equal(S.teams[0].rem, 21);
  assert.equal(submit(S, 10), 'turn');
  assert.equal(submit(S, 40), 'bust');
  assert.equal(S.teams[0].rem, 21);
  assert.equal(S.ti, 1);
  assert.equal(S.teams[0].players[0].busts, 1);
});

test('exact zero wins', () => {
  const S = two(40);
  assert.equal(submit(S, 40), 'win');
  assert.equal(S.winner, 0);
  assert.equal(S.screen, 'end');
});

test('over 180 is invalid', () => {
  const S = two(501);
  assert.equal(submit(S, 181), 'invalid');
  assert.equal(S.log.length, 0);
  assert.equal(S.hist.length, 0);
});

test('players rotate inside team and round increments after starter', () => {
  const S = newGame(501, [
    { name: 'A', players: [P('a1', 'A1'), P('a2', 'A2')] },
    { name: 'B', players: [P('b1', 'B1'), P('b2', 'B2')] },
  ], 0);
  const who = () => S.teams[S.ti].players[S.teams[S.ti].pi].name;
  const seq = [];
  for (let i = 0; i < 4; i++) { seq.push(who()); submit(S, 10); }
  assert.deepEqual(seq, ['A1', 'B1', 'A2', 'B2']);
  assert.equal(S.round, 3);
  assert.equal(who(), 'A1');
});

test('undo restores previous state including after win', () => {
  const S = two(61);
  submit(S, 20);
  const back1 = undo(S);
  assert.equal(back1.teams[0].rem, 61);
  assert.equal(back1.ti, 0);
  assert.equal(back1.log.length, 0);
  assert.equal(undo(back1), null);

  const W = two(40);
  assert.equal(submit(W, 40), 'win');
  const back = undo(W);
  assert.equal(back.screen, 'game');
  assert.equal(back.winner, null);
  assert.equal(back.teams[0].rem, 40);
  assert.equal(back.teams[0].players[0].total, 0);
  assert.equal(back.log.length, 0);
});

test('toMatchRecord maps log to turns', () => {
  const S = two(60);
  submit(S, 20);
  submit(S, 15);
  assert.equal(submit(S, 40), 'win');
  const rec = toMatchRecord(S, { id: 'm1', playedAt: '2026-12-14T10:00:00.000Z', createdBy: 'u1' });
  assert.equal(rec.id, 'm1');
  assert.equal(rec.played_at, '2026-12-14T10:00:00.000Z');
  assert.equal(rec.start_score, 60);
  assert.equal(rec.winner_team, 0);
  assert.equal(rec.created_by, 'u1');
  assert.equal(rec.tournament_id, null);
  assert.equal(rec.tournament_slot, null);
  assert.deepEqual(rec.teams, [{ name: 'A', players: ['a1'] }, { name: 'B', players: ['b1'] }]);
  assert.equal(rec.turns.length, 3);
  assert.deepEqual(rec.turns[1], { seq: 1, team: 1, player_id: 'b1', round: 1, score: 15, bust: false, finish: false });
  assert.deepEqual(rec.turns[2], { seq: 2, team: 0, player_id: 'a1', round: 2, score: 40, bust: false, finish: true });
});

test('toMatchRecord carries tournament fields and bust flag', () => {
  const S = two(30);
  submit(S, 40);
  submit(S, 30);
  const rec = toMatchRecord(S, { id: 'm2', playedAt: 'x', createdBy: null, tournamentId: 't1', tournamentSlot: 'r1m0', tteams: [2, 5] });
  assert.equal(rec.turns[0].bust, true);
  assert.equal(rec.tournament_id, 't1');
  assert.equal(rec.tournament_slot, 'r1m0');
  assert.deepEqual(rec.teams.map(t => t.tteam), [2, 5]);
});

test('remapGamePlayer rewrites ids in teams and undo history (I5)', async () => {
  const { remapGamePlayer, remapSetupPlayer } = await import('../../js/game.js');
  const S = two();
  submit(S, 10);
  remapGamePlayer(S, 'a1', 'zz');
  assert.equal(S.teams[0].players[0].id, 'zz');
  assert.ok(!JSON.stringify(S.hist).includes('a1'));
  const OLD = two();
  OLD.hist.push(JSON.stringify({ ...OLD, hist: undefined }));
  remapGamePlayer(OLD, 'a1', 'zz');
  assert.ok(!OLD.hist.some(h => h.includes('a1')));
  const prev = undo(S);
  assert.equal(prev.teams[0].players[0].id, 'zz');
  assert.equal(toMatchRecord(S, { id: 'x', playedAt: 't', createdBy: null }).teams[0].players[0], 'zz');
  const cfg = remapSetupPlayer({ teams: [{ players: ['a1', null] }, { players: ['b1'] }] }, 'a1', 'zz');
  assert.deepEqual(cfg.teams[0].players, ['zz', null]);
});

test('Q10: scores that cannot be thrown with three darts are invalid', () => {
  for (const v of [163, 166, 169, 172, 173, 175, 176, 178, 179, -5]) {
    const S = two(501);
    assert.equal(submit(S, v), 'invalid', String(v));
    assert.equal(S.log.length, 0);
    assert.equal(S.hist.length, 0);
  }
  const S = two(501);
  for (const v of [180, 177, 174, 170, 0, 1, 60]) assert.notEqual(submit(S, v), 'invalid', String(v));
});

test('Q8: history entries stay small and undo restores a long game exactly', () => {
  const S = newGame(9999, [
    { name: 'A', players: [P('a1', 'A1'), P('a2', 'A2')] },
    { name: 'B', players: [P('b1', 'B1')] },
  ], 1);
  const states = [];
  for (let i = 0; i < 40; i++) {
    const snap = JSON.parse(JSON.stringify({ ...S, hist: [] }));
    states.push(snap);
    submit(S, i % 7 === 0 ? 180 : 25 + i);
  }
  assert.ok(JSON.stringify(S.hist).length < 4000);
  let cur = S;
  for (let i = 39; i >= 0; i--) {
    cur = undo(cur);
    assert.deepEqual({ ...cur, hist: [] }, states[i]);
  }
  assert.equal(undo(cur), null);
});

test('Q8: undo works across a win and a bust, and an old string history still undoes', () => {
  const S = two(40);
  submit(S, 30);
  assert.equal(submit(S, 50), 'bust');
  assert.equal(submit(S, 10), 'win');
  const b = undo(S);
  assert.equal(b.screen, 'game');
  assert.equal(b.winner, null);
  assert.equal(b.teams[0].rem, 10);
  assert.equal(b.teams[0].players[0].turns, 1);
  const old = two(61);
  const snap = { ...old }; delete snap.hist;
  old.hist.push(JSON.stringify(snap));
  submit(old, 20);
  assert.equal(old.hist.length, 2);
  const o1 = undo(old);
  assert.equal(o1.teams[0].rem, 61);
  const o2 = undo(o1);
  assert.equal(o2.teams[0].rem, 61);
  assert.equal(o2.log.length, 0);
});

// Kucuk, tohumlu rastgele sayi ureteci (testler tekrarlanabilir olsun).
const rng = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// Motorla bastan sona oynanmis bir mac: rastgele takim/oyuncu sayisi, baslangic, starter; arada geri almalar ve bustlar.
function playRandom(r) {
  const nt = 2 + Math.floor(r() * 3);
  const teams = Array.from({ length: nt }, (_, i) => ({
    name: 'T' + i, players: Array.from({ length: 1 + Math.floor(r() * 4) }, (_, j) => P(`p${i}_${j}`, `O${i}${j}`)),
  }));
  const start = [2, 101, 301, 501][Math.floor(r() * 4)];
  const S0 = newGame(start, teams, Math.floor(r() * nt));
  let S = S0;
  for (let guard = 0; S.screen === 'game' && guard < 5000; guard++) {
    const t = S.teams[S.ti];
    let v;
    const roll = r();
    if (roll < 0.1) v = Math.min(180, t.rem + 1 + Math.floor(r() * 40)); // bust denemesi
    else if (roll < 0.3 && t.rem <= 180 && canThrow(t.rem)) v = t.rem; // bitir
    else v = Math.floor(r() * 61);
    if (!canThrow(v)) v = 0;
    submit(S, v);
    if (r() < 0.05) { const p = undo(S); if (p) S = p; }
  }
  if (S.screen !== 'end') { // garanti bitis: kalan atilabilir olana kadar kucuk atislar, sonra bitir
    while (S.screen === 'game') { const t = S.teams[S.ti]; submit(S, t.rem <= 60 ? t.rem : 1); }
  }
  return toMatchRecord(S, { id: 'm', playedAt: '2026-12-19T10:00:00.000Z', createdBy: 'u' });
}

test('validGameLog: 200 rastgele gercek mac (geri almalar ve bustlar dahil) gecerli', () => {
  const r = rng(42);
  for (let i = 0; i < 200; i++) {
    const rec = playRandom(r);
    assert.equal(validGameLog(rec), true, `mac ${i}: ${JSON.stringify(rec.turns.slice(-3))}`);
  }
});

test('validGameLog: oyunla tutarsiz kayitlar gecersiz', () => {
  const S = two(100);
  submit(S, 120); // A bust
  submit(S, 40);  // B 60 kaldi
  submit(S, 100); // A bitirir
  const rec = toMatchRecord(S, { id: 'm', playedAt: '2026-12-19T10:00:00.000Z', createdBy: 'u' });
  assert.equal(validGameLog(rec), true);
  const mut = f => { const c = JSON.parse(JSON.stringify(rec)); f(c); return validGameLog(c); };
  assert.equal(mut(c => { c.turns = []; }), false, 'bos turlar');
  assert.equal(mut(c => { delete c.turns; }), false, 'turlar yok');
  assert.equal(mut(c => { c.winner_team = 1; }), false, 'kazanan uydurulmus');
  assert.equal(mut(c => { c.turns[1].team = 0; c.turns[1].player_id = 'a1'; }), false, 'ayni takim ust uste');
  assert.equal(mut(c => { c.turns[0].bust = false; }), false, 'bust isareti yanlis');
  assert.equal(mut(c => { c.turns[2].finish = false; }), false, 'bitiris isaretsiz');
  assert.equal(mut(c => { c.turns[2].score = 90; }), false, 'sifira inmeden bitis');
  assert.equal(mut(c => { c.turns.pop(); c.turns[1].finish = true; }), false, 'kalan sifir degilken finish');
  assert.equal(mut(c => { c.turns.push({ seq: 3, team: 1, player_id: 'b1', round: 2, score: 0, bust: false, finish: false }); }), false, 'bitisten sonra tur');
  assert.equal(mut(c => { c.turns[1].seq = 5; }), false, 'seq boslugu');
  assert.equal(mut(c => { c.turns[2].round = 1; }), false, 'tur numarasi yanlis');
  assert.equal(mut(c => { c.start_score = 50; }), false, 'baslangic tutmuyor');
  // sirasi karisik gelen turlar seq'e gore okunur
  assert.equal(mut(c => { c.turns.reverse(); }), true, 'seq sirasi');
});

test('validGameLog: takim icinde oyuncu sirasi korunur', () => {
  const S = newGame(10, [
    { name: 'A', players: [P('a1', 'Ali'), P('a2', 'Ayse')] },
    { name: 'B', players: [P('b1', 'Berk')] },
  ], 0);
  submit(S, 1); submit(S, 1); submit(S, 9);
  const rec = toMatchRecord(S, { id: 'm', playedAt: '2026-12-19T10:00:00.000Z', createdBy: 'u' });
  assert.equal(rec.turns[2].player_id, 'a2');
  assert.equal(validGameLog(rec), true);
  rec.turns[2].player_id = 'a1'; // en iyi oyuncuya iki tur yazilmaya calisiliyor
  assert.equal(validGameLog(rec), false);
});
