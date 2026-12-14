const MIN_RANKED = 3;

const ymFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit' });
const ym = d => ymFmt.format(d);

export function periodFilter(matches, period, now) {
  const live = matches.filter(m => !m.deleted_at);
  if (period !== 'month') return live;
  const cur = ym(now);
  return live.filter(m => ym(new Date(m.played_at)) === cur);
}

const byNewest = (a, b) => new Date(b.played_at) - new Date(a.played_at);

export function playerMatches(matches, playerId) {
  return matches
    .filter(m => !m.deleted_at && m.teams.some(t => t.players.includes(playerId)))
    .sort(byNewest);
}

export function playerStats(matches, playerId) {
  const mine = playerMatches(matches, playerId);
  let wins = 0, turns = 0, total = 0, best = 0, finishes = 0, busts = 0, t100 = 0, t140 = 0;
  const form = [];
  for (const m of mine) {
    const ti = m.teams.findIndex(t => t.players.includes(playerId));
    const won = m.winner_team === ti;
    if (won) wins++;
    if (form.length < 5) form.push(won ? 'W' : 'L');
    for (const t of m.turns || []) {
      if (t.player_id !== playerId) continue;
      turns++;
      if (t.bust) { busts++; continue; }
      total += t.score;
      if (t.score > best) best = t.score;
      if (t.score >= 100) t100++;
      if (t.score >= 140) t140++;
      if (t.finish) finishes++;
    }
  }
  const played = mine.length;
  return {
    played, wins,
    winPct: played ? (wins / played) * 100 : 0,
    turns, total,
    avg: turns ? total / turns : 0,
    best, finishes, busts, t100, t140, form,
  };
}

export function leaderboard(matches, players, period, now) {
  const ms = periodFilter(matches, period, now);
  const ranked = [], few = [];
  for (const player of players) {
    const s = playerStats(ms, player.id);
    if (!s.played) continue;
    (s.played >= MIN_RANKED ? ranked : few).push({ player, ...s });
  }
  ranked.sort((a, b) => b.winPct - a.winPct || b.avg - a.avg);
  few.sort((a, b) => b.played - a.played);
  return { ranked, few };
}
