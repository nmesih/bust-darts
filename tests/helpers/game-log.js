// Testler icin gecerli oyun kaydi (turns) ureticisi: sunucu ve MemoryStore turlari oyun motoruna gore
// yeniden oynatir (validGameLog / SQL _check_game), bu yuzden test maclarinin turlari da gercek bir oyun olmali.

// Verilen skorlari sirayla oynatir: ilk tur `first` takiminin, sonra takimlar ve takim icinde oyuncular sirayla.
// bust/finish/round motorla ayni kuralla hesaplanir.
export function logFrom(teams, start, scores, first = 0) {
  const n = teams.length, rem = teams.map(() => start), cnt = teams.map(() => 0);
  return scores.map((score, seq) => {
    const team = (first + seq) % n, pl = teams[team].players;
    const player_id = pl[cnt[team]++ % pl.length];
    const bust = score > rem[team];
    if (!bust) rem[team] -= score;
    return { seq, team, player_id, round: Math.floor(seq / n) + 1, score, bust, finish: rem[team] === 0 };
  });
}

// Kazanan takim ilk atar, her turunda 60 (kalan 60 ya da azsa tam kalan) atip bitirir; digerleri 0 atar.
export function playedTurns(teams, winner, start) {
  const n = teams.length, scores = [];
  let rem = start;
  for (let k = 0; rem > 0; k++) {
    if (k % n) { scores.push(0); continue; }
    const v = Math.min(60, rem);
    scores.push(v); rem -= v;
  }
  return logFrom(teams, start, scores, winner);
}

export const withTurns = rec => ({ ...rec, turns: playedTurns(rec.teams, rec.winner_team, rec.start_score) });
