"use client";
import { useMemo } from "react";
import type { Address, Hex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { payrollAbi } from "@/generated/abis";
import { CHAIN_ID } from "@/lib/config";
import { D, hasPayroll } from "@/lib/contracts";

export const at = { address: D.payroll, abi: payrollAbi, chainId: CHAIN_ID } as const;
export type Plan = { admin: Address; token: Address; every: number; open: boolean; nextAt: number; dueAt: number; run: number };
export type Pay = { run: number; at: number; due: Hex; paid: Hex };
export type Member = { wallet: Address; active: boolean; from: number; usual: Hex; pays: Pay[] };
const live = { refetchInterval: 15_000 };

export const usePayrolls = (me?: Address) => useReadContract({ ...at, functionName: "payrollsOf", args: [me!], query: { ...live, enabled: hasPayroll && !!me } });
export const useJobs = (me?: Address) => useReadContract({ ...at, functionName: "jobsOf", args: [me!], query: { ...live, enabled: hasPayroll && !!me } });

/** One payroll with everyone who was ever on it. Amounts are references to encrypted values. */
export function usePayroll(id: bigint) {
  const plan = useReadContract({ ...at, functionName: "payroll", args: [id], query: live });
  const list = useReadContract({ ...at, functionName: "listOf", args: [id], query: live }), who = useMemo(() => list.data ?? [], [list.data]);
  const people = useReadContracts({ allowFailure: false, contracts: who.map((w) => ({ ...at, functionName: "person", args: [id, w] }) as const), query: { ...live, enabled: who.length > 0 } });
  const pays = useReadContracts({ allowFailure: false, contracts: who.map((w) => ({ ...at, functionName: "paymentsOf", args: [id, w] }) as const), query: { ...live, enabled: who.length > 0 } });
  const members = useMemo(() => {
    const p = people.data as unknown as { active: boolean; from: number; usual: Hex }[] | undefined, h = pays.data as unknown as Pay[][] | undefined;
    return p && h && p.length === who.length && h.length === who.length ? who.map((w, i): Member => ({ wallet: w, active: p[i].active, from: Number(p[i].from), usual: p[i].usual, pays: h[i].map((x) => ({ ...x, run: Number(x.run), at: Number(x.at) })) })) : who.length ? undefined : [];
  }, [who, people.data, pays.data]);
  const v = plan.data as unknown as Plan | undefined;
  return {
    plan: v && { ...v, every: Number(v.every), nextAt: Number(v.nextAt), dueAt: Number(v.dueAt), run: Number(v.run) }, members: list.data ? members : undefined,
    failed: plan.isError || list.isError || people.isError || pays.isError,
  };
}
