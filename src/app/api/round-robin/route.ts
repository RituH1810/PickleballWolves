import { NextResponse } from "next/server";
import { MembershipStatus } from "@prisma/client";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { upcomingCutoff } from "@/lib/upcoming";
import { ensureProfile } from "@/lib/server-profile";
import { notify } from "@/lib/notifications";
import { APP_TIME_ZONE } from "@/lib/app-time";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ roundRobins: [] });
  const roundRobins = await prisma.roundRobin.findMany({
    // Only what's still ahead or on tonight: past nights (played, or never started) drop off,
    // using the same cutoff as the dashboard.
    where: {
      status: { not: "COMPLETED" },
      AND: [
        { OR: [{ createdById: user.id }, { matches: { some: { players: { some: { userId: user.id } } } } }] },
        { OR: [{ scheduledAt: null }, { scheduledAt: { gte: upcomingCutoff() } }] },
      ],
    },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    include: { _count: { select: { matches: true } } },
  });
  const organizerIds = [...new Set(roundRobins.map((roundRobin) => roundRobin.createdById))];
  const organizers = await prisma.user.findMany({ where: { id: { in: organizerIds } }, select: { id: true, name: true } });
  const organizerNameById = new Map(organizers.map((organizer) => [organizer.id, organizer.name]));
  return NextResponse.json({
    roundRobins: roundRobins.map((roundRobin) => ({
      id: roundRobin.id,
      name: roundRobin.name,
      format: roundRobin.format,
      partnerFormat: roundRobin.partnerFormat,
      playFormat: roundRobin.playFormat,
      status: roundRobin.status,
      matchCount: roundRobin._count.matches,
      scheduledAt: roundRobin.scheduledAt,
      createdAt: roundRobin.createdAt,
      isOwner: roundRobin.createdById === user.id,
      organizerName: organizerNameById.get(roundRobin.createdById) ?? "Unknown",
    })),
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to create a round robin." }, { status: 401 });
  const profile = await ensureProfile(user);
  const body = await request.json();

  const groupId = typeof body.groupId === "string" && body.groupId ? body.groupId : null;
  let group: { name: string } | null = null;
  if (groupId) {
    const membership = await prisma.membership.findUnique({ where: { groupId_userId: { groupId, userId: profile.id } } });
    if (!membership || membership.status !== MembershipStatus.ACTIVE) return NextResponse.json({ error: "Join this group before creating a round robin for it." }, { status: 403 });
    group = await prisma.group.findUnique({ where: { id: groupId }, select: { name: true } });
  }

  const scheduledAt = typeof body.scheduledAt === "string" && body.scheduledAt ? new Date(body.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) return NextResponse.json({ error: "Enter a valid date and time." }, { status: 400 });
  if (groupId && !scheduledAt) return NextResponse.json({ error: "Pick a date and time so the group knows when to show up." }, { status: 400 });

  const partnerFormat = ["ROTATE", "MIXER", "FIXED", "MANUAL"].includes(body.partnerFormat) ? body.partnerFormat : "ROTATE";
  // Outside a group there are no RSVPs, so a Dink Draft needs its roster up front: the players
  // picked in the builder are recorded as JOINED, which is exactly who the match picker offers.
  let rosterIds: string[] = [];
  if (partnerFormat === "MANUAL" && !groupId) {
    const requested: string[] = Array.isArray(body.playerIds) ? [...new Set<string>(body.playerIds.filter((id: unknown): id is string => typeof id === "string"))] : [];
    rosterIds = (await prisma.user.findMany({ where: { id: { in: requested } }, select: { id: true } })).map((player) => player.id);
    const minPlayers = body.playFormat === "SINGLES" ? 2 : 4;
    if (rosterIds.length < minPlayers) return NextResponse.json({ error: `Select at least ${minPlayers} players.` }, { status: 400 });
  }
  const playFormat = ["SINGLES", "DOUBLES", "MIXED"].includes(body.playFormat) ? body.playFormat : "DOUBLES";
  // Group round robins are named after the group and the day they're scheduled to be played,
  // rather than a freeform title, so the group's list stays consistent regardless of who
  // organizes each one.
  const name = group ? `${group.name} - ${(scheduledAt ?? new Date()).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: APP_TIME_ZONE })}` : (body.name?.trim() || "New round robin");
  const roundRobin = await prisma.roundRobin.create({ data: { name, createdById: profile.id, groupId, scheduledAt, format: body.format || "POPCORN", partnerFormat, playFormat, courtCount: Number(body.courtCount) || 2, roundCount: Number(body.roundCount) || 4, pointsToWin: [11, 15, 21].includes(Number(body.pointsToWin)) ? Number(body.pointsToWin) : 11, winBy: Number(body.winBy) === 2 ? 2 : 1, skillBalanced: Boolean(body.skillBalanced) } });
  // Let the rest of the group know there's a new session to RSVP to (shows under Activity).
  if (groupId && group) {
    const members = await prisma.membership.findMany({ where: { groupId, status: MembershipStatus.ACTIVE, userId: { not: profile.id } }, select: { userId: true } });
    await Promise.all(members.map((member) => notify(member.userId, "general", "ROUND_ROBIN_CREATED", `New game in ${group.name}`, `${profile.name} scheduled ${name}. Check your invites to join or pass.`)));
  }
  if (rosterIds.length) await prisma.roundRobinRSVP.createMany({ data: rosterIds.map((userId) => ({ roundRobinId: roundRobin.id, userId, status: "JOINED" as const })) });
  return NextResponse.json({ roundRobin }, { status: 201 });
}
