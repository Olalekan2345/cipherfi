import { describe, expect, it } from "vitest";
import { resultOf, story } from "../src/lib/duel";
describe("rock, paper, scissors", () => {
  it("reads the same outcome from both sides", () => {
    expect([0n, 1n, 2n, 3n].map((o) => [resultOf(o, true), resultOf(o, false)])).toEqual([["draw", "draw"], ["won", "lost"], ["lost", "won"], ["back", "back"]]);
  });
  it("tells each player what happened", () => {
    for (const first of [0n, 1n, 2n]) for (const second of [0n, 1n, 2n]) {
      const o = (3n + first - second) % 3n, a = story(first, second, resultOf(o, true), "5 cUSDC", false), b = story(second, first, resultOf(o, false), "5 cUSDC", false);
      if (o === 0n) { expect(a).toContain("A draw"); expect(b).toContain("A draw"); continue; }
      const how = /(Paper wraps rock|Scissors cut paper|Rock breaks scissors)\. You (won|lost)/;
      expect(a).toMatch(how); expect(b).toMatch(how);
      expect(a.includes("You won")).toBe(!b.includes("You won"));
    }
    expect(story(1n, 0n, "won", "5 cUSDC", true)).toBe("You played paper, the house played rock. Paper wraps rock. You won 5 cUSDC.");
    expect(story(1n, 0n, "back", "5 cUSDC", true)).toContain("every token went back");
  });
});
