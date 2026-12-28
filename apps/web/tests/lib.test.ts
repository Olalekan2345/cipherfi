import { describe, expect, it, vi } from "vitest";
import { explain, sendAgain } from "../src/lib/errors";
import { parseIntent } from "../src/lib/intent";
import { fmt, parseAmount, span, worth } from "../src/lib/format";

describe("amounts", () => {
  it("parses exactly, without floats", () => {
    expect(parseAmount("1,234.567891")).toBe(1234567891n);
    expect(parseAmount("0.1", 18)).toBe(10n ** 17n);
    expect(parseAmount(".5")).toBe(500000n);
  });
  it("rejects what a contract would misread", () => {
    for (const t of ["", ".", "0", "-1", "1e6", "1.1234567", "abc", "1.2.3", "99999999999999"]) expect(parseAmount(t), t).toBeNull();
  });
  it("formats and values", () => {
    expect(fmt(1234567891n)).toBe("1,234.57");
    expect(worth(2_000_000n, 46_274_373_000n)).toBe(925_487_460n);
    expect(span(90_000)).toBe("1d 1h");
  });
});

describe("strategy sentences", () => {
  const ok = (t: string) => { const r = parseIntent(t); if (!r.ok) throw new Error(r.missing); return r.intent; };
  it("repay", () => expect(ok("Repay $50 of my loan every day, up to 500")).toMatchObject({ action: 0, amount: "50", budget: "500", interval: 86400, days: 30 }));
  it("pay off is a repayment, not a payment", () => expect(ok("pay off 25 weekly").action).toBe(0));
  it("save", () => expect(ok("save 1,000.50 to goal #3 every 2 weeks for 6 months")).toMatchObject({ action: 1, amount: "1000.50", goalId: 3, interval: 1209600, days: 180 }));
  it("pay", () => expect(ok("Pay 0x00000000000000000000000000000000000000aA 20 monthly, at most 240")).toMatchObject({ action: 2, amount: "20", budget: "240", recipient: "0x00000000000000000000000000000000000000aA" }));
  it("says what is missing", () => {
    for (const t of ["hello", "pay 20 weekly", "save 20", "save weekly", "repay 5 every minute"]) expect(parseIntent(t).ok, t).toBe(false);
  });
});

describe("error messages", () => {
  const sdk = (cause: string) => new Error("Encryption failed", { cause: new Error(cause) });
  it("uses the real reason behind a wrapped failure", () => {
    expect(explain(sdk("Relayer responded 503"))).toMatch(/relayer didn't answer/);
    expect(explain(sdk("Failed to fetch"))).toMatch(/network didn't answer/);
    expect(explain(sdk("unreachable"))).toMatch(/Nothing was sent/);
  });
  // What Rabby returned on 28 December 2026.
  const full = () => new Error("The contract function reverted", { cause: new Error("[From https://bsc-testnet.publicnode.com] txpool is full") });
  it("blames the wallet's server, not the network, when its list is full", () => expect(explain(full())).toMatch(/^The server your wallet uses.*Nothing was sent/));
  it("asks the wallet again when its server was full", async () => {
    const ask = vi.fn(async (again: boolean) => { if (!again) throw full(); return "0xabc"; });
    expect(await sendAgain(ask, 0)).toBe("0xabc");
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it("gives up after three refusals, and never repeats any other failure", async () => {
    const busy = vi.fn(async () => { throw full(); }), no = vi.fn(async () => { throw new Error("User rejected the request."); });
    await expect(sendAgain(busy, 0)).rejects.toThrow();
    await expect(sendAgain(no, 0)).rejects.toThrow(/rejected/);
    expect([busy.mock.calls.length, no.mock.calls.length]).toEqual([3, 1]);
  });
});
