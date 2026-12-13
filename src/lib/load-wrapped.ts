import { MatchStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { loadRoundRobinWins } from "@/lib/load-recap";
import { computeWrapped, computeWrappedGroup, type Wrapped, type WrappedGroup } from "@/lib/wrapped";

/** Jan 1 of `year` to Jan 1 of the next, in the club's time zone (New York is UTC-5 in January). */
export function yearWindow(year: number) {
  return { from: new Date(Date.UTC(year, 0, 1, 5)), to: new Date(Date.UTC(year + 1, 0, 1, 5)) };
}

const matchSelect = {
  id: true,
  updatedAt: true,
  roundRobinId: true,
  winnerSide: true,
  roundRobin: { select: { groupId: true, group: { select: { name: true } } } },
  players: { select: { userId: true, side: true, user: { select: { name: true } } } },
  scores: { select: { sideAScore: true, sideBScore: true } },
} as const;

/** A player's Wrapped for `year`, with their main group's year, or null if they didn't play. */
export async function loadWrapped(userId: string, year: number): Promise<{ playerName: string; wrapped: Wrapped; group: WrappedGroup | null } | null> {
  const { from, to } = yearWindow(year);
  const completed = { status: MatchStatus.COMPLETED, deletedAt: null, scores: { some: {} }, updatedAt: { gte: from, lt: to } };
  const [player, matches, ratingRows, titles] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.match.findMany({ where: { ...completed, players: { some: { userId } } }, select: matchSelect }),
    prisma.ratingHistory.findMany({ where: { userId, ladderId: null, matchId: { not: null }, createdAt: { gte: from, lt: to } }, select: { ratingBefore: true, ratingAfter: true, createdAt: true } }),
    loadRoundRobinWins(userId),
  ]);
  if (!player) return null;

  const wrapped = computeWrapped({
    userId,
    year,
    timeZone: APP_TIME_ZONE,
    titles: titles.filter((at) => at >= from && at < to).length,
    ratingRows: ratingRows.map((row) => ({ ratingBefore: Number(row.ratingBefore), ratingAfter: Number(row.ratingAfter), createdAt: row.createdAt })),
    matches: matches.map((match) => ({ id: match.id, playedAt: match.updatedAt, roundRobinId: match.roundRobinId, winnerSide: match.winnerSide, scores: match.scores, players: match.players.map((entry) => ({ userId: entry.userId, name: entry.user.name, side: entry.side })) })),
  });
  if (!wrapped) return null;

  // The group they played most in this year, and how its whole year went.
  const perGroup = new Map<string, { name: string; count: number }>();
  for (const match of matches) {
    const group = match.roundRobin?.groupId;
    if (group) perGroup.set(group, { name: match.roundRobin!.group?.name ?? "Your group", count: (perGroup.get(group)?.count ?? 0) + 1 });
  }
  const [mainGroupId, main] = [...perGroup.entries()].sort((a, b) => b[1].count - a[1].count)[0] ?? [];
  let group: WrappedGroup | null = null;
  if (mainGroupId && main) {
    const groupMatches = await prisma.match.findMany({ where: { ...completed, roundRobin: { groupId: mainGroupId } }, select: { players: { select: { userId: true } }, scores: { select: { sideAScore: true, sideBScore: true } } } });
    group = computeWrappedGroup(main.name, groupMatches, userId);
  }
  return { playerName: player.name, wrapped, group };
}
