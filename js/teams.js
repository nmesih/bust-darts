import { playerStats } from './stats.js';

const MIN_TURNS = 5;

export function ratingsFrom(matches) {
  const ids = new Set();
  for (const m of matches) {
    if (m.deleted_at) continue;
    for (const t of m.teams) for (const p of t.players) ids.add(p);
  }
  const out = new Map();
  for (const id of ids) {
    const s = playerStats(matches, id);
    out.set(id, s.turns >= MIN_TURNS ? s.avg : null);
  }
  return out;
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function median(vals) {
  if (!vals.length) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export function buildTeams(playerIds, teamCount, mode, ratings, rng = Math.random) {
  const n = playerIds.length;
  if (!Number.isInteger(teamCount) || teamCount < 1 || teamCount > n) {
    throw new Error('Takım sayısı oyuncu sayısından fazla olamaz');
  }
  if (mode !== 'balanced') {
    const mixed = shuffle(playerIds, rng);
    const teams = Array.from({ length: teamCount }, () => []);
    mixed.forEach((p, i) => teams[i % teamCount].push(p));
    return teams;
  }

  const known = playerIds.map(p => ratings.get(p)).filter(v => v != null);
  const fill = median(known);
  const rate = new Map(playerIds.map(p => [p, ratings.get(p) ?? fill]));

  // Shuffle first so ties come out in random order, then stable sort desc.
  const order = shuffle(playerIds, rng).sort((a, b) => rate.get(b) - rate.get(a));

  const cap = Array.from({ length: teamCount }, (_, i) => Math.floor(n / teamCount) + (i < n % teamCount ? 1 : 0));
  const teams = Array.from({ length: teamCount }, () => []);
  let idx = 0, dir = 1;
  for (const p of order) {
    while (teams[idx].length >= cap[idx]) {
      idx += dir;
      if (idx < 0 || idx >= teamCount) { dir = -dir; idx += dir; }
    }
    teams[idx].push(p);
    idx += dir;
    if (idx < 0 || idx >= teamCount) { dir = -dir; idx += dir; }
  }

  const sum = t => t.reduce((s, p) => s + rate.get(p), 0);
  const spread = () => { const s = teams.map(sum); return Math.max(...s) - Math.min(...s); };
  let best = spread(), improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let a = 0; a < teamCount; a++) for (let b = a + 1; b < teamCount; b++) {
      for (let i = 0; i < teams[a].length; i++) for (let j = 0; j < teams[b].length; j++) {
        [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]];
        const sp = spread();
        if (sp < best - 1e-9) { best = sp; improved = true; }
        else [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]];
      }
    }
  }
  return teams;
}
