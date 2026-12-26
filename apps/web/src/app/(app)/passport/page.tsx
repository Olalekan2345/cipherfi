"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, X } from "lucide-react";
import { passportAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { Badge, Button, Card, Empty, Note, Private, SelectField, Skeleton, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { D, NAMES } from "@/lib/contracts";
import { usePolicies } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { checkAddress, short, span, when } from "@/lib/format";
import { usePassports, type PassportRow } from "@/lib/passport";

const TTL: [string, string][] = [["3600", "1 hour"], ["86400", "1 day"], ["604800", "7 days"], ["2592000", "30 days"]];
type View = "prove" | "check";
export default function Passport() {
  return (
    <Page title="Capital Passport" intro="Answer one question about your finances with a yes or no. The contract computes it from your encrypted collateral, debt and savings. The verifier never sees those numbers.">
      <Gate what="use your Passport"><Suspense><Body /></Suspense></Gate>
    </Page>
  );
}
function Body() {
  const q = useSearchParams();
  const [view, setView] = useState<View>(q.get("ask") ? "check" : "prove");
  const p = usePassports();
  const rows = view === "prove" ? p.mine : p.asked;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        <Tabs<View> label="Role" value={view} onChange={setView} items={[["prove", "I'm proving"], ["check", "I'm checking someone"]]} />
        <Card title={view === "prove" ? "Your proofs and requests" : "Proofs given to you"}>
          {p.loading ? <Skeleton /> : p.failed ? <Note tone="warn">Couldn&apos;t load your Passport. It retries by itself.</Note> : !rows.length ? <Empty title={view === "prove" ? "No proofs yet" : "Nobody has given you a proof yet"}>{view === "prove" ? "Choose a question and a verifier to issue your first one." : "Ask someone. They decide whether to answer."}</Empty> : <ul className="divide-y divide-line">{rows.map((r) => <Item key={String(r.id)} r={r} />)}</ul>}
        </Card>
      </div>
      <div className="grid content-start gap-5">
        {view === "prove" ? <Issue to={q.get("to") ?? ""} /> : <Ask who={q.get("ask") ?? ""} />}
        <Note>{view === "prove" ? "A verifier can read your answer only after opening it. Revoke before they open and they never can. Once opened, it can't be made secret again." : "You see yes or no at the moment it was issued. The person's position may change afterwards."}</Note>
      </div>
    </div>
  );
}

function usePolicyOptions(): [string, string][] {
  const p = usePolicies();
  return (p.data ?? []).map((x, i) => [String(i), x.name, x.active] as const).filter((x) => x[2]).map(([a, b]) => [a, b]);
}
function Issue({ to }: { to: string }) {
  const options = usePolicyOptions();
  const [policy, setPolicy] = useState("0"), [who, setWho] = useState(to), [ttl, setTtl] = useState("86400");
  const f = useFlow(), w = checkAddress(who);
  return (
    <Card title="Prove something">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => { await x.send("Issue proof", { address: D.passport, abi: passportAbi, functionName: "issue", args: [w, BigInt(policy), Number(ttl)] }); return "Issued. The verifier can open it now. Reveal your values to see your own answer."; }); }}>
        <SelectField label="Question" value={policy} onChange={setPolicy} options={options} />
        <TextField label="Verifier's wallet address" value={who} onChange={setWho} placeholder="0x…" error={who && !w ? "That isn't a wallet address." : undefined} />
        <SelectField label="Valid for" value={ttl} onChange={setTtl} options={TTL} />
        <Button type="submit" busy={f.busy} disabled={!w || !options.length}>Issue proof</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}
function Ask({ who: init }: { who: string }) {
  const options = usePolicyOptions();
  const [policy, setPolicy] = useState("0"), [who, setWho] = useState(init);
  const f = useFlow(), w = checkAddress(who);
  return (
    <Card title="Ask for a proof">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => { await x.send("Request proof", { address: D.passport, abi: passportAbi, functionName: "request", args: [w, BigInt(policy)] }); return "Request sent. Nothing is computed until they agree."; }); }}>
        <SelectField label="Question" value={policy} onChange={setPolicy} options={options} hint="Thresholds are fixed, so nobody can search for your exact numbers." />
        <TextField label="Their wallet address" value={who} onChange={setWho} placeholder="0x…" error={who && !w ? "That isn't a wallet address." : undefined} />
        <Button type="submit" busy={f.busy} disabled={!w || !options.length}>Send request</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

function Item({ r }: { r: PassportRow }) {
  const pol = usePolicies().data?.[r.policyId];
  const now = useNow(), f = useFlow();
  const [ttl, setTtl] = useState("86400");
  const live = r.status === 2 && r.expiresAt > now;
  const readable = r.status >= 2 && (r.mine || r.opened) && BigInt(r.result) !== 0n;
  const [s] = useSecrets([{ handle: readable ? r.result : undefined, contract: D.passport }]);
  const act = (label: string, functionName: string, args: unknown[], done: string) => f.run(async (x) => { await x.send(label, { address: D.passport, abi: passportAbi, functionName, args }); return done; });
  const badge = r.status === 1 ? <Badge tone="gold">Waiting for {r.mine ? "you" : "them"}</Badge> : r.status === 3 ? <Badge>Declined</Badge> : r.status === 4 ? <Badge tone="bad">Revoked</Badge> : live ? <Badge tone="ok">Valid for {span(r.expiresAt - now)}</Badge> : <Badge>Expired</Badge>;
  const other = r.mine ? r.verifier : r.subject;
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><p className="font-medium">{pol?.name ?? `Question ${r.policyId}`}</p><p className="num text-sm text-muted">{r.mine ? "For" : "From"} {NAMES[other.toLowerCase()] ?? short(other)}{r.issuedAt > 0 && `, issued ${when(r.issuedAt)}`}{r.mine && r.opened && ", opened"}</p></div>
        {badge}
      </div>
      {readable && (s.value === undefined ? <Private value={undefined} loading={s.loading} /> : s.value ? <p className="flex items-center gap-2 font-semibold text-ok"><Check size={18} aria-hidden />Yes, qualifies</p> : <p className="flex items-center gap-2 font-semibold text-bad"><X size={18} aria-hidden />No, does not qualify</p>)}
      <div className="flex flex-wrap items-end gap-2">
        {r.mine && r.status === 1 && <><SelectField label="Valid for" value={ttl} onChange={setTtl} options={TTL} /><Button busy={f.busy} onClick={() => act("Approve request", "approve", [r.id, Number(ttl)], "Approved. Only a yes or no was issued.")}>Approve</Button><Button kind="secondary" disabled={f.busy} onClick={() => act("Decline request", "decline", [r.id], "Declined. Nothing was computed.")}>Decline</Button></>}
        {r.mine && live && <Button kind="secondary" busy={f.busy} onClick={() => act("Revoke proof", "revoke", [r.id], r.opened ? "Revoked for future use. The verifier had already opened it, so they may know the answer." : "Revoked before it was opened. The verifier can't read it.")}>Revoke</Button>}
        {!r.mine && live && !r.opened && <Button busy={f.busy} onClick={() => act("Open proof", "open", [r.id], "Opened. Reveal your values to read the answer.")}>Open the answer</Button>}
      </div>
      <Status state={f.state} />
    </li>
  );
}
