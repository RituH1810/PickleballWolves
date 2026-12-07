import { NextResponse } from "next/server";
import { MembershipStatus } from "@prisma/client";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { canRunRoundRobin, isRoundRobinParticipant } from "@/lib/round-robin-access";
import { predictMatch } from "@/lib/match-prediction";
import { ratingStakes } from "@/lib/rating";

export async function GET(_request: Request, context: { params: Promise<{ roundRobinId: string }> }) {
  const { roundRobinId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const roundRobin = await prisma.roundRobin.findUnique({
    where: { id: roundRobinId },
    include: {
      group: { select: { id: true, name: true, location: true } },
      rsvps: { include: { user: { select: { id: true, name: true, isGuest: true } } } },
      rounds: { orderBy: { roundNumber: "asc" }, include: { matches: { where: { deletedAt: null }, orderBy: { courtNumber: "asc" }, include: { players: { include: { user: { select: { id: true, name: true } } } }, scores: true } } } },
      // Matches created one-off via "Create match" instead of through generate/add-round --
      // they belong to the round robin directly but aren't attached to any numbered Round. Listed in
      // the order they were created, which is how the page numbers them.
      matches: { where: { roundId: null, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { players: { include: { user: { select: { id: true, name: true } } } }, scores: true } },
    },
  });
  if (!roundRobin) return NextResponse.json({ error: "Round robin not found." }, { status: 404 });

  // Group round robins are private to the group -- non-members (including logged-out
  // visitors) get the same "not found" response as a bad id, so we don't leak that a
  // group-only round robin exists to people outside the group.
  let isGroupMember = false;
  if (roundRobin.groupId) {
    const membership = user ? await prisma.membership.findUnique({ where: { groupId_userId: { groupId: roundRobin.groupId, userId: user.id } } }) : null;
    isGroupMember = Boolean(membership && membership.status === MembershipStatus.ACTIVE);
    // Players added from outside the group can see the game they're in.
    if (!isGroupMember && roundRobin.createdById !== user?.id && !(user && roundRobin.coHostIds.includes(user.id)) && !(user && await isRoundRobinParticipant(roundRobinId, user.id))) return NextResponse.json({ error: "Round robin not found." }, { status: 404 });
  }

  const [organizer, coHosts, canRun] = await Promise.all([
    prisma.user.findUnique({ where: { id: roundRobin.createdById }, select: { name: true } }),
    roundRobin.coHostIds.length ? prisma.user.findMany({ where: { id: { in: roundRobin.coHostIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    user ? canRunRoundRobin(roundRobin, user.id) : false,
  ]);
  const hasScores = roundRobin.rounds.some((round) => round.matches.some((match) => match.scores.length > 0)) || roundRobin.matches.some((match) => match.scores.length > 0);

  // In a group game, flag anyone the organizer brought in from outside the group.
  const joinedRsvps = roundRobin.rsvps.filter((rsvp) => rsvp.status === "JOINED");
  const memberIds = roundRobin.groupId ? new Set((await prisma.membership.findMany({ where: { groupId: roundRobin.groupId, status: MembershipStatus.ACTIVE, userId: { in: joinedRsvps.map((rsvp) => rsvp.userId) } }, select: { userId: true } })).map((membership) => membership.userId)) : null;
  const joinedPlayers = joinedRsvps.map((rsvp) => ({ id: rsvp.user.id, name: rsvp.user.name, isGuest: rsvp.user.isGuest, fromOutside: memberIds ? !memberIds.has(rsvp.userId) : false }));
  // Skill ratings for anyone who can be put in a match, so "Suggest a match" can balance teams.
  const pickableIds = [...new Set([...joinedPlayers.map((player) => player.id), ...roundRobin.rounds.flatMap((round) => round.matches.flatMap((match) => match.players.map((player) => player.userId))), ...roundRobin.matches.flatMap((match) => match.players.map((player) => player.userId))])];
  const playerRatings = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: pickableIds } }, select: { id: true, skillRating: true } })).map((player) => [player.id, Number(player.skillRating)]));
  const myRsvpStatus = user ? roundRobin.rsvps.find((rsvp) => rsvp.userId === user.id)?.status ?? null : null;

  // Each match's win chances: scored matches use the ratings players had going in (so later rating
  // moves don't rewrite them, and upsets stay upsets); matches still to play use current ratings.
  type LoadedMatch = (typeof roundRobin.matches)[number];
  const scoredIds = [...roundRobin.rounds.flatMap((round) => round.matches), ...roundRobin.matches].filter((match) => match.scores.length).map((match) => match.id);
  const ratingBefore = new Map((scoredIds.length ? await prisma.ratingHistory.findMany({ where: { matchId: { in: scoredIds }, ladderId: null }, select: { matchId: true, userId: true, ratingBefore: true } }) : []).map((row) => [`${row.matchId}:${row.userId}`, Number(row.ratingBefore)]));
  const predictionFor = (match: LoadedMatch) => {
    const rating = (userId: string) => (match.scores.length ? ratingBefore.get(`${match.id}:${userId}`) : playerRatings[userId]);
    const side = (name: "A" | "B") => match.players.filter((player) => player.side === name).map((player) => rating(player.userId)).filter((value): value is number => typeof value === "number");
    const sideA = side("A");
    const sideB = side("B");
    // Only when every player has a rating -- a partial side would skew the average.
    return sideA.length + sideB.length === match.players.length ? predictMatch(sideA, sideB) : null;
  };
  // What a match still to play would do to the viewer's own rating, win or lose.
  const myRatedMatches = user ? await prisma.ratingHistory.count({ where: { userId: user.id, ladderId: null, matchId: { not: null } } }) : 0;
  const stakesFor = (match: LoadedMatch) => {
    const me = user && !match.scores.length ? match.players.find((player) => player.userId === user.id) : undefined;
    if (!me || match.players.some((player) => typeof playerRatings[player.userId] !== "number")) return null;
    const ratings = (inTeam: boolean) => match.players.filter((player) => (player.side === me.side) === inTeam).map((player) => playerRatings[player.userId]);
    return ratingStakes({ myRating: playerRatings[me.userId], myTeam: ratings(true), opponents: ratings(false), matchesPlayed: myRatedMatches });
  };

  return NextResponse.json({
    roundRobin: {
      ...roundRobin,
      organizerName: organizer?.name ?? "Unknown",
      isOwner: user ? roundRobin.createdById === user.id : false,
      // Organizer, co-host, or group organizer: can run the game (isOwner alone edits/deletes it).
      canRun,
      coHosts,
      hasScores,
      groupId: roundRobin.group?.id ?? null,
      groupName: roundRobin.group?.name ?? null,
      location: roundRobin.group?.location ?? null,
      joinedPlayers,
      joinedCount: joinedPlayers.length,
      playerRatings,
      myUserId: user?.id ?? null,
      myRsvpStatus,
      isGroupMember,
      rounds: roundRobin.rounds.map((round) => ({ ...round, matches: round.matches.map((match) => ({ ...match, prediction: predictionFor(match), myStakes: stakesFor(match), players: match.players.map((player) => ({ ...player, name: player.user.name })), scores: match.scores.map((score) => ({ ...score })) })) })),
      manualMatches: roundRobin.matches.map((match) => ({ ...match, prediction: predictionFor(match), myStakes: stakesFor(match), players: match.players.map((player) => ({ ...player, name: player.user.name })), scores: match.scores.map((score) => ({ ...score })) })),
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ roundRobinId: string }> }) {
  const { roundRobinId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to edit this round robin." }, { status: 401 });
  const roundRobin = await prisma.roundRobin.findUnique({ where: { id: roundRobinId } });
  if (!roundRobin) return NextResponse.json({ error: "Round robin not found." }, { status: 404 });
  // Anyone who can run it (organizer, co-hosts, group organizers) can change its format -- a
  // weekly-schedule game belongs to whoever made the schedule, not whoever is running tonight.
  if (!(await canRunRoundRobin(roundRobin, user.id))) return NextResponse.json({ error: "Only the organizer, a co-host or a group organizer can edit this round robin." }, { status: 403 });
  const existingScoreCount = await prisma.gameScore.count({ where: { match: { roundRobinId } } });
  if (existingScoreCount > 0) return NextResponse.json({ error: "Matches already have scores entered; this round robin can no longer be edited." }, { status: 400 });

  const body = await request.json();
  const partnerFormat = ["ROTATE", "MIXER", "FIXED", "MANUAL"].includes(body.partnerFormat) && (body.partnerFormat !== "MANUAL" || roundRobin.groupId) ? body.partnerFormat : roundRobin.partnerFormat;
  const playFormat = ["SINGLES", "DOUBLES", "MIXED"].includes(body.playFormat) ? body.playFormat : roundRobin.playFormat;
  let scheduledAt = roundRobin.scheduledAt;
  if (typeof body.scheduledAt === "string" && body.scheduledAt) {
    const parsed = new Date(body.scheduledAt);
    if (Number.isNaN(parsed.getTime())) return NextResponse.json({ error: "Enter a valid date and time." }, { status: 400 });
    scheduledAt = parsed;
  }
  if (roundRobin.groupId && !scheduledAt) return NextResponse.json({ error: "Pick a date and time so the group knows when to show up." }, { status: 400 });

  const updated = await prisma.roundRobin.update({
    where: { id: roundRobinId },
    data: {
      name: body.name?.trim() || roundRobin.name,
      format: body.format || roundRobin.format,
      partnerFormat,
      playFormat,
      scheduledAt,
      courtCount: Number(body.courtCount) || roundRobin.courtCount,
      roundCount: Number(body.roundCount) || roundRobin.roundCount,
      pointsToWin: [11, 15, 21].includes(Number(body.pointsToWin)) ? Number(body.pointsToWin) : roundRobin.pointsToWin,
      winBy: Number(body.winBy) === 2 ? 2 : 1,
      skillBalanced: typeof body.skillBalanced === "boolean" ? body.skillBalanced : roundRobin.skillBalanced,
    },
  });
  return NextResponse.json({ roundRobin: updated });
}

export async function DELETE(_request: Request, context: { params: Promise<{ roundRobinId: string }> }) {
  const { roundRobinId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to delete this round robin." }, { status: 401 });
  const roundRobin = await prisma.roundRobin.findUnique({ where: { id: roundRobinId } });
  if (!roundRobin) return NextResponse.json({ error: "Round robin not found." }, { status: 404 });
  if (roundRobin.createdById !== user.id) return NextResponse.json({ error: "Only the organizer can delete this round robin." }, { status: 403 });
  const scoreCount = await prisma.gameScore.count({ where: { match: { roundRobinId } } });
  if (scoreCount > 0) return NextResponse.json({ error: "Matches already have scores entered; end the round robin instead of deleting it." }, { status: 400 });

  // Match.roundRobinId/roundId are onDelete: SetNull, not Cascade, so matches (and their
  // players) have to be cleaned up explicitly before the round robin itself is removed.
  const matches = await prisma.match.findMany({ where: { roundRobinId }, select: { id: true } });
  const matchIds = matches.map((match) => match.id);
  await prisma.$transaction([
    prisma.matchPlayer.deleteMany({ where: { matchId: { in: matchIds } } }),
    prisma.match.deleteMany({ where: { id: { in: matchIds } } }),
    prisma.roundRobin.delete({ where: { id: roundRobinId } }),
  ]);
  return NextResponse.json({ success: true });
}
