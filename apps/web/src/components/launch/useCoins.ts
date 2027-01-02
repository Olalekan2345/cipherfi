"use client";
import { useMemo } from "react";
import type { Address, Hex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { coinAbi, launchAbi } from "@/generated/abis";
import { isEmpty } from "@/components/Privacy";
import { useLast } from "@/components/useLast";
import { CHAIN_ID, HIDDEN_COINS } from "@/lib/config";
import { D, hasLaunch } from "@/lib/contracts";
import { pictureUrl, plainName, type Coin, type Order, type Round } from "@/lib/coins";

const at = { address: D.launch, abi: launchAbi, chainId: CHAIN_ID } as const;
const live = { enabled: hasLaunch, refetchInterval: 10_000 };
export type Face = { name: string; symbol: string; picture?: string };
export type Listed = { id: bigint; coin: Coin; round: Round; face: Face; mine: boolean };

/** What a token says about itself. It can never change, so it is read once. */
function useFaces(tokens: Address[]) {
  const q = useReadContracts({
    allowFailure: false, query: { enabled: tokens.length > 0, staleTime: Infinity, gcTime: Infinity },
    contracts: tokens.flatMap((address) => (["name", "symbol", "picture"] as const).map((functionName) => ({ address, abi: coinAbi, functionName, chainId: CHAIN_ID }) as const)),
  });
  const faces = useMemo(() => tokens.map((_, i): Face | undefined => { const d = q.data; return d ? { name: plainName(d[i * 3] as string), symbol: d[i * 3 + 1] as string, picture: pictureUrl(d[i * 3 + 2] as string) } : undefined; }), [q.data, tokens]);
  return { faces, failed: q.isError, loading: q.isLoading };
}

/** The newest tokens, or the ones `me` made, traded or holds. */
export function useCoins(me: Address, many: number) {
  const count = useReadContract({ ...at, functionName: "count", query: live }), own = useReadContract({ ...at, functionName: "coinsOf", args: [me], query: live });
  const total = Number(count.data ?? 0n), known = own.data;
  const ids = useMemo(() => { const newest = Array.from({ length: Math.min(total, many) }, (_, i) => BigInt(total - i)); return [...new Set([...newest, ...(known ?? []).slice(-many).reverse()])].filter((id) => !HIDDEN_COINS.includes(Number(id))); }, [total, many, known]);
  const coins = useReadContracts({ allowFailure: false, contracts: ids.map((id) => ({ ...at, functionName: "coin", args: [id] }) as const), query: { ...live, enabled: ids.length > 0 } });
  const list = coins.data as Coin[] | undefined, tokens = useMemo(() => list?.map((c) => c.token) ?? [], [list]);
  const rounds = useReadContracts({ allowFailure: false, contracts: (list ?? []).map((c, i) => ({ ...at, functionName: "round", args: [ids[i], c.round] }) as const), query: { ...live, enabled: !!list?.length } });
  const held = useReadContracts({ allowFailure: false, contracts: tokens.map((address) => ({ address, abi: coinAbi, functionName: "confidentialBalanceOf", args: [me], chainId: CHAIN_ID }) as const), query: { ...live, enabled: tokens.length > 0 } });
  const { faces, failed, loading } = useFaces(tokens);
  const ready = list && rounds.data && list.length === ids.length && rounds.data.length === list.length && faces.every(Boolean);
  const now = useMemo(() => (ready ? ids.map((id, i): Listed => ({ id, coin: list[i], round: rounds.data[i] as Round, face: faces[i]!, mine: !!known?.includes(id) || !isEmpty(held.data?.[i] as Hex) })) : undefined), [ready, ids, list, rounds.data, faces, known, held.data]);
  const all = useLast(now);
  return { all: all ?? [], total, loading: count.isLoading || (ids.length > 0 && !all && (coins.isLoading || rounds.isLoading || loading)), failed: count.isError || coins.isError || rounds.isError || failed };
}

export type Mine = { n: number; order: Order; round: Round };
const LAST = 60;
/** Everything about one token: its rounds, who is in the current one, and what `me` did in each. */
export function useCoin(id: bigint, me: Address) {
  const q = useReadContract({ ...at, functionName: "coin", args: [id], query: live }), coin = q.data as Coin | undefined, real = !!coin && !/^0x0*$/.test(coin.token);
  const n = coin?.round ?? 0, from = Math.max(0, n - LAST + 1), token = useMemo(() => (real ? [coin!.token] : []), [real, coin]);
  const on = { ...live, enabled: real };
  const rounds = useReadContract({ ...at, functionName: "roundsFrom", args: [id, from, LAST], query: on }), joined = useReadContract({ ...at, functionName: "roundsOf", args: [id, me], query: on });
  const balance = useReadContract({ address: coin?.token, abi: coinAbi, functionName: "confidentialBalanceOf", args: [me], chainId: CHAIN_ID, query: on });
  const { faces, failed } = useFaces(token);
  const list = rounds.data as Round[] | undefined, asked = (joined.data ?? []).slice(-LAST).filter((k) => k >= from);
  const orders = useReadContracts({ allowFailure: false, contracts: asked.map((k) => ({ ...at, functionName: "orderOf", args: [id, k, me] }) as const), query: { ...live, enabled: asked.length > 0 } });
  const mine = asked.flatMap((k, i): Mine[] => { const order = orders.data?.[i] as Order | undefined, round = list?.[k - from]; return order?.placed && round ? [{ n: k, order, round }] : []; });
  return { missing: q.data !== undefined && !real, coin: real ? coin : undefined, face: faces[0], from, rounds: list, now: list?.[n - from], before: n ? list?.[n - 1 - from] : undefined, mine, balance: balance.data as Hex | undefined, failed: q.isError || rounds.isError || failed };
}
