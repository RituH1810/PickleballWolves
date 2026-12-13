import { describe, expect, it } from "vitest";
import { computeWrapped, computeWrappedGroup, wrappedYear, type WrappedMatch } from "./wrapped";

const timeZone = "America/New_York";
let id = 0;
/** A match for "me" (side A) with partners and opponents, on a date at 7pm New York time. */
function match(partners: string[], opponents: string[], scores: [number, number][], date: string, roundRobinId: string | null = "rr1"): WrappedMatch {
  id += 1;
  return {
    id: `m${id}`,
    playedAt: new Date(`${date}T23:00:00Z`),
    roundRobinId,
    winnerSide: null,
    players: [{ userId: "me", name: "Me", side: "A" }, ...partners.map((name) => ({ userId: name, name, side: "A" as const })), ...opponents.map((name) => ({ userId: name, name, side: "B" as const }))],
    scores: scores.map(([sideAScore, sideBScore]) => ({ sideAScore, sideBScore })),
  };
}
const wrap = (matches: WrappedMatch[], extra: Partial<Parameters<typeof computeWrapped>[0]> = {}) => computeWrapped({ userId: "me", year: 2026, matches, ratingRows: [], titles: 0, timeZone, ...extra });

describe("wrappedYear", () => {
  it("covers this year in December and last year in January, otherwise nothing", () => {
    expect(wrappedYear(new Date("2026-12-13T15:00:00Z"), timeZone)).toBe(2026);
    expect(wrappedYear(new Date("2027-01-20T15:00:00Z"), timeZone)).toBe(2026);
    // Still Dec 31 in New York.
    expect(wrappedYear(new Date("2027-01-01T03:00:00Z"), timeZone)).toBe(2026);
    expect(wrappedYear(new Date("2026-11-30T15:00:00Z"), timeZone)).toBeNull();
  });
});

describe("computeWrapped", () => {
  it("is null without matches", () => {
    expect(wrap([])).toBeNull();
  });

  it("totals the year: record, games, points, nights, pickles and close games", () => {
    const wrapped = wrap([
      match(["ann"], ["bo", "cy"], [[11, 0]], "2026-03-03", "rr1"),
      match(["ann"], ["bo", "cy"], [[11, 9]], "2026-03-03", "rr1"),
      match(["dee"], ["bo", "cy"], [[8, 11]], "2026-03-10", "rr2"),
    ])!;
    expect(wrapped).toMatchObject({ matches: 3, wins: 2, losses: 1, winPct: 67, games: 3, gamesWon: 2, pointsFor: 30, pointsAgainst: 20, nights: 2, pickles: 1, closeGames: { wins: 1, losses: 0 } });
    expect(wrapped.biggestWin).toMatchObject({ score: "11-0", partners: ["ann"], opponents: ["bo", "cy"] });
  });

  it("finds the longest win streak in date order", () => {
    const wrapped = wrap([
      match([], ["x"], [[11, 5]], "2026-01-05"),
      match([], ["x"], [[5, 11]], "2026-01-02"),
      match([], ["x"], [[11, 5]], "2026-01-03"),
      match([], ["x"], [[11, 5]], "2026-01-04"),
      match([], ["x"], [[4, 11]], "2026-01-06"),
    ])!;
    expect(wrapped.longestStreak).toBe(3);
  });

  it("picks the best partner, most-played partner, nemesis and favorite opponent", () => {
    const wrapped = wrap([
      match(["ann"], ["bo", "cy"], [[11, 3]], "2026-02-01"),
      match(["ann"], ["bo", "cy"], [[11, 3]], "2026-02-02"),
      match(["dee"], ["bo", "eve"], [[3, 11]], "2026-02-03"),
      match(["dee"], ["eve", "fay"], [[3, 11]], "2026-02-04"),
      match(["dee"], ["eve", "fay"], [[11, 9]], "2026-02-05"),
    ])!;
    expect(wrapped.bestPartner).toMatchObject({ userId: "ann", wins: 2, losses: 0 });
    expect(wrapped.mostPlayedPartner).toMatchObject({ userId: "dee", matches: 3 });
    expect(wrapped.nemesis).toMatchObject({ userId: "eve", losses: 2, wins: 1 });
    expect(wrapped.favoriteOpponent).toMatchObject({ userId: "bo", wins: 2 });
    expect(wrapped.partnerCount).toBe(2);
  });

  it("finds the busiest month and favorite day in the club's time zone", () => {
    const wrapped = wrap([
      match([], ["x"], [[11, 5]], "2026-05-05"), // Tuesday
      match([], ["x"], [[11, 5]], "2026-05-12"), // Tuesday
      match([], ["x"], [[11, 5]], "2026-06-06"), // Saturday
    ])!;
    expect(wrapped.busiestMonth).toEqual({ label: "May", matches: 2 });
    expect(wrapped.favoriteDay).toEqual({ label: "Tuesday", matches: 2 });
  });

  it("traces the rating from the first change to the last, with the peak", () => {
    const wrapped = wrap([match([], ["x"], [[11, 5]], "2026-05-05")], { ratingRows: [
      { ratingBefore: 3.5, ratingAfter: 3.6, createdAt: new Date("2026-02-01") },
      { ratingBefore: 3.6, ratingAfter: 3.8, createdAt: new Date("2026-06-01") },
      { ratingBefore: 3.8, ratingAfter: 3.7, createdAt: new Date("2026-09-01") },
    ] })!;
    expect(wrapped.rating).toEqual({ start: 3.5, end: 3.7, peak: 3.8 });
    expect(wrapped.persona.title).toBe("The Climber");
  });

  it("chooses a persona, most distinctive first", () => {
    const one = match([], ["x"], [[11, 5]], "2026-05-05");
    expect(wrap([one], { titles: 3 })!.persona.title).toBe("The Crown Collector");
    expect(wrap([one])!.persona.title).toBe("The Pack Player");
    const pickles = Array.from({ length: 3 }, (_, index) => match([], ["x"], [[11, 0]], `2026-07-0${index + 1}`));
    expect(wrap(pickles)!.persona.title).toBe("The Pickler");
  });
});

describe("computeWrappedGroup", () => {
  it("totals the group's year and ranks the player by matches played", () => {
    const games = [
      { players: [{ userId: "me" }, { userId: "a" }], scores: [{ sideAScore: 11, sideBScore: 4 }] },
      { players: [{ userId: "a" }, { userId: "b" }], scores: [{ sideAScore: 11, sideBScore: 9 }, { sideAScore: 7, sideBScore: 11 }] },
    ];
    expect(computeWrappedGroup("Lancaster", games, "me")).toEqual({ name: "Lancaster", matches: 2, games: 3, points: 53, players: 3, myRank: 2 });
  });
});
