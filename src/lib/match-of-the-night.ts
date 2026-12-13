// Match of the night: the closest, most dramatic match of a round robin, picked from its scores
// (nothing stored). Close losses deserve the spotlight too.

export type NightMatch = {
  id: string;
  players: { userId: string; name: string; side: "A" | "B" }[];
  scores: { sideAScore: number; sideBScore: number }[];
};

export type MatchOfTheNight = {
  matchId: string;
  winners: { userId: string; name: string }[];
  losers: { userId: string; name: string }[];
  /** Each game from the winners' side, e.g. ["11-9", "9-11", "12-10"]. */
  games: string[];
  /** Why it stood out, e.g. "Went the distance", "Won by 2 in extra points". */
  reasons: string[];
  drama: number;
};

/**
 * How dramatic a match was: every game decided by 3 or fewer scores (more the closer it was),
 * games that ran past 10-10 score extra, and a split match that went the distance scores most.
 */
export function dramaScore(scores: NightMatch["scores"]) {
  let drama = 0;
  let gamesA = 0;
  let gamesB = 0;
  for (const { sideAScore, sideBScore } of scores) {
    const margin = Math.abs(sideAScore - sideBScore);
    if (margin === 0) continue;
    if (sideAScore > sideBScore) gamesA += 1; else gamesB += 1;
    drama += Math.max(0, 4 - margin);
    if (Math.min(sideAScore, sideBScore) >= 10) drama += 2;
  }
  if (gamesA > 0 && gamesB > 0) drama += 3;
  return drama;
}

/** The night's most dramatic match, or null when no game was within 3 points. Ties go to more points played. */
export function matchOfTheNight(matches: NightMatch[]): MatchOfTheNight | null {
  let best: { match: NightMatch; drama: number; points: number } | null = null;
  for (const match of matches) {
    if (!match.scores.length || match.players.length < 2) continue;
    const drama = dramaScore(match.scores);
    const points = match.scores.reduce((total, score) => total + score.sideAScore + score.sideBScore, 0);
    if (drama > 0 && (!best || drama > best.drama || (drama === best.drama && points > best.points))) best = { match, drama, points };
  }
  if (!best) return null;

  const { match } = best;
  const pointsA = match.scores.reduce((total, score) => total + score.sideAScore, 0);
  const pointsB = match.scores.reduce((total, score) => total + score.sideBScore, 0);
  const gamesA = match.scores.filter((score) => score.sideAScore > score.sideBScore).length;
  const gamesB = match.scores.filter((score) => score.sideBScore > score.sideAScore).length;
  // The winner: more games, then more points (the same rule as results everywhere else).
  const winner: "A" | "B" = gamesA !== gamesB ? (gamesA > gamesB ? "A" : "B") : pointsA >= pointsB ? "A" : "B";
  const people = (side: "A" | "B") => match.players.filter((player) => player.side === side).map(({ userId, name }) => ({ userId, name }));
  const games = match.scores.map((score) => (winner === "A" ? `${score.sideAScore}-${score.sideBScore}` : `${score.sideBScore}-${score.sideAScore}`));

  const reasons: string[] = [];
  if (gamesA > 0 && gamesB > 0) reasons.push("Went the distance");
  if (match.scores.some((score) => Math.min(score.sideAScore, score.sideBScore) >= 10)) reasons.push("Extra points");
  const tightest = Math.min(...match.scores.map((score) => Math.abs(score.sideAScore - score.sideBScore)).filter((margin) => margin > 0));
  if (Number.isFinite(tightest) && tightest <= 2) reasons.push(`Decided by ${tightest}`);

  return { matchId: match.id, winners: people(winner), losers: people(winner === "A" ? "B" : "A"), games, reasons, drama: best.drama };
}

/** The feed/reaction id for a round robin's match of the night. */
export const matchOfTheNightFeedId = (roundRobinId: string) => `motn:${roundRobinId}`;
