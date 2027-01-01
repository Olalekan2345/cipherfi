import { readFileSync, readdirSync } from "node:fs";
import { join as path } from "node:path";
import { pad, toEventSelector, type AbiEvent, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import * as abis from "../src/generated/abis";
import { ASSETS, D } from "../src/lib/contracts";
import { STRETCH, Forgotten, add, join, kindOf, matches, meaning, recent, todo, type Found, type Kind, type Log, type Node } from "../src/lib/history";

const me = "0x8101195BDC94c274b658F4c38B29CF42720e3676", bob = "0x94BFB5900f49785a0551FbDE0B922e5Aa8fF60Cc", zero = "0x0000000000000000000000000000000000000000";
const sig = (abi: readonly unknown[], name: string) => toEventSelector((abi as AbiEvent[]).find((e) => e.type === "event" && e.name === name)!);
const log = (address: string, event: Hex, ...who: string[]): Log => ({ address: address as Hex, topics: [event, ...who.map((w) => (w.length === 42 ? pad(w.toLowerCase() as Hex) : (w as Hex)))], transactionHash: "0x1", blockNumber: "0x1", logIndex: "0x0" });
const moved = (from: string, to: string) => meaning(log(ASSETS[0].token, sig(abis.tokenAbi, "ConfidentialTransfer"), from, to, `0x${"9".repeat(64)}`), me);

describe("grouping what was sent from this browser", () => {
  it("has a group for every transaction the app can send", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path(d, f.name)) : /\.tsx?$/.test(f.name) ? [path(d, f.name)] : []));
    const labels = files(path(__dirname, "../src")).flatMap((f) => {
      const src = readFileSync(f, "utf8"), calls = [...src.matchAll(/\b(?:send|act)\(([^]{0,140}?),\s*(?:\{|"|share|unshare)/g)].map((m) => m[1]);
      // A label can be one text, a template, or a choice between two.
      return [...calls, ...[...src.matchAll(/const LABEL[^=]*= \{([^}]*)\}/g)].map((m) => m[1])].flatMap((c) => [...c.matchAll(/"([^"]{3,})"|`([^`]{3,})`/g)].map((m) => m[1] ?? m[2].replace(/\$\{[^}]*(?:publicSymbol|t\.symbol|assetByToken)[^}]*\}[^}]*?(?=\s|$)/g, "cUSDC").replace(/\$\{[^}]*\}/g, "x")));
    }).filter((l) => /^[A-Z]/.test(l)); // the rest are values being compared
    expect(labels.length).toBeGreaterThan(45);
    expect(labels.filter((l) => kindOf(l) === "other")).toEqual([]);
  });
  it("puts each one where a person would look", () => {
    const want: [string, Kind][] = [["Send cUSDC", "send"], ["Send ctBNB to 3 people", "send"], ["Encrypt USDCMock", "encrypt"], ["Approve tUSDT", "encrypt"], ["Request to decrypt cUSDC", "decrypt"], ["Release public tokens", "decrypt"],
      ["Allow Cipher Payroll to use cUSDC for 365 days", "access"], ["Remove Cipher Swap from cUSDC", "access"], ["Share read access with 0x12…", "access"], ["Create payroll (1 of 2)", "payroll"], ["Pay run 3 of payroll", "payroll"], ["Take off payroll", "payroll"],
      ["Approve request", "passport"], ["Approve proposal", "team"], ["Approve strategy", "pilot"], ["Add cUSDC to team", "team"], ["Withdraw from goal", "save"], ["Withdraw cUSDC", "lend"], ["Pay back loan", "loans"], ["Repay cUSDC", "lend"], ["Collect from sale", "sales"], ["Raise bid", "sales"], ["Grant proof of payment", "deals"], ["Issue Prime check to the swap", "swap"], ["Claim test tokens", "tokens"], ["Something new", "other"]];
    for (const [label, kind] of want) expect(kindOf(label), label).toBe(kind);
  });
});

describe("reading public events", () => {
  it("tells sent, received, encrypted and decrypted apart", () => {
    expect(moved(me, bob)).toMatchObject({ kind: "send", title: "Sent cUSDC", with: [bob.toLowerCase()] });
    expect(moved(bob, me)).toMatchObject({ kind: "receive", title: "Received cUSDC", with: [bob.toLowerCase()] });
    expect(moved(zero, me)).toMatchObject({ kind: "encrypt" });
    expect(moved(me, zero)).toMatchObject({ kind: "decrypt" });
    expect(moved(me, D.swap)).toMatchObject({ kind: "swap" });
    expect(moved(D.treasury, me)).toMatchObject({ kind: "receive" });
  });
  it("reads an event from your side of it", () => {
    const invoice = (payee: string, payer: string) => meaning(log(D.pay, sig(abis.payAbi, "InvoiceCreated"), `0x${"0".repeat(63)}5`, payee, payer), me)?.title;
    expect(invoice(me, bob)).toBe("Invoice created");
    expect(invoice(bob, me)).toBe("Invoice received");
    expect(invoice(bob, bob)).toBeUndefined();
  });
  it("says who was paid, not only that a pay run began", () => {
    const id = `0x${"0".repeat(63)}1`, run = meaning(log(D.payroll, sig(abis.payrollAbi, "RunStarted"), id, me), me)!, paid = meaning(log(D.payroll, sig(abis.payrollAbi, "Paid"), id, bob, me), me)!;
    expect(join([], [run, paid].map((m) => ({ ...m, hash: "0xa" as const, at: 1 })))).toMatchObject([{ kind: "payroll", title: "Pay sent", with: [bob.toLowerCase()] }]);
  });
  const found = (o: Partial<Found>): Found => ({ hash: "0xa", at: 100, kind: "send", title: "Sent cUSDC", with: [bob], weight: 1, ...o });
  it("shows one line per transaction, under the name this browser gave it", () => {
    const list = join([{ hash: "0xa", label: "Pay invoice", at: 90, state: "pending" }], [found({}), found({ hash: "0xb", at: 200, kind: "receive", title: "Received cUSDC" }), found({ hash: "0xb", at: 200, kind: "payroll", title: "Pay received", weight: 4 })]);
    expect(list.map((i) => [i.hash, i.kind, i.title, i.state, i.at])).toEqual([["0xb", "payroll", "Pay received", "success", 200], ["0xa", "deals", "Pay invoice", "success", 100]]);
    expect(matches(list[1], "0x94bf invoice", "30 Dec 2026")).toBe(true);
    expect(matches(list[1], "30 dec", "30 Dec 2026")).toBe(true);
    expect(matches(list[1], "swap", "")).toBe(false);
  });
});

describe("going back in time", () => {
  const head = D.startBlock + 3 * STRETCH + 2_500;
  it("doesn't believe a node that answers 'nothing' about blocks it has thrown away", async () => {
    const node = (kept: boolean): Node => ({ request: vi.fn(async ({ params: [q] }) => (Array.isArray(q.address) ? [] : kept ? [{}] : [])) });
    await expect(recent(node(false), me, 1, head)).rejects.toBeInstanceOf(Forgotten);
    await expect(recent(node(true), me, 1, head)).resolves.toEqual([]);
  });
  it("ticks off finished stretches, keeps the newest open and never doubles an event", () => {
    const e: Found = { hash: "0xa", at: 1, kind: "send", title: "Sent cUSDC", with: [], weight: 1 };
    let s = add({ done: [], list: [] }, [e], 3, head);
    expect(todo(s, head)).toEqual([3, 2, 1, 0]);
    s = add(add(s, [e], 1, head), [], 1, head);
    expect(todo(s, head)).toEqual([3, 2, 0]);
    expect(s.list).toHaveLength(1);
  });
});
