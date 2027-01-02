import type { Address, Hex } from "viem";
/** Arithmetic and safety checks for launched tokens. No chain access here, so all of it is unit tested. */

export type Coin = { token: Address; createdAt: number; round: number; creator: Address; share: number; minBuyers: number; live: boolean; failed: boolean; money: Address; supply: bigint; poolMoney: bigint; poolTokens: bigint };
export type Round = { endsAt: number; closedAt: number; traders: number; hasty: number; stage: number; money: bigint; tokens: bigint; moneyOut: bigint; tokensOut: bigint; poolMoney: bigint; poolTokens: bigint; moneyIn: Hex; tokensIn: Hex };
export type Order = { placed: boolean; hasty: boolean; paid: boolean; money: Hex; tokens: Hex };
export const OPENING = 1, SETTLED = 2, UNDONE = 3; // stages of a round; 0 is still collecting
export const CROWD = 3, PER_CALL = 5, PATIENCE = 86_400;
const FEE = 100n, WHOLE = 10_000n;

// ------------------------------------------------------------------ prices

export const priceOf = (money: bigint, tokens: bigint) => (tokens > 0n ? Number(money) / Number(tokens) : undefined);
/** Prices here can be far below a cent, so digits count, not decimals. */
export const showPrice = (p: number) => p.toLocaleString("en-US", { maximumSignificantDigits: 4 });
/** What a holding is worth at a pool's price, in the money's units. */
export const worthOf = (tokens: bigint, c: Pick<Coin, "poolMoney" | "poolTokens">) => (c.poolTokens ? (tokens * c.poolMoney) / c.poolTokens : 0n);
/** One person's part of what a round paid out, rounded down exactly as the contract does it. */
export const partOf = (mine: bigint, all: bigint, out: bigint) => (all ? (mine * ((out << 64n) / all)) >> 64n : 0n);
/** What an order gets if it is the only one in its round. Others move the price, so this is a guide, not a promise. */
export function guess(c: Pick<Coin, "poolMoney" | "poolTokens">, buying: boolean, v: bigint): bigint {
  const { poolMoney: m, poolTokens: t } = c;
  if (!m || !t) return 0n;
  if (buying) { const net = v - (v * FEE) / WHOLE; return (net * t) / (m + net); }
  const sold = (v * m) / (t + v);
  return sold - (sold * FEE) / WHOLE;
}
/** How far the price this order gets is from the price now, in percent and without the fee: above it for a buyer, below it for a seller. */
export function impact(c: Pick<Coin, "poolMoney" | "poolTokens">, buying: boolean, v: bigint): number {
  const { poolMoney: m, poolTokens: t } = c;
  if (!m || !t) return 0;
  return (buying ? Number(v - (v * FEE) / WHOLE) / Number(m) : Number(v) / Number(t + v)) * 100;
}

// ------------------------------------------------------------------ rounds

export type Phase = "collecting" | "waiting" | "ready" | "opening" | "over";
/** Where the round that takes orders stands. `waiting` is out of time but short of people. */
export function phase(c: Coin, r: Round, now: number): Phase {
  if (c.failed) return "over";
  if (c.round === 0) return now < r.endsAt ? "collecting" : "ready";
  if (!c.live) return "opening";
  if (!r.traders || now < r.endsAt) return "collecting";
  return r.traders >= CROWD || r.hasty === r.traders ? "ready" : "waiting";
}
/** Minutes and seconds for the short waits of a round. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return s >= 86_400 ? `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ------------------------------------------------------------------ names

/** Names come from strangers. Invisible and direction-changing characters could make one look like another. */
export const plainName = (t: string) => t.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim().slice(0, 32) || "Unnamed";
const FAMOUS = ["BNB", "WBNB", "TBNB", "CTBNB", "BTC", "WBTC", "BTCB", "ETH", "WETH", "USDC", "CUSDC", "USDT", "CUSDT", "CTUSDT", "TUSDT", "BUSD", "FDUSD", "DAI", "USD1", "SOL", "XRP", "DOGE", "SHIB", "PEPE", "TRX", "ADA", "CAKE", "ZAMA", "TRUMP", "CIPHER", "CIPHERFI"];
/** True when a name or symbol could pass for a well-known token. Look-alike digits count as their letters. */
export function famous(name: string, symbol: string): boolean {
  const flat = (s: string) => s.normalize("NFKD").toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/5/g, "S").replace(/[^A-Z]/g, "");
  const list = new Set(FAMOUS.map(flat));
  return list.has(flat(symbol)) || [...list, "BITCOIN", "ETHEREUM", "BINANCE", "TETHER", "DOGECOIN", "SOLANA", "BINANCECOIN", "USDCOIN"].includes(flat(name));
}
export const symbolError = (s: string) => (s && !/^[A-Z0-9]{2,10}$/.test(s) ? "2 to 10 letters or digits, without spaces." : undefined);
export function nameError(n: string): string | undefined {
  if (!n) return undefined;
  if (/["\\]/.test(n)) return "Leave out quotes and backslashes.";
  if (n !== plainName(n)) return "Leave out invisible characters and spaces at the ends.";
  return new TextEncoder().encode(n).length > 32 ? "Too long. Up to 32 letters." : undefined;
}

// ------------------------------------------------------------------ pictures

const MAX_SIDE = 1_024;
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
/** Type and size of a PNG, JPEG or WebP, read from its first bytes. Anything else gives nothing. */
export function inspect(b: Uint8Array): { type: "image/png" | "image/jpeg" | "image/webp"; w: number; h: number } | undefined {
  const u16 = (at: number) => (b[at] << 8) | b[at + 1], le = (at: number, n: number) => { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + b[at + i]; return v; };
  if (b.length > 24 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && ascii(b, 12, 4) === "IHDR") return { type: "image/png", w: u16(16) * 65_536 + u16(18), h: u16(20) * 65_536 + u16(22) };
  if (b.length > 30 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    const kind = ascii(b, 12, 4);
    if (kind === "VP8X") return { type: "image/webp", w: le(24, 3) + 1, h: le(27, 3) + 1 };
    if (kind === "VP8 ") return { type: "image/webp", w: le(26, 2) & 0x3fff, h: le(28, 2) & 0x3fff };
    if (kind === "VP8L") { const v = le(21, 4); return { type: "image/webp", w: (v & 0x3fff) + 1, h: (Math.floor(v / 16_384) & 0x3fff) + 1 }; }
    return undefined;
  }
  if (b[0] === 0xff && b[1] === 0xd8) for (let at = 2; at + 9 < b.length && b[at] === 0xff; at += 2 + u16(at + 2)) {
    const m = b[at + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: "image/jpeg", w: u16(at + 7), h: u16(at + 5) };
  }
  return undefined;
}
/**
 * A picture from the chain as something an image element can show. Strangers put these bytes there, so only real
 * images of a sane size pass: a few hundred bytes can unpack to a picture that fills a phone's memory.
 */
export function pictureUrl(hex?: string): string | undefined {
  if (!hex || hex.length < 50 || hex.length > 20_000 || hex.length % 2) return undefined;
  const b = Uint8Array.from({ length: hex.length / 2 - 1 }, (_, i) => parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16)), i = inspect(b);
  if (!i || !i.w || !i.h || i.w > MAX_SIDE || i.h > MAX_SIDE) return undefined;
  return `data:${i.type};base64,${btoa(String.fromCharCode(...b))}`;
}
