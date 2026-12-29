"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Address, PublicClient } from "viem";
import { useConnection, usePublicClient, useReadContracts } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { Gate, Page } from "@/components/Shell";
import { CopyButton } from "@/components/CopyButton";
import { usePrivacy } from "@/components/Privacy";
import { useAutoHide } from "@/components/useAutoHide";
import { BookView, SaveBook } from "@/components/BookView";
import { Badge, Button, Card, Empty, Note, SelectField, Skeleton, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { ACL, GROUPS, aclAbi, addViewer, share, unshare, viewers, type GroupKey } from "@/lib/access";
import { open, type Book } from "@/lib/book";
import { CHAIN_ID } from "@/lib/config";
import { explain } from "@/lib/errors";
import { useFlow } from "@/lib/flow";
import { addressError } from "@/lib/form";
import { checkAddress, due, short, span } from "@/lib/format";

const UNTIL: [string, string][] = [["1", "1 day"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "1 year"]];
type View = "give" | "read";
const ALL = GROUPS.flatMap((g) => g.contracts);

export default function Access() {
  return <Page app="access"><Gate app="access"><Suspense><Body /></Suspense></Gate></Page>;
}
function Body() {
  const from = useSearchParams().get("from") ?? "", { address } = useConnection();
  const [view, setView] = useState<View>(from ? "read" : "give");
  return (
    <>
      <Tabs<View> label="Direction" value={view} onChange={setView} items={[["give", "Share my numbers"], ["read", "Shared with me"]]} />
      {/* The key drops everything on screen when another wallet connects. */}
      {view === "give" ? <Give key={address} /> : <ReadOther key={address} from={from} />}
    </>
  );
}

/** When each contract's access ends, read from Zama's access list. 0 means none. */
function useExpiries(owner: Address | undefined, viewer: Address | undefined) {
  const q = useReadContracts({
    allowFailure: false,
    contracts: ALL.map((c) => ({ address: ACL, abi: aclAbi, functionName: "getUserDecryptionDelegationExpirationDate", args: [owner!, viewer!, c], chainId: CHAIN_ID }) as const),
    query: { enabled: !!owner && !!viewer, refetchInterval: 20_000 },
  });
  const end = (c: Address) => q.data?.[ALL.indexOf(c)] ?? 0n;
  /** A group counts only while every contract in it is open. */
  const groups = (now: number) => GROUPS.map((g) => ({ ...g, until: g.contracts.reduce((m, c) => (end(c) < m ? end(c) : m), end(g.contracts[0])) })).filter((g) => g.until > BigInt(now));
  return { q, groups, open: (now: number) => ALL.filter((c) => end(c) > BigInt(now)) };
}

function Give() {
  const { address } = useConnection(), f = useFlow();
  const [who, setWho] = useState(""), [picked, setPicked] = useState<GroupKey[]>(["balances", "position", "savings"]), [days, setDays] = useState("30"), [list, setList] = useState(() => viewers(address));
  const w = checkAddress(who), link = address && typeof window !== "undefined" ? `${window.location.origin}/access?from=${address}` : "";
  const go = () => f.run(async (x) => {
    const chosen = GROUPS.filter((g) => picked.includes(g.key));
    await x.send(`Share read access with ${short(w!)}`, share(w!, chosen.flatMap((g) => g.contracts), Math.floor(Date.now() / 1000) + Number(days) * 86400));
    addViewer(x.address, w!); setList(viewers(x.address)); setWho("");
    return "Shared. Now send them your link. They can read, but never move anything.";
  });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card title="Share with someone">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <TextField label="Their wallet address" value={who} onChange={setWho} placeholder="0x…" error={addressError(who, address)} />
          <fieldset className="grid gap-1"><legend className="mb-1 pl-1 text-sm font-semibold">What they may read</legend>
            {GROUPS.map((g) => <label key={g.key} className="flex cursor-pointer gap-3 rounded-lg p-2.5 hover:bg-raised"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-current" checked={picked.includes(g.key)} onChange={(e) => setPicked((s) => (e.target.checked ? [...s, g.key] : s.filter((k) => k !== g.key)))} /><span><span className="font-bold">{g.name}</span><span className="block text-[13px] text-muted">{g.hint}</span></span></label>)}
          </fieldset>
          <SelectField label="For" value={days} onChange={setDays} options={UNTIL} />
          <Button type="submit" busy={f.busy} disabled={!w || !!addressError(who, address) || !picked.length}>Share read access</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <div className="grid content-start gap-5">
        <Card title="Who can read your numbers">
          {!list.length ? <Empty title="Nobody, as far as this browser knows">People you share with from this browser appear here. Access you gave from another device isn&apos;t listed.</Empty> : <ul className="divide-y divide-line">{list.map((v) => <Viewer key={v} viewer={v} />)}</ul>}
        </Card>
        {list.length > 0 && <Card title="Your link"><p className="mb-3 text-sm text-muted">It holds only your address. It works only for wallets you shared with.</p><CopyButton text={link} label="Copy link" done="Link copied" blocked="Your browser blocked copying. Allow it for this site and try again." kind="secondary" /></Card>}
        <Note>They can read past amounts too, not only new ones. Ending access stops further reading, but nobody can forget what they already saw. Anyone can see on chain that you gave this wallet access.</Note>
      </div>
    </div>
  );
}
function Viewer({ viewer }: { viewer: Address }) {
  const { address } = useConnection(), now = useNow(), f = useFlow(), e = useExpiries(address, viewer), groups = e.groups(now), on = e.open(now);
  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="num font-bold">{short(viewer)}</p>{e.q.isLoading ? <Badge>Checking</Badge> : e.q.isError ? <Badge>Couldn&apos;t check</Badge> : on.length ? <Badge tone="gold">Can read</Badge> : <Badge>No access</Badge>}</div>
      {groups.length > 0 && <ul className="grid gap-0.5 text-sm text-muted">{groups.map((g) => <li key={g.key}>{g.name}, until {due(g.until)}</li>)}</ul>}
      {on.length > 0 && <Button kind="secondary" className="justify-self-start" busy={f.busy} onClick={() => f.run(async (x) => { await x.send(`End access for ${short(viewer)}`, unshare(viewer, on)); return "Ended. They can't read anything new."; })}>End access</Button>}
      <Status state={f.state} />
    </li>
  );
}

function ReadOther({ from }: { from: string }) {
  const { address } = useConnection(), client = usePublicClient({ chainId: CHAIN_ID }), sdk = useZamaSDK(), { hide, visible } = usePrivacy(), now = useNow();
  const mine = useRef(visible);
  useEffect(() => { mine.current = visible; });
  const [who, setWho] = useState(from), [busy, setBusy] = useState(""), [error, setError] = useState<string>(), [book, setBook] = useState<Book>();
  const w = checkAddress(who) ?? undefined, bad = addressError(who, address), e = useExpiries(bad ? undefined : w, address), groups = e.groups(now);
  // A snapshot for this wallet and this owner only. Changing either drops it.
  const shown = book && w && book.owner.toLowerCase() === w.toLowerCase() ? book : undefined;
  const drop = () => setBook(undefined);
  useAutoHide(!!shown, drop);
  const read = async () => {
    setBusy("Sign the free message in your wallet"); setError(undefined);
    try {
      hide(); // their numbers and yours are never open under the same permit
      await sdk.permits.clear();
      await sdk.permits.grantDelegationPermit(w!, groups.flatMap((g) => g.contracts));
      setBusy("Zama is checking your access and decrypting");
      setBook(await open(client as PublicClient, w!, groups.map((g) => g.key), async (items) => {
        const real = items.filter((i) => !/^0x0*$/.test(i.handle));
        const ask = async (l: typeof real) => (l.length ? ((await sdk.decryption.delegatedDecryptValues(l.map((i) => ({ encryptedValue: i.handle, contractAddress: i.contract })), w!)) as Record<string, unknown>) : {});
        // One value that can't be read must not hide the others.
        const got = await ask(real).catch(async (x) => { if (real.length < 2) throw x; const r: Record<string, unknown> = {}; let last: unknown = x; for (const i of real) await ask([i]).then((v) => Object.assign(r, v), (y) => { last = y; }); if (!Object.keys(r).length) throw last; return r; });
        return items.map((i) => (/^0x0*$/.test(i.handle) ? 0n : got[i.handle] === undefined ? undefined : BigInt(got[i.handle] as bigint)));
      }));
    } catch (x) { setError(explain(x)); } finally {
      // The permit was only for this one read. If you revealed your own values meanwhile, that permit stays.
      if (!mine.current) await sdk.permits.clear().catch(() => {});
      setBusy("");
    }
  };
  return (
    <div className="grid gap-5">
      <Card title="Read numbers shared with you" className="max-w-2xl">
        <form className="grid gap-4" onSubmit={(x) => { x.preventDefault(); void read(); }}>
          <TextField label="Whose numbers" value={who} onChange={setWho} placeholder="0x…" error={bad} hint="Their link fills this in for you." />
          {w && !bad && (e.q.isLoading ? <Skeleton rows={1} /> : e.q.isError ? <Note tone="warn">Couldn&apos;t check your access. It retries by itself.</Note> : !groups.length ? <Note tone="warn">This wallet can&apos;t read anything of {short(w)}. Either they haven&apos;t shared with it, or the access has ended.</Note> : <Note>You can read their {groups.map((g) => g.name.toLowerCase()).join("; ")}. The first part ends in {span(Number(groups.reduce((m, g) => (g.until < m ? g.until : m), groups[0].until)) - now)}.</Note>)}
          <div className="flex flex-wrap gap-2"><Button type="submit" busy={!!busy} disabled={!w || !!bad || !groups.length}>{shown ? "Read again" : "Read their numbers"}</Button>{shown && <Button kind="secondary" onClick={drop}>Hide them</Button>}</div>
          <div aria-live="polite" className="text-sm empty:hidden">{busy ? <p>{busy}</p> : error && <p className="text-bad">{error}</p>}</div>
        </form>
      </Card>
      {shown && <Card title={`Numbers of ${short(shown.owner)}`} aside={<SaveBook book={shown} />}><BookView book={shown} /></Card>}
    </div>
  );
}
