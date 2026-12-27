import { beforeEach, describe, expect, it, vi } from "vitest";
import { conclude, recall, remember, review, type Status } from "../src/lib/log";

const me = "0x8101195BDC94c274b658F4c38B29CF42720e3676", hash = `0x${"ab".repeat(32)}` as const;
const has = (status: Status) => ({ getTransactionReceipt: vi.fn(async () => ({ status })) });
const forgot = () => ({ getTransactionReceipt: vi.fn(async (): Promise<{ status: Status }> => { throw new Error("not found"); }) });
const state = async (...nodes: Parameters<typeof review>[2]) => (await review(me, 50, nodes))[0].state;

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 26, 20, 41) });
  remember(me, "Swap", hash);
});

describe("transaction status", () => {
  it("asks the next node when the first has dropped the receipt", async () => {
    vi.advanceTimersByTime(86_400_000);
    expect(await state(forgot(), has("success"))).toBe("success");
  });
  it("keeps a result and never asks again", async () => {
    await state(has("reverted"));
    const node = has("success");
    expect(await state(node)).toBe("reverted");
    expect(node.getTransactionReceipt).not.toHaveBeenCalled();
  });
  it("says pending only while the transaction is recent", async () => {
    expect(await state(forgot(), forgot())).toBe("pending");
    vi.advanceTimersByTime(3_600_000);
    expect(await state(forgot(), forgot())).toBe("unknown");
    expect(recall(me)[0].status).toBeUndefined();
  });
  it("records a result against its own transaction only", () => {
    const other = `0x${"cd".repeat(32)}` as const;
    remember(me, "Lend", other);
    conclude(me, hash, "success");
    expect(recall(me).map((e) => [e.label, e.status])).toEqual([["Lend", undefined], ["Swap", "success"]]);
  });
});
