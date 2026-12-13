import { describe, expect, it } from "vitest";
import { dramaScore, matchOfTheNight, type NightMatch } from "./match-of-the-night";

let id = 0;
function match(a: string[], b: string[], ...games: [number, number][]): NightMatch {
  id += 1;
  return {
    id: `m${id}`,
    players: [...a.map((name) => ({ userId: name, name, side: "A" as const })), ...b.map((name) => ({ userId: name, name, side: "B" as const }))],
    scores: games.map(([sideAScore, sideBScore]) => ({ sideAScore, sideBScore })),
  };
}

describe("dramaScore", () => {
  it("rewards close games, extra points and split matches", () => {
    expect(dramaScore([{ sideAScore: 11, sideBScore: 2 }])).toBe(0);
    expect(dramaScore([{ sideAScore: 11, sideBScore: 9 }])).toBe(2);
    expect(dramaScore([{ sideAScore: 12, sideBScore: 10 }])).toBe(4);
    // 2 + 2 + 4, plus 3 for going the distance.
    expect(dramaScore([{ sideAScore: 11, sideBScore: 9 }, { sideAScore: 9, sideBScore: 11 }, { sideAScore: 12, sideBScore: 10 }])).toBe(11);
  });
});

describe("matchOfTheNight", () => {
  it("picks the most dramatic match, told from the winners' side", () => {
    const pick = matchOfTheNight([
      match(["ann", "bo"], ["cy", "dee"], [11, 3]),
      match(["ann", "cy"], ["bo", "dee"], [11, 9]),
      match(["ann", "dee"], ["bo", "cy"], [9, 11], [11, 8], [10, 12]),
    ]);
    expect(pick).toMatchObject({
      winners: [{ userId: "bo" }, { userId: "cy" }],
      losers: [{ userId: "ann" }, { userId: "dee" }],
      games: ["11-9", "8-11", "12-10"],
      reasons: ["Went the distance", "Extra points", "Decided by 2"],
    });
  });

  it("breaks ties with more points played", () => {
    const short = match(["ann"], ["bo"], [11, 9]);
    const long = match(["cy"], ["dee"], [15, 13]);
    expect(matchOfTheNight([short, long])!.matchId).toBe(long.id);
  });

  it("is null when no game was close", () => {
    expect(matchOfTheNight([match(["ann"], ["bo"], [11, 4]), match(["cy"], ["dee"])])).toBeNull();
  });
});
