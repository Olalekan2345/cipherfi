import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodeFunctionData, type Address, type Hex } from "viem";
import { GROUPS, aclAbi, addViewer, share, unshare, viewers } from "../src/lib/access";
import { DEFAULT, isDue, readAutoHide, saveAutoHide } from "../src/lib/autohide";
import { net, open, type Book, type Line } from "../src/lib/book";
import { D, PRIVATE_CONTRACTS } from "../src/lib/contracts";
import { addMove, inspect, isRound, moves, rounder, type Move } from "../src/lib/linkage";
import { span } from "../src/lib/format";
import { toCsv, toHtml } from "../src/lib/statement";

const me = "0x8101195BDC94c274b658F4c38B29CF42720e3676" as Address, friend = "0x94BFB5900f49785a0551FbDE0B922e5Aa8fF60Cc" as Address;
const u = (n: number) => BigInt(Math.round(n * 1e6));
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});

describe("privacy check", () => {
  const now = 2_000_000, day = 86_400;
  const past = (...m: [Move["way"], number, number][]): Move[] => m.map(([way, amount, ago]) => ({ key: "USDC", way, amount: String(u(amount)), at: now - ago }));
  const out = (amount: number, p: Move[], have?: number) => inspect({ key: "USDC", symbol: "cUSDC", way: "out", amount: u(amount), have: have === undefined ? undefined : u(have) }, p, now);

  it("warns about the same amount and offers one that differs", () => {
    const [f] = out(731.25, past(["in", 731.25, 3 * day]));
    expect(f.warn).toBe(true);
    expect(f.text).toContain("exactly 731.25 cUSDC 3d 0h ago");
    expect(f.use).toBe(u(700));
  });
  it("warns about a nearly equal amount, a full total, a whole balance and a quick turnaround", () => {
    expect(out(1000, past(["in", 1005, 2 * day]))[0].text).toContain("close enough");
    expect(out(300, past(["in", 100, 2 * day], ["in", 200, 3 * day]))[0].text).toContain("exactly the total");
    expect(out(500, [], 500)[0].text).toContain("whole balance");
    expect(out(50, past(["in", 900, 600]))[0].text).toContain("Waiting longer");
  });
  it("never suggests an amount that has the same problem", () => {
    for (const v of [1000, 731.25, 0.5, 12.34]) for (const p of [past(["in", v, day]), past(["in", v, day], ["in", 700, day], ["in", 10, day])]) {
      const use = out(v, p).find((f) => f.use)?.use;
      expect(use).toBeGreaterThan(0n);
      expect(use).toBeLessThan(u(v));
      expect(out(Number(use) / 1e6, p).some((f) => /exactly|close enough/.test(f.text))).toBe(false);
    }
  });
  it("stays calm for a round, unrelated amount, and looks at one token only", () => {
    expect(out(50, past(["in", 900, 2 * day]))).toEqual([expect.objectContaining({ warn: false })]);
    expect(out(50, [{ key: "BNB", way: "in", amount: String(u(50)), at: now - day }])[0].warn).toBe(false);
    expect(out(50, past(["out", 50, day]))[0].warn).toBe(false);
  });
  it("knows round amounts, also tiny ones", () => {
    for (const v of [1n, 5n, 10n, 750_000n, u(700), u(1500)]) expect(isRound(v), String(v)).toBe(true);
    for (const v of [123n, u(731.25), u(1001)]) expect(isRound(v), String(v)).toBe(false);
    expect(rounder(1n, [])).toBeUndefined();
  });
  it("remembers conversions per wallet", () => {
    addMove(me, { key: "USDC", way: "in", amount: "5" });
    expect(moves(me.toLowerCase())).toHaveLength(1);
    expect(moves(friend)).toEqual([]);
  });
});

describe("auto-hide", () => {
  const min = 60_000;
  it("hides after a quiet spell or after leaving the tab, and never when switched off", () => {
    expect(isDue(5 * min - 1, 0, undefined, DEFAULT)).toBe(false);
    expect(isDue(5 * min, 0, undefined, DEFAULT)).toBe(true);
    expect(isDue(min, min, 0, DEFAULT)).toBe(true);
    expect(isDue(min - 1, min - 1, 0, DEFAULT)).toBe(false);
    expect(isDue(1e12, 0, 0, { idle: 0, away: 0 })).toBe(false);
  });
  it("falls back to safe defaults when the saved setting is damaged", () => {
    localStorage.setItem("cipherfi.autohide", "{oops");
    expect(readAutoHide()).toEqual(DEFAULT);
    localStorage.setItem("cipherfi.autohide", '{"idle":-4,"away":"x"}');
    expect(readAutoHide()).toEqual(DEFAULT);
    saveAutoHide({ idle: 15, away: 0 });
    expect(readAutoHide()).toEqual({ idle: 15, away: 0 });
    expect(readAutoHide()).toBe(readAutoHide()); // the same object, or React would redraw forever
  });
});

describe("view access", () => {
  it("covers only contracts that hold readable values, each in one group", () => {
    const all = GROUPS.flatMap((g) => g.contracts);
    expect(new Set(all).size).toBe(all.length);
    for (const c of all) expect(PRIVATE_CONTRACTS).toContain(c);
    // Passport answers would reveal who asked what, so they are never shared.
    expect(all).not.toContain(D.passport);
  });
  it("bundles every change in one transaction to Zama's list", () => {
    const c = GROUPS.flatMap((g) => g.contracts), calls = share(friend, c, 1_900_000_000).args[0].map((data) => decodeFunctionData({ abi: aclAbi, data }));
    expect(calls).toEqual(c.map((x) => ({ functionName: "delegateForUserDecryption", args: [friend, x, 1_900_000_000n] })));
    expect(decodeFunctionData({ abi: aclAbi, data: unshare(friend, [c[0]]).args[0][0] })).toEqual({ functionName: "revokeDelegationForUserDecryption", args: [friend, c[0]] });
  });
  it("lists a viewer once", () => {
    addViewer(me, friend); addViewer(me, friend.toLowerCase() as Address);
    expect(viewers(me)).toHaveLength(1);
  });
});

describe("statement", () => {
  const line = (p: Partial<Line>): Line => ({ group: "balances", item: "cUSDC balance", detail: "Encrypted", unit: "cUSDC", value: u(10), ...p });
  const book = (lines: Line[]): Book => ({ owner: me, at: 1_798_000_000, price: 60_000_000_000n, lines, missing: lines.filter((l) => l.value === undefined).length });
  it("adds what is owned, subtracts what is owed, and converts BNB", () => {
    expect(net(book([line({ sign: 1 }), line({ unit: "ctBNB", value: u(2), sign: 1 }), line({ value: u(100), sign: -1 }), line({ value: u(9999) })]))).toBe(u(10 + 1200 - 100));
  });
  it("never shows a total, or a zero, when a value is missing", () => {
    const b = book([line({ value: undefined, sign: 1 })]);
    expect(net(b)).toBeUndefined();
    expect(toCsv(b, [])).toContain('"not available"');
    expect(toHtml(b, [])).toContain("1 value could not be read");
  });
  it("can't smuggle a spreadsheet formula or a script through a team name", () => {
    const b = book([line({ group: "agreements", detail: '=HYPERLINK("http://x")' }), line({ group: "agreements", detail: "<img src=x onerror=alert(1)>" })]);
    expect(toCsv(b, [])).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(toHtml(b, [])).not.toContain("<img");
  });
  it("lists transactions without amounts", () => {
    const tx = { label: "Swap", hash: `0x${"ab".repeat(32)}` as Hex, at: 1_798_000_000, state: "success" as const };
    expect(toCsv(book([]), [tx])).toContain('"Swap","Confirmed 0xabab');
    expect(toHtml(book([]), [tx])).toContain("Swap");
  });
  it("asks for at most 30 values at a time, scales by the index and leaves failures empty", async () => {
    const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex, RAY = 10n ** 27n, sizes: number[] = [], zero = h(0);
    const goals = Array.from({ length: 20 }, (_, i) => BigInt(i + 1));
    const client = {
      readContract: async ({ functionName }: { functionName: string }) => ({ goalsOf: goals, indexes: [2n * RAY, 3n * RAY], price: 60_000_000_000n })[functionName] ?? [],
      multicall: async ({ contracts }: { contracts: { functionName: string; args?: bigint[] }[] }) => contracts.map(({ functionName, args }) => functionName === "goal" ? { shares: h(Number(args![0]) * 2), target: h(Number(args![0]) * 2 + 1) } : functionName === "indexes" ? [2n * RAY, 3n * RAY] : functionName === "balanceOf" ? 0n : zero),
    };
    const b = await open(client as never, me, ["savings"], async (items) => { sizes.push(items.length); return items.map((i) => (BigInt(i.handle) === 3n ? undefined : BigInt(i.handle))); });
    expect(sizes).toEqual([30, 10]);
    expect(b.lines).toHaveLength(40);
    expect(b.missing).toBe(1);
    const saved = b.lines.find((l) => l.item === "Goal 5 saved")!, target = b.lines.find((l) => l.item === "Goal 5 target")!;
    expect([saved.value, target.value]).toEqual([20n, 11n]); // only the saved part earns interest
  });
});

describe("time left", () => {
  it("rounds up to a minute and carries over", () => {
    expect([0, 1, 59, 60, 3_599, 3_600, 3_661, 86_399, 86_400, 90_000].map(span)).toEqual(["now", "1m", "1m", "1m", "1h 0m", "1h 0m", "1h 2m", "1d 0h", "1d 0h", "1d 1h"]);
  });
});
