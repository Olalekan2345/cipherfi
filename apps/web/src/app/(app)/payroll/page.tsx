"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { usePublicClient } from "wagmi";
import { Gate, Page } from "@/components/Shell";
import { JoinCard, Mine } from "@/components/payroll/Mine";
import { Manage } from "@/components/payroll/Manage";
import { checkReplies } from "@/components/payroll/People";
import { Setup } from "@/components/payroll/Setup";
import { useJobs, usePayrolls } from "@/components/payroll/usePayroll";
import { Button, Card, Note, SelectField, Skeleton, Tabs } from "@/components/ui";
import { CHAIN_ID } from "@/lib/config";
import { hasPayroll } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { short } from "@/lib/format";
import { fromHash } from "@/lib/joining";
import { draft, merge, type Draft } from "@/lib/roster";

const watch = (f: () => void) => { window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); };
const clearHash = () => { history.replaceState(null, "", window.location.pathname); window.dispatchEvent(new HashChangeEvent("hashchange")); };

export default function PayrollPage() {
  return <Page app="payroll">{hasPayroll ? <Gate app="payroll"><Body /></Gate> : <Note tone="warn">This part isn&apos;t on BNB testnet yet. Everything else works as before.</Note>}</Page>;
}
function Body() {
  const { address } = useAccount();
  return <Wallet key={address} me={address!} />; // a list someone is typing belongs to one wallet
}
function Wallet({ me }: { me: Address }) {
  const hash = useSyncExternalStore(watch, () => window.location.hash, () => ""), { invite, reply } = fromHash(hash), client = usePublicClient({ chainId: CHAIN_ID });
  const mine = usePayrolls(me), jobs = useJobs(me), ids = mine.data ?? [];
  const [view, setView] = useState<"team" | "mine">(), [picked, setPicked] = useState<bigint>(), [adding, setAdding] = useState(false), [list, setList] = useState<Draft[]>([]), [said, setSaid] = useState<string>();
  const now = view ?? (jobs.data?.length && !ids.length && !reply ? "mine" : "team"), i = Math.max(0, picked === undefined ? ids.length - 1 : ids.indexOf(picked));

  // An admin who opens a reply link finds that person already filled in.
  const code = reply?.sig;
  useEffect(() => {
    if (!reply) return;
    let on = true;
    void checkReplies([reply], me, client).then(({ good, bad }) => {
      if (!on) return;
      if (good.length) { setList((l) => merge(l, good.map((r) => draft({ name: r.name, wallet: r.wallet })))); setSaid(`${good[0].name}'s wallet ${short(good[0].wallet)} is filled in below, signed by that wallet. Type what they should get.`); } else setSaid(bad[0]);
      clearHash();
    });
    return () => { on = false; };
    // The signature names the reply. The object is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, me, client]);

  if (mine.isLoading || jobs.isLoading) return <Card><Skeleton rows={4} /></Card>;
  if (mine.isError) return <Note tone="warn">Couldn&apos;t load your payrolls. It retries by itself.</Note>;
  if (invite) return <JoinCard admin={invite} me={me} onClose={clearHash} />;
  return (
    <>
      {said && <Note><span role="status">{said}</span> <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setSaid(undefined)}>OK</button></Note>}
      <Tabs<"team" | "mine"> label="Payroll" value={now} onChange={setView} items={[["team", "Pay my team"], ["mine", "My pay"]]} />
      {now === "mine" ? <Mine me={me} /> : !ids.length || adding ? <Setup me={me} list={list} onList={setList} onStart={() => setAdding(true)} onDone={(id) => { void mine.refetch(); setPicked(id); setAdding(false); setList([]); }} back={ids.length ? () => setAdding(false) : undefined} /> : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            {ids.length > 1 ? <div className="w-full sm:w-72"><SelectField label="Payroll" value={String(ids[i])} onChange={(v) => { setPicked(BigInt(v)); setList([]); }} options={ids.map((id, k) => [String(id), `Payroll #${k + 1}`])} /></div> : <span />}
            <Button kind="secondary" onClick={() => setAdding(true)}>Start another payroll</Button>
          </div>
          <Manage key={String(ids[i])} id={ids[i]} n={i + 1} me={me} list={list} onList={setList} />
        </>
      )}
    </>
  );
}
