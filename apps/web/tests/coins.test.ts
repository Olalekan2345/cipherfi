import { describe, expect, it } from "vitest";
import { clock, famous, guess, impact, inspect, nameError, partOf, phase, pictureUrl, plainName, priceOf, showPrice, symbolError, worthOf, type Coin, type Round } from "../src/lib/coins";

const coin = { round: 1, live: true, failed: false, poolMoney: 300_000_000n, poolTokens: 500_000_000_000n } as Coin;
const round = (r: Partial<Round>) => ({ endsAt: 0, traders: 0, hasty: 0, stage: 0, ...r }) as Round;

describe("prices of launched tokens", () => {
  it("shows tiny prices with digits that matter", () => {
    expect(showPrice(priceOf(coin.poolMoney, coin.poolTokens)!)).toBe("0.0006");
    expect(showPrice(0.00000012345)).toBe("0.0000001235");
    expect(showPrice(1234.5)).toBe("1,235");
    expect(priceOf(1n, 0n)).toBeUndefined();
    expect(worthOf(1_000_000_000n, coin)).toBe(600_000n);
  });
  it("splits a round the way the contract does", () => {
    // Taken from test_everyoneGetsTheSamePrice: 100 of 300 put in, half a million tokens out.
    expect(partOf(100_000_000n, 300_000_000n, 500_000_000_000n)).toBe(166_666_666_666n);
    expect(partOf(5n, 0n, 9n)).toBe(0n);
  });
  it("guesses an order that is alone in its round", () => {
    // 100 in, 1% fee: 99 * 500,000 / 399
    expect(guess(coin, true, 100_000_000n)).toBe((99_000_000n * 500_000_000_000n) / 399_000_000n);
    const sold = (50_000_000_000n * 300_000_000n) / 550_000_000_000n;
    expect(guess(coin, false, 50_000_000_000n)).toBe(sold - sold / 100n);
    expect(guess({ poolMoney: 0n, poolTokens: 0n }, true, 5n)).toBe(0n);
    expect(impact(coin, true, 100_000_000n)).toBeCloseTo(33);
  });
});

describe("rounds", () => {
  it("knows when one can be settled", () => {
    expect(phase({ ...coin, round: 0, live: false }, round({ endsAt: 50 }), 40)).toBe("collecting");
    expect(phase({ ...coin, round: 0, live: false }, round({ endsAt: 50 }), 50)).toBe("ready");
    expect(phase({ ...coin, live: false }, round({}), 50)).toBe("opening");
    expect(phase(coin, round({}), 50)).toBe("collecting");
    expect(phase(coin, round({ traders: 2, hasty: 1, endsAt: 50 }), 60)).toBe("waiting");
    expect(phase(coin, round({ traders: 2, hasty: 2, endsAt: 50 }), 60)).toBe("ready");
    expect(phase(coin, round({ traders: 3, endsAt: 50 }), 60)).toBe("ready");
    expect(phase({ ...coin, failed: true }, round({}), 60)).toBe("over");
  });
  it("counts down", () => { expect([clock(-4), clock(83), clock(3_725), clock(90_000)]).toEqual(["0:00", "1:23", "1h 2m", "1d 1h"]); });
});

describe("names from strangers", () => {
  it("removes characters that hide or turn text", () => {
    expect(plainName("Sa‮fe​ Cat")).toBe("Safe Cat");
    expect(plainName("​")).toBe("Unnamed");
  });
  it("spots well-known names, also with swapped digits", () => {
    for (const [n, s] of [["x", "BNB"], ["x", "USDC"], ["x", "U5DT"], ["Bitcoin", "AAA"], ["Tether", "AAA"], ["x", "D0GE"]]) expect(famous(n, s), `${n} ${s}`).toBe(true);
    for (const [n, s] of [["Sleepy Cat", "NAP"], ["Bean", "BEAN"]]) expect(famous(n, s), `${n} ${s}`).toBe(false);
  });
  it("matches the contract's rules", () => {
    expect([symbolError("NAP"), symbolError("")]).toEqual([undefined, undefined]);
    for (const s of ["a", "nap", "A B", "ABCDEFGHIJK"]) expect(symbolError(s)).toBeTruthy();
    expect(nameError("Mèmé 猫")).toBeUndefined();
    for (const n of ['a"b', "a\\b", " a", "猫".repeat(11), "a​b"]) expect(nameError(n), n).toBeTruthy();
  });
});

describe("pictures from strangers", () => {
  const png = (w: number, h: number) => { const b = new Uint8Array(40); b.set([0x89, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}`;
  it("reads the size of each kind", () => {
    expect(inspect(png(128, 96))).toEqual({ type: "image/png", w: 128, h: 96 });
    const webp = (kind: string, rest: number[]) => { const b = new Uint8Array(40); b.set(Buffer.from(`RIFF....WEBP${kind}`)); b.set(rest, 20); return inspect(b); };
    expect(webp("VP8 ", [0, 0, 0, 0x9d, 1, 0x2a, 128, 0, 64, 0])).toEqual({ type: "image/webp", w: 128, h: 64 });
    expect(webp("VP8X", [0, 0, 0, 0, 127, 0, 0, 63, 0, 0])).toEqual({ type: "image/webp", w: 128, h: 64 });
    expect(webp("VP8L", [0x2f, 0x7f, 0xc0, 0x0f, 0])).toEqual({ type: "image/webp", w: 128, h: 64 });
    expect(inspect(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, 0, 64, 0, 128, 0, 0, 0, 0]))).toEqual({ type: "image/jpeg", w: 128, h: 64 });
  });
  it("shows only images, and none that unpack to something huge", () => {
    expect(pictureUrl(hex(png(128, 128)))).toMatch(/^data:image\/png;base64,iVBOR/);
    expect(pictureUrl(hex(png(16_000, 16_000)))).toBeUndefined();
    expect(pictureUrl(hex(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>")))).toBeUndefined();
    expect([pictureUrl("0x"), pictureUrl(undefined)]).toEqual([undefined, undefined]);
  });
});
