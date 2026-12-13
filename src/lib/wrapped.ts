// Wolves Wrapped: a player's year in pickleball, worked out from their results (nothing stored).
// It opens in December and stays up through January for the year just finished.

import { winningSide } from "./achievements";
import { isPickle } from "./pickle";

export type WrappedMatch = {
  id: string;
  playedAt: Date;
  roundRobinId: string | null;
  winnerSide: "A" | "B" | null;
  players: { userId: string; name: string; side: "A" | "B" }[];
  scores: { sideAScore: number; sideBScore: number }[];
};

type Person = { userId: string; name: string };
type WinLoss = { wins: number; losses: number };
export type WrappedPerson = Person & WinLoss & { matches: number };

export type Wrapped = {
  year: number;
  matches: number;
  wins: number;
  losses: number;
  winPct: number;
  games: number;
  gamesWon: number;
  pointsFor: number;
  pointsAgainst: number;
  nights: number;
  titles: number;
  pickles: number;
  longestStreak: number;
  biggestWin: { score: string; margin: number; opponents: string[]; partners: string[]; at: Date } | null;
  /** Most wins together (at least 2 matches). */
  bestPartner: WrappedPerson | null;
  /** Most matches together, when it isn't already the best partner. */
  mostPlayedPartner: WrappedPerson | null;
  partnerCount: number;
  /** The opponent who beat you most (at least 2 losses). */
  nemesis: WrappedPerson | null;
  /** The opponent you beat most (at least 2 wins). */
  favoriteOpponent: WrappedPerson | null;
  busiestMonth: { label: string; matches: number } | null;
  favoriteDay: { label: string; matches: number } | null;
  /** Games decided by 2 points or fewer. */
  closeGames: WinLoss;
  rating: { start: number; end: number; peak: number } | null;
  persona: { title: string; blurb: string };
};

export type WrappedGroup = { name: string; matches: number; games: number; points: number; players: number; myRank: number };

/** The year Wrapped covers on a date: this year in December, last year in January, otherwise none. */
export function wrappedYear(now: Date, timeZone: string) {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone }).format(now).split("-").map(Number);
  if (month === 12) return year;
  if (month === 1) return year - 1;
  return null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function busiest(counts: Map<string, number>) {
  let best: { label: string; matches: number } | null = null;
  for (const [label, matches] of counts) if (!best || matches > best.matches) best = { label, matches };
  return best;
}

/** The persona that fits best -- the first rule that matches, most distinctive first. */
function personaFor(stats: Omit<Wrapped, "persona" | "year">) {
  const closeTotal = stats.closeGames.wins + stats.closeGames.losses;
  const ratingGain = stats.rating ? stats.rating.end - stats.rating.start : 0;
  if (stats.titles >= 3) return { title: "The Crown Collector", blurb: `${stats.titles} round robin titles. The trophy shelf is getting crowded.` };
  if (stats.closeGames.wins >= 5 && stats.closeGames.wins / closeTotal >= 0.6) return { title: "Ice in the Veins", blurb: `You won ${stats.closeGames.wins} of ${closeTotal} games decided by 2 points or fewer.` };
  if (stats.pickles >= 3) return { title: "The Pickler", blurb: `${stats.pickles} shutouts. Nobody wants to see you across the net at 0-0.` };
  if (stats.matches >= 20 && stats.winPct >= 60) return { title: "The Apex Wolf", blurb: `A ${stats.winPct}% win rate over ${stats.matches} matches. You ran the pack.` };
  if (ratingGain >= 0.2) return { title: "The Climber", blurb: `Your rating rose ${ratingGain.toFixed(2)} this year. Up and up.` };
  if (stats.nights >= 20) return { title: "The Ironwolf", blurb: `${stats.nights} nights on court. If there was a game, you were there.` };
  if (stats.partnerCount >= 15) return { title: "The Social Wolf", blurb: `You teamed up with ${stats.partnerCount} different partners. Everyone's favorite pick.` };
  return { title: "The Pack Player", blurb: "Showing up, playing hard and making the group better." };
}

/** A player's year: totals, partners and rivals, streaks, rhythm, rating and a persona. Null with no matches. */
export function computeWrapped(input: {
  userId: string;
  year: number;
  matches: WrappedMatch[];
  ratingRows: { ratingBefore: number; ratingAfter: number; createdAt: Date }[];
  titles: number;
  timeZone: string;
}): Wrapped | null {
  const { userId, timeZone } = input;
  const ordered = [...input.matches].filter((match) => match.players.some((player) => player.userId === userId) && match.scores.length).sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime());
  if (!ordered.length) return null;

  let wins = 0, losses = 0, games = 0, gamesWon = 0, pointsFor = 0, pointsAgainst = 0, pickles = 0;
  let streak = 0, longestStreak = 0;
  const closeGames = { wins: 0, losses: 0 };
  let biggestWin: Wrapped["biggestWin"] = null;
  const partners = new Map<string, WrappedPerson>();
  const opponents = new Map<string, WrappedPerson>();
  const months = new Map<string, number>();
  const days = new Map<string, number>();
  const nights = new Set<string>();
  const tally = (map: Map<string, WrappedPerson>, person: Person, won: boolean) => {
    const entry = map.get(person.userId) ?? { ...person, wins: 0, losses: 0, matches: 0 };
    entry.matches += 1;
    if (won) entry.wins += 1; else entry.losses += 1;
    map.set(person.userId, entry);
  };

  for (const match of ordered) {
    const side = match.players.find((player) => player.userId === userId)!.side;
    const winner = winningSide(match);
    const won = winner === side;
    if (winner) {
      if (won) { wins += 1; streak += 1; longestStreak = Math.max(longestStreak, streak); } else { losses += 1; streak = 0; }
    }
    const mine = match.players.filter((player) => player.side === side && player.userId !== userId);
    const theirs = match.players.filter((player) => player.side !== side);
    if (winner) {
      for (const partner of mine) tally(partners, partner, won);
      for (const opponent of theirs) tally(opponents, opponent, won);
    }
    if (match.roundRobinId) nights.add(match.roundRobinId);
    const [month, weekday] = [new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone }).format(match.playedAt), new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(match.playedAt)];
    const monthLabel = MONTHS[Number(month) - 1];
    months.set(monthLabel, (months.get(monthLabel) ?? 0) + 1);
    days.set(weekday, (days.get(weekday) ?? 0) + 1);

    for (const score of match.scores) {
      const own = side === "A" ? score.sideAScore : score.sideBScore;
      const other = side === "A" ? score.sideBScore : score.sideAScore;
      games += 1;
      pointsFor += own;
      pointsAgainst += other;
      if (own > other) gamesWon += 1;
      if (isPickle(own, other)) pickles += 1;
      if (own !== other && Math.abs(own - other) <= 2) { if (own > other) closeGames.wins += 1; else closeGames.losses += 1; }
      if (own > other && (!biggestWin || own - other > biggestWin.margin)) biggestWin = { score: `${own}-${other}`, margin: own - other, opponents: theirs.map((player) => player.name), partners: mine.map((player) => player.name), at: match.playedAt };
    }
  }

  const ranked = (map: Map<string, WrappedPerson>, key: (entry: WrappedPerson) => number, min: number) =>
    [...map.values()].filter((entry) => key(entry) >= min).sort((a, b) => key(b) - key(a) || b.matches - a.matches || a.name.localeCompare(b.name))[0] ?? null;
  const bestPartner = ranked(partners, (entry) => entry.wins, 1);
  const bestPartnerQualified = bestPartner && bestPartner.matches >= 2 ? bestPartner : null;
  const mostPlayed = ranked(partners, (entry) => entry.matches, 2);

  const rows = [...input.ratingRows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const rating = rows.length ? { start: rows[0].ratingBefore, end: rows.at(-1)!.ratingAfter, peak: Math.max(rows[0].ratingBefore, ...rows.map((row) => row.ratingAfter)) } : null;

  const decided = wins + losses;
  const stats = {
    matches: ordered.length,
    wins,
    losses,
    winPct: decided ? Math.round((wins / decided) * 100) : 0,
    games,
    gamesWon,
    pointsFor,
    pointsAgainst,
    nights: nights.size,
    titles: input.titles,
    pickles,
    longestStreak,
    biggestWin,
    bestPartner: bestPartnerQualified,
    mostPlayedPartner: mostPlayed && mostPlayed.userId !== bestPartnerQualified?.userId ? mostPlayed : null,
    partnerCount: partners.size,
    nemesis: ranked(opponents, (entry) => entry.losses, 2),
    favoriteOpponent: ranked(opponents, (entry) => entry.wins, 2),
    busiestMonth: busiest(months),
    favoriteDay: busiest(days),
    closeGames,
    rating,
  };
  return { year: input.year, ...stats, persona: personaFor(stats) };
}

/** The group a player played most in, totalled for the year, with where they ranked by matches played. */
export function computeWrappedGroup(name: string, matches: { players: { userId: string }[]; scores: { sideAScore: number; sideBScore: number }[] }[], userId: string): WrappedGroup | null {
  if (!matches.length) return null;
  const played = new Map<string, number>();
  for (const match of matches) for (const player of match.players) played.set(player.userId, (played.get(player.userId) ?? 0) + 1);
  const mine = played.get(userId) ?? 0;
  return {
    name,
    matches: matches.length,
    games: matches.reduce((total, match) => total + match.scores.length, 0),
    points: matches.reduce((total, match) => total + match.scores.reduce((sum, score) => sum + score.sideAScore + score.sideBScore, 0), 0),
    players: played.size,
    myRank: 1 + [...played.values()].filter((count) => count > mine).length,
  };
}
