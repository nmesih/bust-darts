// Turnuva ağacı: saf mantık, DOM ve ağ yok.

export function roundsOf(size) { return Math.round(Math.log2(size)); }
export function slotId(round, index) { return `r${round}m${index}`; }
export function finalSlot(size) { return slotId(roundsOf(size), 0); }

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function makeDraw(teamCount, rng = Math.random) {
  if (!Number.isInteger(teamCount) || teamCount < 3) throw new Error('En az 3 takım gerekli');
  let size = 4;
  while (size < teamCount) size *= 2;
  const byes = size - teamCount;
  const order = shuffle(Array.from({ length: teamCount }, (_, i) => i), rng);
  const pairs = [];
  for (let i = 0; i < byes; i++) pairs.push([order[i], null]);
  for (let i = byes; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  return { size, pairs: shuffle(pairs, rng) };
}

function liveMatches(tournament, matches) {
  return matches
    .map((m, i) => [m, i])
    .filter(([m]) => m.tournament_id === tournament.id && !m.deleted_at && m.teams && m.teams.length === 2)
    .sort((a, b) => (a[0].played_at < b[0].played_at ? -1 : a[0].played_at > b[0].played_at ? 1 : a[1] - b[1]))
    .map(([m]) => m);
}

export function bracketState(tournament, matches) {
  const { size, pairs } = tournament.draw;
  const R = roundsOf(size);
  const bySlot = new Map();
  for (const m of liveMatches(tournament, matches)) {
    if (!bySlot.has(m.tournament_slot)) bySlot.set(m.tournament_slot, []);
    bySlot.get(m.tournament_slot).push(m);
  }
  const rounds = [];
  for (let r = 1; r <= R; r++) {
    const row = [];
    for (let i = 0; i < size / Math.pow(2, r); i++) {
      const slot = slotId(r, i);
      const teams = r === 1
        ? [pairs[i][0] ?? null, pairs[i][1] ?? null]
        : [rounds[r - 2][2 * i].winner, rounds[r - 2][2 * i + 1].winner];
      const bestOf = r === R ? tournament.final_best_of : 1;
      const s = { slot, round: r, teams, bestOf, wins: [0, 0], winner: null, bye: false, playable: false, matchIds: [] };
      const known = teams[0] !== null && teams[1] !== null;
      if (r === 1 && (teams[0] === null) !== (teams[1] === null)) {
        s.bye = true;
        s.winner = teams[0] ?? teams[1];
      } else if (known) {
        const need = Math.floor(bestOf / 2) + 1;
        for (const m of bySlot.get(slot) || []) {
          if (s.winner !== null) break;
          const t0 = m.teams[0].tteam, t1 = m.teams[1].tteam;
          const ok = (t0 === teams[0] && t1 === teams[1]) || (t0 === teams[1] && t1 === teams[0]);
          if (!ok) continue;
          const w = m.teams[m.winner_team].tteam;
          s.wins[w === teams[0] ? 0 : 1]++;
          s.matchIds.push(m.id);
          if (s.wins[0] >= need) s.winner = teams[0];
          else if (s.wins[1] >= need) s.winner = teams[1];
        }
        s.playable = s.winner === null;
      }
      row.push(s);
    }
    rounds.push(row);
  }
  return { rounds, champion: rounds[R - 1][0].winner };
}

// Baskasinin 'oynatiyor' kaydi: suresi dolmamis ve o eslesmede kayittan sonra mac bitmemis olmali (seri finallerde sonraki ayak).
export function activeClaim(claims, matches, { tid, slot, userId, now = Date.now(), ttlMs }) {
  let lastEnd = '';
  for (const m of matches) {
    if (m.tournament_id === tid && m.tournament_slot === slot && !m.deleted_at && m.played_at > lastEnd) lastEnd = m.played_at;
  }
  return claims.find(c => c.slot === slot && c.user_id !== userId
    && now - new Date(c.claimed_at).getTime() < ttlMs
    && (!lastEnd || new Date(c.claimed_at).getTime() > new Date(lastEnd).getTime())) || null;
}

// Sampiyonluk tarihi: finali kararlastiran macin played_at'i; mac yoksa turnuvanin olusturulma zamani.
export function championDate(tournament, matches) {
  const { rounds } = bracketState(tournament, matches);
  const fin = rounds[rounds.length - 1][0];
  const last = fin.matchIds.length ? matches.find(m => m.id === fin.matchIds[fin.matchIds.length - 1]) : null;
  return last ? last.played_at : tournament.created_at;
}

export function canDeleteMatch(tournament, matches, matchId) {
  const m = matches.find(x => x.id === matchId);
  if (!m || m.tournament_id !== tournament.id || !m.tournament_slot) return true;
  const { rounds } = bracketState(tournament, matches);
  const slot = rounds.flat().find(s => s.slot === m.tournament_slot);
  if (!slot || !slot.matchIds.includes(matchId) || slot.winner === null) return true;
  const next = rounds[slot.round]?.[Math.floor(Number(slot.slot.split('m')[1]) / 2)];
  return !(next && next.matchIds.length > 0);
}

export function seriesLabel(slot) {
  return slot.bestOf === 1 ? '' : `${slot.wins[0]}-${slot.wins[1]}`;
}
