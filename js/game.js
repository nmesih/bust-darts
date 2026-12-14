// Saf maç motoru: DOM, ağ ve depolama yok.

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
  if (!S || S.screen !== 'game' || !Number.isInteger(v) || v > 180) return 'invalid';
  const snap = { ...S }; delete snap.hist;
  S.hist.push(JSON.stringify(snap));
  if (S.hist.length > 300) S.hist.shift();
  const t = S.teams[S.ti], p = t.players[t.pi], e = { t: S.ti, p: t.pi, v, r: S.round };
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
  const h = S.hist, prev = JSON.parse(h.pop());
  prev.hist = h;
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

// Cevrimdisi misafir sunucudaki oyuncuyla birlesince calisan oyunun oyuncu kimligini yeniler (yerinde).
export function remapGamePlayer(S, from, to) {
  if (!S || !Array.isArray(S.teams)) return S;
  for (const t of S.teams) for (const p of t.players || []) if (p.id === from) p.id = to;
  if (Array.isArray(S.hist)) S.hist = S.hist.map(h => String(h).split(from).join(to));
  return S;
}

// Kurulum secimleri (cfg.teams[].players: kimlik ya da null) icin ayni islem.
export function remapSetupPlayer(cfg, from, to) {
  if (!cfg || !Array.isArray(cfg.teams)) return cfg;
  for (const t of cfg.teams) if (Array.isArray(t.players)) t.players = t.players.map(id => (id === from ? to : id));
  return cfg;
}
