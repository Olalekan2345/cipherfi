import type { Address, Hex } from "viem";
/** The rules in words. The contract does the same arithmetic on encrypted moves. */
export const MOVES = ["Rock", "Paper", "Scissors"] as const;
export const OPEN = 1, OVER = 2, OFF = 3; // stages of a game
export const MAX_STAKE = 100_000_000n, HOUSE_MAX = 10_000_000n;
export type Game = { starter: Address; startedAt: number; endedAt: number; rival: Address; stage: number; token: Address; stake: bigint; first: Hex; second: Hex; outcome: Hex; held: Hex };
export type Result = "won" | "lost" | "draw" | "back";
/** What the contract's outcome means for the one who started the game, or for the other side. */
export const resultOf = (outcome: bigint, starter: boolean): Result => (outcome === 0n ? "draw" : outcome === 3n ? "back" : (outcome === 1n) === starter ? "won" : "lost");
const HOW: Record<string, string> = { "1,0": "Paper wraps rock", "2,1": "Scissors cut paper", "0,2": "Rock breaks scissors" };
/** One sentence on what happened, for the player who reads it. */
export function story(mine: bigint, theirs: bigint, r: Result, stake: string, house: boolean): string {
  const them = house ? "the house" : "they", names = `You played ${MOVES[Number(mine)]?.toLowerCase()}, ${them} played ${MOVES[Number(theirs)]?.toLowerCase()}.`;
  if (r === "back") return `One side couldn't cover the stake, so it didn't count and every token went back.`;
  if (r === "draw") return `${names} A draw. You have your ${stake} back.`;
  const how = HOW[r === "won" ? `${mine},${theirs}` : `${theirs},${mine}`];
  return `${names} ${how ? `${how}. ` : ""}${r === "won" ? `You won ${stake}.` : `You lost ${stake}.`}`;
}
