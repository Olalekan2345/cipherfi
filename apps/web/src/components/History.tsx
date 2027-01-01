"use client";
import { ExternalLink } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { txUrl } from "@/lib/config";
import { when } from "@/lib/format";
import { review } from "@/lib/log";
import { nodes } from "@/lib/nodes";
import { TokenIcon, symbolIn } from "./Token";
import { Badge, Empty } from "./ui";

export const STATE = {
  success: <Badge tone="ok">Confirmed</Badge>, reverted: <Badge tone="bad">Failed</Badge>,
  pending: <Badge tone="gold">Pending</Badge>, unknown: <Badge>Check on BscScan</Badge>,
};

/** Transactions sent from this browser, with their status read from chain. */
export function History({ limit = 50 }: { limit?: number }) {
  const { address } = useConnection();
  const q = useQuery({ queryKey: ["history", address, limit], enabled: !!address, refetchInterval: 15_000, queryFn: () => review(address, limit, nodes) });
  if (!q.data?.length) return <Empty title={q.isLoading ? "Loading" : "No transactions from this browser yet"} />;
  return (
    <ul className="divide-y divide-line">{q.data.map((e) => (
      <li key={e.hash} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
        <a href={txUrl(e.hash)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 font-bold hover:underline"><TokenIcon symbol={symbolIn(e.label) ?? ""} />{e.label}<ExternalLink size={12} className="text-muted" aria-hidden /></a>
        <span className="flex items-center gap-3"><span className="num text-muted">{when(e.at)}</span>{STATE[e.state]}</span>
      </li>
    ))}</ul>
  );
}
