"use client";
import { ExternalLink } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useConnection, usePublicClient } from "wagmi";
import { CHAIN_ID, txUrl } from "@/lib/config";
import { when } from "@/lib/format";
import { recall } from "@/lib/log";
import { TokenIcon, symbolIn } from "./Token";
import { Badge, Empty } from "./ui";

/** Transactions sent from this browser, with their status read from chain. */
export function History({ limit = 50 }: { limit?: number }) {
  const { address } = useConnection();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const q = useQuery({
    queryKey: ["history", address, limit], enabled: !!address && !!client, refetchInterval: 15_000,
    queryFn: () => Promise.all(recall(address).slice(0, limit).map(async (e) => ({ ...e, status: await client!.getTransactionReceipt({ hash: e.hash }).then((r) => r.status as string, () => "pending") }))),
  });
  if (!q.data?.length) return <Empty title={q.isLoading ? "Loading" : "No transactions from this browser yet"} />;
  return (
    <ul className="divide-y divide-line">{q.data.map((e) => (
      <li key={e.hash} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
        <a href={txUrl(e.hash)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 font-bold hover:underline"><TokenIcon symbol={symbolIn(e.label) ?? ""} />{e.label}<ExternalLink size={12} className="text-muted" aria-hidden /></a>
        <span className="flex items-center gap-3"><span className="num text-muted">{when(e.at)}</span>{e.status === "success" ? <Badge tone="ok">Confirmed</Badge> : e.status === "reverted" ? <Badge tone="bad">Failed</Badge> : <Badge tone="gold">Pending</Badge>}</span>
      </li>
    ))}</ul>
  );
}
