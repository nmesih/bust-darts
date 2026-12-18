// Store sozlesmesi: MemoryStore ve SupabaseStore ayni testlerden gecer.
//
// runStoreContract(test, h), h = {
//   newBackend(): backend,            // taze (ya da paylasilan) veri deposu
//   client(backend): Store,           // ayni backend'deki istemciler veriyi paylasir, oturumlari ayridir
//   clientAt?(backend, now): Store,   // saat enjekte edilebilen istemci (yalniz zaman testi icin)
//   inviteCode: string, prefix: string,
//   skipTime: bool,                   // true ise zaman testi atlanir
//   adminLogin: (async (client) => void) | null,  // verilen istemciyi yonetici yapar; null ise admin testleri atlanir
// }
// Her test yalniz kendi olusturdugu kayitlari sorgular; backend bos varsayilmaz.
// Olusturulan tum kullanici ve oyuncu adlari h.prefix ile baslar.
import assert from 'node:assert/strict';
import { logFrom, playedTurns, withTurns } from '../helpers/game-log.js';

const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 6);
const PW = 'sifre123';

export default function runStoreContract(test, h) {
  const uname = tag => h.prefix + tag + rnd();
  const pname = tag => h.prefix + tag + rnd();
  const avatar = { emoji: '🎯', color: '#e2392d' };
  const code = async (p) => { try { await p; } catch (e) { return e.code ?? 'other:' + e.message; } return null; };

  // Admin istemci (varsa) her zaman ilk kaydolur; ardindan normal kullanicilar.
  async function setup() {
    const b = h.newBackend();
    let admin = null;
    if (h.adminLogin) { admin = h.client(b); await h.adminLogin(admin); }
    const user = async tag => {
      const c = h.client(b);
      const name = uname(tag);
      const s = await c.signUp(name, PW, h.inviteCode);
      return { c, name, s };
    };
    return { b, admin, user };
  }
  const mkPlayer = (c, tag) => c.createPlayer({ id: crypto.randomUUID(), name: pname(tag), ...avatar });

  const T0 = Date.UTC(2026, 11, 14, 10, 0, 0);
  let seq = 0;
  function rec(over = {}) {
    const i = seq++;
    const r = {
      id: crypto.randomUUID(), played_at: new Date(T0 + i * 60000).toISOString(), start_score: 301,
      teams: [{ name: 'A', players: [] }, { name: 'B', players: [] }], winner_team: 0,
      created_by: null, tournament_id: null, tournament_slot: null, deleted_at: null, ...over,
    };
    // Turlar verilmediyse ve takimlar doluysa kazanani bitiren gecerli bir oyun kaydi uretilir.
    if (!('turns' in over)) r.turns = r.teams.every(t => t.players.length) ? playedTurns(r.teams, r.winner_team, r.start_score) : [];
    return r;
  }
  // Gecerli bir ikili mac: iki gercek oyuncu, ikisi de kendi takiminda.
  async function duel(c, over = {}) {
    const p = await mkPlayer(c, 'dp'), q = await mkPlayer(c, 'dq');
    return {
      ...rec({
        teams: [{ name: 'A', players: [p.id] }, { name: 'B', players: [q.id] }],
        ...over,
      }),
      _p: p.id, _q: q.id,
    };
  }
  const clean = m => { const { _p, _q, ...r } = m; return r; };
  const reasonOf = async p => { try { await p; } catch (e) { return e.reason ?? null; } return 'no-error'; };
  // 4 takimli turnuva: r1m0 = 0v1, r1m1 = 2v3, final r2m0.
  async function mkTournament(c, { bo = 1 } = {}) {
    const teams = [];
    for (let i = 0; i < 4; i++) {
      const p = await mkPlayer(c, 't' + i);
      teams.push({ name: h.prefix + 'K' + i, players: [p.id] });
    }
    const tour = await c.createTournament({
      name: h.prefix + 'turnuva', start_score: 301, final_best_of: bo, teams,
      draw: { size: 4, pairs: [[0, 1], [2, 3]] },
    });
    return { tour, teams };
  }
  const tmatch = (tour, teams, slot, a, b, winner) => rec({
    tournament_id: tour.id, tournament_slot: slot,
    teams: [{ name: teams[a].name, players: teams[a].players, tteam: a }, { name: teams[b].name, players: teams[b].players, tteam: b }],
    winner_team: winner,
  });
  const findT = async (c, id) => (await c.listTournaments()).find(t => t.id === id);
  const findM = async (c, id) => (await c.listMatches()).find(m => m.id === id);
  // Canli backend'de baska aktif turnuva varsa conflict beklenmez; o testler atlanir.
  const otherActive = async c => (await c.listTournaments()).some(t => t.status === 'active');

  test('signUp rejects wrong invite', async () => {
    const { b } = await setup();
    assert.equal(await code(h.client(b).signUp(uname('x'), PW, h.inviteCode + 'zz')), 'invalid_invite');
  });

  test('signUp rejects taken username, also with different case', async () => {
    const { user, b } = await setup();
    const { name } = await user('a');
    const c2 = h.client(b);
    assert.equal(await code(c2.signUp(name, PW, h.inviteCode)), 'taken');
    assert.equal(await code(c2.signUp(name.toUpperCase(), PW, h.inviteCode)), 'taken');
  });

  test('signIn wrong password', async () => {
    const { user, b } = await setup();
    const { name } = await user('a');
    assert.equal(await code(h.client(b).signIn(name, PW + 'x')), 'auth');
    assert.equal(await code(h.client(b).signIn(uname('nouser'), PW)), 'auth');
  });

  test('session persists after signIn', async () => {
    const { user, b } = await setup();
    const { name, s } = await user('a');
    const c2 = h.client(b);
    assert.equal(await c2.session(), null);
    const s2 = await c2.signIn(name, PW);
    assert.equal(s2.userId, s.userId);
    assert.equal(s2.username, name);
    assert.equal((await c2.session()).userId, s.userId);
    await c2.signOut();
    assert.equal(await c2.session(), null);
  });

  test('writes and reads require a session', async () => {
    const { b } = await setup();
    const c = h.client(b);
    assert.equal(await code(c.listPlayers()), 'auth');
    assert.equal(await code(c.listMatches()), 'auth');
    assert.equal(await code(c.createPlayer({ id: crypto.randomUUID(), name: pname('g'), ...avatar })), 'auth');
    assert.equal(await code(c.saveMatch(rec())), 'auth');
    assert.equal(await code(c.listTournaments()), 'auth');
  });

  test('duplicate names differ only by case', async () => {
    const { user } = await setup();
    const { c } = await user('a');
    const base = h.prefix + 'Abc' + rnd();
    await c.createPlayer({ id: crypto.randomUUID(), name: base, ...avatar });
    assert.equal(await code(c.createPlayer({ id: crypto.randomUUID(), name: base.toLowerCase(), ...avatar })), 'taken');
    assert.equal(await code(c.createPlayer({ id: crypto.randomUUID(), name: '  ' + base.toUpperCase() + ' ', ...avatar })), 'taken');
    const tr = h.prefix + 'Işık' + rnd();
    await c.createPlayer({ id: crypto.randomUUID(), name: tr, ...avatar });
    assert.equal(await code(c.createPlayer({ id: crypto.randomUUID(), name: tr.toLocaleUpperCase('tr'), ...avatar })), 'taken');
  });

  test('claimPlayer links guest', async () => {
    const { user } = await setup();
    const a = await user('a'), b2 = await user('b');
    const g = await mkPlayer(a.c, 'g');
    const claimed = await a.c.claimPlayer(g.id);
    assert.equal(claimed.user_id, a.s.userId);
    assert.equal((await a.c.session()).playerId, g.id);
    assert.equal(await code(b2.c.claimPlayer(g.id)), 'conflict');
    const g2 = await mkPlayer(b2.c, 'g2');
    assert.equal(await code(a.c.claimPlayer(g2.id)), 'conflict');
  });

  test('createOwnPlayer conflicts and taken', async () => {
    const { user } = await setup();
    const a = await user('a'), b2 = await user('b');
    const nm = pname('own');
    const p = await a.c.createOwnPlayer({ name: nm, ...avatar });
    assert.equal(p.user_id, a.s.userId);
    assert.equal((await a.c.session()).playerId, p.id);
    assert.equal(await code(a.c.createOwnPlayer({ name: pname('own2'), ...avatar })), 'conflict');
    assert.equal(await code(b2.c.createOwnPlayer({ name: nm.toUpperCase(), ...avatar })), 'taken');
  });

  test('owned player avatar only by owner or admin; guest avatar by anyone', async () => {
    const { user, admin } = await setup();
    const a = await user('a'), b2 = await user('b');
    const own = await a.c.createOwnPlayer({ name: pname('own'), ...avatar });
    assert.equal(await code(b2.c.updatePlayer(own.id, { emoji: '🔥' })), 'forbidden');
    assert.equal((await a.c.updatePlayer(own.id, { emoji: '🔥' })).emoji, '🔥');
    if (admin) assert.equal((await admin.updatePlayer(own.id, { color: '#1fa35b' })).color, '#1fa35b');
    const g = await mkPlayer(a.c, 'g');
    assert.equal((await b2.c.updatePlayer(g.id, { emoji: '🍀' })).emoji, '🍀');
  });

  test('saveMatch idempotent; delete then save restores', async () => {
    const { user } = await setup();
    const { c } = await user('a');
    const m = clean(await duel(c));
    await c.saveMatch(m);
    await c.saveMatch(m);
    assert.equal((await c.listMatches()).filter(x => x.id === m.id).length, 1);
    await c.deleteMatch(m.id);
    assert.ok((await findM(c, m.id)).deleted_at);
    await c.saveMatch(m);
    const back = await findM(c, m.id);
    assert.equal(back.deleted_at, null);
    assert.equal((await c.listMatches()).filter(x => x.id === m.id).length, 1);
  });

  test('createTournament conflict when active exists', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      assert.equal(tour.status, 'active');
      assert.equal(tour.champion_team, null);
      assert.ok(tour.id && tour.created_at);
      assert.equal(await code(c.createTournament({ name: h.prefix + 'ikinci', start_score: 301, final_best_of: 1, teams, draw: { size: 4, pairs: [[0, 1], [2, 3]] } })), 'conflict');
    } finally { await c.cancelTournament(tour.id); }
    assert.equal((await findT(c, tour.id)).status, 'cancelled');
  });

  test('reportTournamentMatch accepts first, rejects decided or unplayable slot', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      const m1 = tmatch(tour, teams, 'r1m0', 0, 1, 0);
      assert.deepEqual(await c.reportTournamentMatch(m1), { accepted: true });
      const m2 = tmatch(tour, teams, 'r1m0', 0, 1, 1);
      assert.deepEqual(await c.reportTournamentMatch(m2), { accepted: false });
      const saved = await findM(c, m2.id);
      assert.ok(saved);
      assert.equal(saved.tournament_id, null);
      assert.equal(saved.tournament_slot, null);
      const early = tmatch(tour, teams, 'r2m0', 0, 2, 0);
      assert.deepEqual(await c.reportTournamentMatch(early), { accepted: false });
      assert.equal((await findM(c, early.id)).tournament_slot, null);
      // yeniden gonderim ayni sonucu verir
      assert.deepEqual(await c.reportTournamentMatch(m1), { accepted: true });
      assert.equal((await findM(c, m1.id)).tournament_slot, 'r1m0');
    } finally { await c.cancelTournament(tour.id); }
  });

  test('final decides champion and status done; deleting the final reopens', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      assert.equal((await c.reportTournamentMatch(tmatch(tour, teams, 'r1m0', 0, 1, 0))).accepted, true);
      assert.equal((await c.reportTournamentMatch(tmatch(tour, teams, 'r1m1', 2, 3, 1))).accepted, true);
      assert.equal((await findT(c, tour.id)).status, 'active');
      const fin = tmatch(tour, teams, 'r2m0', 0, 3, 1);
      assert.equal((await c.reportTournamentMatch(fin)).accepted, true);
      const done = await findT(c, tour.id);
      assert.equal(done.status, 'done');
      assert.equal(done.champion_team, 3);
      await c.deleteMatch(fin.id);
      const again = await findT(c, tour.id);
      assert.equal(again.status, 'active');
      assert.equal(again.champion_team, null);
    } finally {
      await c.cancelTournament(tour.id).catch(() => {});
    }
  });

  test('deleteMatch conflict when winner played later', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      const a = tmatch(tour, teams, 'r1m0', 0, 1, 0);
      const b = tmatch(tour, teams, 'r1m1', 2, 3, 1);
      await c.reportTournamentMatch(a);
      await c.reportTournamentMatch(b);
      const fin = tmatch(tour, teams, 'r2m0', 0, 3, 0);
      await c.reportTournamentMatch(fin);
      assert.equal(await code(c.deleteMatch(a.id)), 'conflict');
      assert.equal((await findM(c, a.id)).deleted_at, null);
      await c.deleteMatch(fin.id);
      await c.deleteMatch(a.id);
      assert.ok((await findM(c, a.id)).deleted_at);
    } finally { await c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('Q4: only the creator or an admin can cancel a tournament', async (t) => {
    const { user, admin } = await setup();
    const a = await user('a'), b2 = await user('b');
    if (await otherActive(a.c)) return t.skip('backend has an active tournament');
    const { tour } = await mkTournament(a.c);
    try {
      assert.equal(await code(b2.c.cancelTournament(tour.id)), 'forbidden');
      assert.equal((await findT(a.c, tour.id)).status, 'active');
      if (admin) {
        await admin.cancelTournament(tour.id);
        assert.equal((await findT(a.c, tour.id)).status, 'cancelled');
      } else {
        await a.c.cancelTournament(tour.id);
        assert.equal((await findT(a.c, tour.id)).status, 'cancelled');
      }
    } finally { await a.c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('Q4: the creator can cancel their own tournament', async (t) => {
    const { user } = await setup();
    const a = await user('a');
    if (await otherActive(a.c)) return t.skip('backend has an active tournament');
    const { tour } = await mkTournament(a.c);
    await a.c.cancelTournament(tour.id);
    assert.equal((await findT(a.c, tour.id)).status, 'cancelled');
  });

  test('Q12: invite code is case insensitive and trimmed', async () => {
    const { b } = await setup();
    await h.client(b).signUp(uname('ci'), PW, '  ' + h.inviteCode.toLowerCase() + ' ');
  });

  test('Q10: scores that cannot be thrown with three darts are invalid', async () => {
    const { user } = await setup();
    const { c } = await user('a');
    const base = await duel(c);
    const turn = score => ({ seq: 0, team: 0, player_id: base._p, round: 1, score, bust: false, finish: false });
    for (const sc of [163, 166, 169, 172, 173, 175, 176, 178, 179]) {
      assert.equal(await code(c.saveMatch(clean({ ...base, id: crypto.randomUUID(), turns: [turn(sc)] }))), 'invalid', String(sc));
    }
    // 180, 177 ve 170 atilabilir: 527'den A takimi bu uc turla bitirir (B arada 0 atar).
    const ok = clean({ ...base, id: crypto.randomUUID(), start_score: 527 });
    ok.turns = logFrom(ok.teams, 527, [180, 0, 177, 0, 170]);
    assert.equal(await code(c.saveMatch(ok)), null);
  });

  test('claims expire after 30 minutes; claimSlot overwrites', async (t) => {
    if (h.skipTime || !h.clientAt) return t.skip('time control not available');
    const { b } = await setup();
    let clock = new Date(T0);
    const c = h.clientAt(b, () => clock);
    const name = uname('c');
    await c.signUp(name, PW, h.inviteCode);
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour } = await mkTournament(c);
    try {
      await c.claimSlot(tour.id, 'r1m0');
      let claims = await c.listClaims(tour.id);
      assert.equal(claims.length, 1);
      assert.equal(claims[0].slot, 'r1m0');
      assert.equal(claims[0].username, name);
      const other = h.clientAt(b, () => clock);
      const otherSession = await other.signUp(uname('d'), PW, h.inviteCode);
      await other.claimSlot(tour.id, 'r1m0');
      claims = await c.listClaims(tour.id);
      assert.equal(claims.length, 1);
      assert.equal(claims[0].user_id, otherSession.userId);
      clock = new Date(T0 + 29 * 60000);
      assert.equal((await c.listClaims(tour.id)).length, 1);
      clock = new Date(T0 + 31 * 60000);
      assert.equal((await c.listClaims(tour.id)).length, 0);
    } finally { await c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('only the creator or an admin can delete a match', async () => {
    const { user, admin } = await setup();
    const a = await user('a'), b2 = await user('b');
    const m = clean(await duel(a.c));
    await a.c.saveMatch(m);
    assert.equal(await code(b2.c.deleteMatch(m.id)), 'forbidden');
    assert.equal((await findM(a.c, m.id)).deleted_at, null);
    await a.c.deleteMatch(m.id);
    assert.ok((await findM(a.c, m.id)).deleted_at);
    if (admin) {
      const n = clean(await duel(b2.c));
      await b2.c.saveMatch(n);
      await admin.deleteMatch(n.id);
      assert.ok((await findM(admin, n.id)).deleted_at);
    }
  });

  test('admin only operations are forbidden for others', async () => {
    const { user } = await setup();
    const a = await user('a'), b2 = await user('b');
    const p1 = await mkPlayer(a.c, 'p1'), p2 = await mkPlayer(a.c, 'p2');
    assert.equal(await code(a.c.resetPassword(b2.name, 'yenisifre1')), 'forbidden');
    assert.equal(await code(a.c.setInviteCode(h.prefix + 'KOD')), 'forbidden');
    assert.equal(await code(a.c.mergePlayers(p1.id, p2.id)), 'forbidden');
    assert.equal(await code(a.c.deletePlayer(p1.id)), 'forbidden');
  });

  test('admin can reset password, merge, delete', async (t) => {
    if (!h.adminLogin) return t.skip('no admin login');
    const { user, admin, b } = await setup();
    const a = await user('a');
    await admin.resetPassword(a.name, 'yenisifre1');
    assert.equal(await code(h.client(b).signIn(a.name, PW)), 'auth');
    assert.equal((await h.client(b).signIn(a.name, 'yenisifre1')).userId, a.s.userId);
    const p = await mkPlayer(admin, 'del');
    await admin.deletePlayer(p.id);
    assert.ok(!(await admin.listPlayers()).some(x => x.id === p.id));
  });

  test('mergePlayers rewrites match player ids', async (t) => {
    if (!h.adminLogin) return t.skip('no admin login');
    const { user, admin } = await setup();
    const a = await user('a');
    const keep = await mkPlayer(a.c, 'keep'), drop = await mkPlayer(a.c, 'drop'), other = await mkPlayer(a.c, 'oth');
    const m = rec({
      teams: [{ name: 'A', players: [drop.id] }, { name: 'B', players: [other.id] }],
    });
    await a.c.saveMatch(m);
    await admin.mergePlayers(keep.id, drop.id);
    const got = await findM(a.c, m.id);
    assert.deepEqual(got.teams[0].players, [keep.id]);
    assert.equal(got.turns[0].player_id, keep.id);
    assert.equal(got.turns[1].player_id, other.id);
    const ids = (await a.c.listPlayers()).map(p => p.id);
    assert.ok(ids.includes(keep.id));
    assert.ok(!ids.includes(drop.id));
  });

  test('mergePlayers: only drop linked, keep inherits; both linked conflict', async (t) => {
    if (!h.adminLogin) return t.skip('no admin login');
    const { user, admin } = await setup();
    const a = await user('a'), b2 = await user('b');
    const keep = await mkPlayer(a.c, 'keep');
    const mine = await a.c.createOwnPlayer({ name: pname('mine'), ...avatar });
    await admin.mergePlayers(keep.id, mine.id);
    assert.equal((await admin.listPlayers()).find(p => p.id === keep.id).user_id, a.s.userId);
    assert.equal((await a.c.session()).playerId, keep.id);
    const other = await b2.c.createOwnPlayer({ name: pname('oth'), ...avatar });
    assert.equal(await code(admin.mergePlayers(keep.id, other.id)), 'conflict');
  });

  test('deletePlayer conflict when has matches', async (t) => {
    if (!h.adminLogin) return t.skip('no admin login');
    const { user, admin } = await setup();
    const a = await user('a');
    const p = await mkPlayer(a.c, 'p');
    const q = await mkPlayer(a.c, 'q');
    await a.c.saveMatch(rec({ teams: [{ name: 'A', players: [p.id] }, { name: 'B', players: [q.id] }] }));
    assert.equal(await code(admin.deletePlayer(p.id)), 'conflict');
  });

  test('setInviteCode changes the code for new signups', async (t) => {
    if (!h.adminLogin || h.skipTime) return t.skip('would change the shared invite code');
    const { admin, b } = await setup();
    const fresh = h.prefix + 'KOD' + rnd();
    await admin.setInviteCode(fresh);
    try {
      assert.equal(await code(h.client(b).signUp(uname('n'), PW, h.inviteCode)), 'invalid_invite');
      await h.client(b).signUp(uname('n'), PW, fresh);
    } finally { await admin.setInviteCode(h.inviteCode); }
  });

  test('exportAll has all collections', async () => {
    const { user } = await setup();
    const { c } = await user('a');
    const p = await mkPlayer(c, 'p');
    const m = clean(await duel(c));
    await c.saveMatch(m);
    const all = await c.exportAll();
    assert.ok(all.exported_at);
    assert.ok(all.players.some(x => x.id === p.id));
    assert.ok(all.matches.some(x => x.id === m.id));
    assert.ok(Array.isArray(all.tournaments));
  });

  // --- QA paket 1 ---

  test('Q1: another member cannot overwrite or reopen a match; owner and admin can', async () => {
    const { user, admin } = await setup();
    const a = await user('a'), b2 = await user('b');
    const m = clean(await duel(a.c));
    await a.c.saveMatch(m);
    assert.equal(await code(b2.c.saveMatch(withTurns({ ...m, winner_team: 1 }))), 'forbidden');
    assert.equal((await findM(a.c, m.id)).winner_team, 0);
    // sahibi ayni maci tekrar gonderebilir ve degistirebilir
    await a.c.saveMatch(withTurns({ ...m, winner_team: 1 }));
    assert.equal((await findM(a.c, m.id)).winner_team, 1);
    // silinmis maci baskasi geri acamaz
    await a.c.deleteMatch(m.id);
    assert.equal(await code(b2.c.saveMatch(m)), 'forbidden');
    assert.ok((await findM(a.c, m.id)).deleted_at);
    await a.c.saveMatch(m);
    assert.equal((await findM(a.c, m.id)).deleted_at, null);
    if (admin) {
      await admin.saveMatch(withTurns({ ...m, winner_team: 0 }));
      const got = await findM(a.c, m.id);
      assert.equal(got.winner_team, 0);
      assert.equal(got.created_by, a.s.userId);
    }
  });

  test('Q1: reportTournamentMatch cannot overwrite another member\'s match', async (t) => {
    const { user } = await setup();
    const a = await user('a'), b2 = await user('b');
    if (await otherActive(a.c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(a.c);
    try {
      const m1 = tmatch(tour, teams, 'r1m0', 0, 1, 0);
      assert.equal((await a.c.reportTournamentMatch(m1)).accepted, true);
      assert.equal(await code(b2.c.reportTournamentMatch(withTurns({ ...m1, winner_team: 1 }))), 'forbidden');
      assert.equal((await findM(a.c, m1.id)).winner_team, 0);
      assert.equal((await findT(a.c, tour.id)).status, 'active');
    } finally { await a.c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('Q2: match content is validated', async () => {
    const { user } = await setup();
    const { c } = await user('a');
    const base = await duel(c);
    const { _p: p, _q: q } = base;
    const stranger = await mkPlayer(c, 'str');
    const gone = await mkPlayer(c, 'gone');
    const teams2 = [{ name: 'A', players: [p] }, { name: 'B', players: [q] }];
    const turn = (over = {}) => ({ seq: 0, team: 0, player_id: p, round: 1, score: 60, bust: false, finish: false, ...over });
    const soon = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const cases = {
      'score over 180': { turns: [turn({ score: 181 })] },
      'negative score': { turns: [turn({ score: -5 })] },
      'team out of range': { turns: [turn({ team: 2 })] },
      'negative team': { turns: [turn({ team: -1 })] },
      'player not in that team': { turns: [turn({ team: 1 })] },
      'unknown player in turn': { turns: [turn({ player_id: crypto.randomUUID() })] },
      'round zero': { turns: [turn({ round: 0 })] },
      'huge round': { turns: [turn({ round: 100000 })] },
      'too many turns': { turns: Array.from({ length: 3001 }, (_, i) => turn({ seq: i, score: 0, bust: true })) },
      'empty team': { teams: [{ name: 'A', players: [p] }, { name: 'B', players: [] }] },
      'five players in a team': { teams: [{ name: 'A', players: [p, ...(await Promise.all([1, 2, 3, 4].map(i => mkPlayer(c, 'f' + i)))).map(x => x.id)] }, { name: 'B', players: [q] }] },
      'five teams': { teams: [...teams2, ...(await Promise.all([1, 2, 3].map(async i => ({ name: 'T' + i, players: [(await mkPlayer(c, 'g' + i)).id] }))))] },
      'same player in both teams': { teams: [{ name: 'A', players: [p] }, { name: 'B', players: [p] }] },
      'same player twice in a team': { teams: [{ name: 'A', players: [p, p] }, { name: 'B', players: [q] }] },
      'unknown player in team': { teams: [{ name: 'A', players: [p] }, { name: 'B', players: [crypto.randomUUID()] }] },
      'winner out of range': { winner_team: 2 },
      'negative winner': { winner_team: -1 },
      'start score too low': { start_score: 1 },
      'start score too high': { start_score: 10000 },
      'played far in the future': { played_at: soon },
    };
    for (const [name, over] of Object.entries(cases)) {
      assert.equal(await code(c.saveMatch(clean({ ...base, id: crypto.randomUUID(), ...over }))), 'invalid', name);
    }
    // gecerli sinirlar kabul edilir
    const fine = withTurns(clean({ ...base, id: crypto.randomUUID(), start_score: 9999 }));
    assert.equal(await code(c.saveMatch(fine)), null);
    // Bust'li gecerli oyun: A 100'den 120 atip bust olur, B 0 atar, A tam 100 ile bitirir.
    const withBust = clean({ ...base, id: crypto.randomUUID(), start_score: 100 });
    withBust.turns = logFrom(withBust.teams, 100, [120, 0, 100]);
    assert.equal(await code(c.saveMatch(withBust)), null);
    const four = await Promise.all([0, 1, 2, 3].map(i => mkPlayer(c, 'h' + i)));
    const four2 = await Promise.all([0, 1, 2, 3].map(i => mkPlayer(c, 'k' + i)));
    const big = withTurns(clean({ ...base, id: crypto.randomUUID(), start_score: 2,
      teams: [{ name: 'A', players: four.map(x => x.id) }, { name: 'B', players: four2.map(x => x.id) }] }));
    assert.equal(await code(c.saveMatch(big)), null);
    const nearFuture = clean({ ...base, id: crypto.randomUUID(), played_at: new Date(Date.now() + 30 * 60000).toISOString() });
    assert.equal(await code(c.saveMatch(nearFuture)), null);
    void stranger; void gone;
  });

  test('K1: turlar gercek bir oyunu anlatmayan mac reddedilir', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    const base = clean(await duel(c)); // A (0) kazanir: 301'i 60'arla bitirir, B 0 atar
    const mut = f => { const m = JSON.parse(JSON.stringify({ ...base, id: crypto.randomUUID() })); f(m); return m; };
    const cases = {
      'bos turlar': mut(m => { m.turns = []; }),
      'turlar yok': mut(m => { delete m.turns; }),
      'kazanan sifira inmemis': mut(m => { m.winner_team = 1; }),
      'son tur bitiris degil': mut(m => { m.turns.pop(); }),
      'ayni takim ust uste': mut(m => { m.turns[1].team = 0; m.turns[1].player_id = base.turns[0].player_id; }),
      'bust isareti yanlis': mut(m => { m.turns[1].bust = true; }),
      'kalan sifirken finish yok': mut(m => { m.turns[m.turns.length - 1].finish = false; }),
      'erken finish': mut(m => { m.turns[0].finish = true; }),
      'tur numarasi yanlis': mut(m => { m.turns[2].round = 1; }),
      'seq boslugu': mut(m => { m.turns[1].seq = 99; }),
      'ayni seq iki kez': mut(m => { m.turns[1].seq = 0; }),
      'bitisten sonra tur': mut(m => { const n = m.turns.length; m.turns.push({ ...m.turns[1], seq: n, round: Math.floor(n / 2) + 1 }); }),
    };
    for (const [name, m] of Object.entries(cases)) {
      assert.equal(await code(c.saveMatch(m)), 'invalid', name);
    }
    // takim icinde oyuncu sirasi: ikinci tur ikinci oyuncunun olmali
    const p2 = await mkPlayer(c, 'p2');
    const pair = withTurns({ ...base, id: crypto.randomUUID(), teams: [{ name: 'A', players: [base.teams[0].players[0], p2.id] }, base.teams[1]] });
    assert.equal(await code(c.saveMatch(pair)), null, 'gecerli ciftli mac');
    const cheat = JSON.parse(JSON.stringify({ ...pair, id: crypto.randomUUID() }));
    cheat.turns[2].player_id = cheat.turns[0].player_id;
    assert.equal(await code(c.saveMatch(cheat)), 'invalid', 'oyuncu sirasi bozuk');
    // turnuva maci da ayni kurala tabi
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      const fake = { ...tmatch(tour, teams, 'r1m0', 0, 1, 0), turns: [] };
      assert.equal(await code(c.reportTournamentMatch(fake)), 'invalid');
      assert.equal(await findM(c, fake.id), undefined);
    } finally { await c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('Q3: saveMatch refuses tournament fields; tournament matches go through reportTournamentMatch', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const { tour, teams } = await mkTournament(c);
    try {
      const m = tmatch(tour, teams, 'r1m0', 0, 1, 0);
      assert.equal(await code(c.saveMatch(m)), 'invalid');
      assert.equal(await code(c.saveMatch({ ...m, tournament_slot: null })), 'invalid');
      assert.equal(await code(c.saveMatch({ ...m, tournament_id: null })), 'invalid');
      assert.equal(await findM(c, m.id), undefined);
      assert.equal((await c.reportTournamentMatch(m)).accepted, true);
      // turnuva maci saveMatch ile yeniden yazilip turnuvadan koparilamaz
      assert.equal(await code(c.saveMatch({ ...m, tournament_id: null, tournament_slot: null })), 'invalid');
      assert.equal((await findM(c, m.id)).tournament_slot, 'r1m0');
    } finally { await c.cancelTournament(tour.id).catch(() => {}); }
  });

  test('Q5: deleting a finished tournament match is refused while another tournament is active', async (t) => {
    const { user } = await setup();
    const { c } = await user('a');
    if (await otherActive(c)) return t.skip('backend has an active tournament');
    const one = await mkTournament(c);
    let two = null;
    try {
      assert.equal((await c.reportTournamentMatch(tmatch(one.tour, one.teams, 'r1m0', 0, 1, 0))).accepted, true);
      assert.equal((await c.reportTournamentMatch(tmatch(one.tour, one.teams, 'r1m1', 2, 3, 1))).accepted, true);
      const fin = tmatch(one.tour, one.teams, 'r2m0', 0, 3, 1);
      assert.equal((await c.reportTournamentMatch(fin)).accepted, true);
      assert.equal((await findT(c, one.tour.id)).status, 'done');
      two = await mkTournament(c);
      assert.equal(await code(c.deleteMatch(fin.id)), 'conflict');
      assert.equal(await reasonOf(c.deleteMatch(fin.id)), 'tournament_busy');
      assert.equal((await findM(c, fin.id)).deleted_at, null);
      assert.equal((await findT(c, one.tour.id)).status, 'done');
      // baska aktif turnuva kalmayinca bugunku davranis: silinir, turnuva yeniden aktif olur
      await c.cancelTournament(two.tour.id);
      await c.deleteMatch(fin.id);
      assert.equal((await findT(c, one.tour.id)).status, 'active');
    } finally {
      if (two) await c.cancelTournament(two.tour.id).catch(() => {});
      await c.cancelTournament(one.tour.id).catch(() => {});
    }
  });
}
