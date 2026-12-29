"use client";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { pad, toEventSelector, type AbiEvent, type Hex } from "viem";
import { useConnection } from "wagmi";
import * as abis from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { History } from "@/components/History";
import { Statement } from "@/components/Statement";
import { Button, Card, Empty, Note, Skeleton } from "@/components/ui";
import { addrUrl, txUrl } from "@/lib/config";
import { D, NAMES } from "@/lib/contracts";
import { nodes } from "@/lib/nodes";

// The most blocks and contracts one query may cover on the first node. The other public nodes refuse these queries.
const SPAN = 10_000, GROUP = 10, node = nodes[0];
const EVENTS = new Map<string, string>();
for (const abi of [abis.tokenAbi, abis.faucetAbi, abis.marginAbi, abis.lendAbi, abis.vaultAbi, abis.passportAbi, abis.swapAbi, abis.payAbi, abis.pilotAbi, abis.loansAbi, abis.treasuryAbi, abis.saleAbi])
  for (const e of abi) if (e.type === "event") EVENTS.set(toEventSelector(e as AbiEvent), e.name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^./, (c) => c.toUpperCase()));

export default function Activity() {
  return <Page app="activity"><Gate app="activity"><Card title="Sent from this browser"><History /></Card><Statement /><Public /></Gate></Page>;
}
function Public() {
  const { address } = useConnection();
  const q = useInfiniteQuery({
    queryKey: ["events", address], enabled: !!address, initialPageParam: 0n, staleTime: 30_000, retry: 1,
    queryFn: async ({ pageParam }) => {
      const to = pageParam || (await node.getBlockNumber());
      const start = BigInt(D.startBlock), from = to - BigInt(SPAN - 1) > start ? to - BigInt(SPAN - 1) : start;
      const me = pad(address!).toLowerCase() as Hex;
      const list = Object.keys(NAMES) as Hex[], groups = Array.from({ length: Math.ceil(list.length / GROUP) }, (_, i) => list.slice(i * GROUP, (i + 1) * GROUP));
      const get = async (topics: (Hex | null)[]) => (await Promise.all(groups.map((address) => node.request({ method: "eth_getLogs", params: [{ address, topics, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }] })))).flat();
      const all = (await Promise.all([get([null, me]), get([null, null, me]), get([null, null, null, me])])).flat();
      const seen = new Map(all.map((l) => [`${l.transactionHash}-${l.logIndex}`, l]));
      return { from, start, logs: [...seen.values()].filter((l) => EVENTS.has(l.topics[0]!)).sort((a, b) => Number(BigInt(b.blockNumber!) - BigInt(a.blockNumber!)) || Number(b.logIndex) - Number(a.logIndex)) };
    },
    getNextPageParam: (last) => (last.from > last.start ? last.from - 1n : undefined),
    // The node sometimes refuses a browser for a few seconds.
    refetchInterval: (x) => (x.state.status === "error" && !x.state.data ? 8_000 : false),
  });
  const logs = q.data?.pages.flatMap((p) => p.logs) ?? [];
  return (
    <Card title="What anyone can see">
      <Note>These public events carry your address. Amounts appear only where you encrypted or decrypted tokens. Everywhere else the event holds a reference to an encrypted value.</Note>
      <div className="mt-4">
        {q.isLoading ? <Skeleton /> : q.isError && !q.data ? <Note tone="warn">Couldn&apos;t read public events. Trying again by itself in a few seconds. <button type="button" className="underline" onClick={() => void q.refetch()}>Try now</button></Note> : !logs.length ? <Empty title="No events in this range" /> : <ul className="divide-y divide-line">{logs.map((l) => <li key={`${l.transactionHash}-${l.logIndex}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><span className="font-bold">{EVENTS.get(l.topics[0]!)}</span> <span className="text-muted">{NAMES[l.address.toLowerCase()]}</span></span><a className="num inline-flex min-h-10 items-center gap-1 text-muted hover:text-text" href={txUrl(l.transactionHash!)} target="_blank" rel="noreferrer">Block {Number(BigInt(l.blockNumber!)).toLocaleString("en-US")}<ExternalLink size={12} aria-hidden /></a></li>)}</ul>}
        {q.isFetchNextPageError && <div className="mt-4">{/pruned/i.test(String(q.error)) ? <Note>Public nodes only keep recent events. <a className="underline" href={addrUrl(address!)} target="_blank" rel="noreferrer">See older ones on BscScan</a></Note> : <Note>The public node didn&apos;t answer. Try again in a few seconds.</Note>}</div>}
        {q.hasNextPage && <Button kind="secondary" className="mt-4" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Look further back</Button>}
      </div>
    </Card>
  );
}
