// Saf maç motoru: DOM, ağ ve depolama yok.

// Üç dartla atılamayan turlar (en çok 180; 163, 166, 169, 172, 173, 175, 176, 178, 179 yapılamaz).
export const IMPOSSIBLE_SCORES = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
export const canThrow = v => Number.isInteger(v) && v >= 0 && v <= 180 && !IMPOSSIBLE_SCORES.has(v);

export function newGame(start, teams, starter) {
  return {
    screen: 'game',
    start,
    teams: teams.map((t, i) => ({
      name: t.name, c: i, rem: start, pi: 0,
      players: t.players.map(p => ({ id: p.id, name: p.name, total: 0, turns: 0, best: 0, busts: 0 })),
    })),
    ti: starter, starter, round: 1, log: [], hist: [], winner: null,
  };
}

// S'yi yerinde değiştirir. 'invalid' | 'turn' | 'bust' | 'win'
export function submit(S, v) {
  if (!S || S.screen !== 'game' || !canThrow(v)) return 'invalid';
  const t = S.teams[S.ti], p = t.players[t.pi];
  // Geri alma için yalnız bu turda değişecek alanlar: kare büyümez (tüm durumun kopyası tutulmaz).
  S.hist.push({ ti: S.ti, round: S.round, pi: t.pi, rem: t.rem, p: [p.total, p.turns, p.best, p.busts] });
  if (S.hist.length > 300) S.hist.shift();
  const e = { t: S.ti, p: t.pi, v, r: S.round };
  p.turns++;
  let result = 'turn';
  if (v > t.rem) {
    p.busts++; e.bust = 1; result = 'bust';
  } else {
    t.rem -= v; p.total += v; p.best = Math.max(p.best, v);
    if (t.rem === 0) { e.win = 1; S.log.push(e); S.winner = S.ti; S.screen = 'end'; return 'win'; }
  }
  S.log.push(e);
  t.pi = (t.pi + 1) % t.players.length;
  S.ti = (S.ti + 1) % S.teams.length;
  if (S.ti === S.starter) S.round++;
  return result;
}

// Önceki durumu döndürür (yeni nesne), geri alınacak bir şey yoksa null.
export function undo(S) {
  if (!S || !S.hist || !S.hist.length) return null;
  const h = S.hist, entry = h.pop();
  // Eski biçim: tüm durumun JSON kopyası (eski kaydedilmiş oyunlar).
  if (typeof entry === 'string') { const prev = JSON.parse(entry); prev.hist = h; return prev; }
  const prev = JSON.parse(JSON.stringify({ ...S, hist: [] }));
  prev.hist = h;
  prev.log.pop();
  prev.ti = entry.ti; prev.round = entry.round; prev.winner = null; prev.screen = 'game';
  const t = prev.teams[entry.ti], p = t.players[entry.pi];
  t.pi = entry.pi; t.rem = entry.rem;
  [p.total, p.turns, p.best, p.busts] = entry.p;
  return prev;
}

export function toMatchRecord(S, { id, playedAt, createdBy, tournamentId = null, tournamentSlot = null, tteams = null }) {
  return {
    id,
    played_at: playedAt,
    start_score: S.start,
    teams: S.teams.map((t, i) => {
      const o = { name: t.name, players: t.players.map(p => p.id) };
      if (tteams) o.tteam = tteams[i];
      return o;
    }),
    winner_team: S.winner,
    created_by: createdBy,
    tournament_id: tournamentId,
    tournament_slot: tournamentSlot,
    deleted_at: null,
    turns: S.log.map((e, seq) => ({
      seq, team: e.t, player_id: S.teams[e.t].players[e.p].id,
      round: e.r, score: e.v, bust: !!e.bust, finish: !!e.win,
    })),
  };
}

// Kaydin turlari bu motorla oynanmis bir maci mi anlatiyor? (SQL _check_game ile ayni kurallar.)
// Bicim (alan tipleri, sinirlar, oyuncunun takimda olmasi) ayrica denetlenir; burada yalniz oyun akisi:
// ilk turu atan takimdan baslayip takimlar sirayla, takim icinde oyuncular sirayla atar; tur numarasi
// her takim bir kez atinca artar; kalani asan tur bust'tir ve kalani degistirmez; kalan tam 0 olan tur
// bitiristir, son turdur ve kazanan takima aittir.
export function validGameLog(rec) {
  const teams = rec && rec.teams, turns = rec && rec.turns;
  if (!Array.isArray(teams) || !Array.isArray(turns) || !turns.length) return false;
  const n = teams.length;
  const log = turns.slice().sort((a, b) => a.seq - b.seq);
  const rem = teams.map(() => rec.start_score), cnt = teams.map(() => 0);
  const first = log[0].team;
  for (let k = 0; k < log.length; k++) {
    const x = log[k];
    if (x.seq !== k || x.team !== (first + k) % n || x.round !== Math.floor(k / n) + 1) return false;
    const pl = teams[x.team].players;
    if (x.player_id !== pl[cnt[x.team] % pl.length]) return false;
    if (x.bust !== (x.score > rem[x.team])) return false;
    if (!x.bust) rem[x.team] -= x.score;
    if (x.finish !== (rem[x.team] === 0)) return false;
    if (x.finish && k !== log.length - 1) return false;
    cnt[x.team]++;
  }
  const last = log[log.length - 1];
  return last.finish && last.team === rec.winner_team;
}

// Cevrimdisi misafir sunucudaki oyuncuyla birlesince calisan oyunun oyuncu kimligini yeniler (yerinde).
export function remapGamePlayer(S, from, to) {
  if (!S || !Array.isArray(S.teams)) return S;
  for (const t of S.teams) for (const p of t.players || []) if (p.id === from) p.id = to;
  if (Array.isArray(S.hist)) S.hist = S.hist.map(h => (typeof h === 'string' ? h.split(from).join(to) : h));
  return S;
}

// Kurulum secimleri (cfg.teams[].players: kimlik ya da null) icin ayni islem.
export function remapSetupPlayer(cfg, from, to) {
  if (!cfg || !Array.isArray(cfg.teams)) return cfg;
  for (const t of cfg.teams) if (Array.isArray(t.players)) t.players = t.players.map(id => (id === from ? to : id));
  return cfg;
}
