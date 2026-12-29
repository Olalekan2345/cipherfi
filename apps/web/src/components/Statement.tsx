"use client";
import { useState } from "react";
import type { PublicClient } from "viem";
import { useConnection, usePublicClient } from "wagmi";
import { GROUPS } from "@/lib/access";
import { open, type Book } from "@/lib/book";
import { CHAIN_ID } from "@/lib/config";
import { explain } from "@/lib/errors";
import { review, type Checked } from "@/lib/log";
import { nodes } from "@/lib/nodes";
import { BookView, SaveBook } from "./BookView";
import { usePrivacy } from "./Privacy";
import { Button, Card } from "./ui";

/** The wallet's own statement. Built here from chain, kept in memory, and gone as soon as values are hidden. */
export function Statement() {
  const { address } = useConnection(), client = usePublicClient({ chainId: CHAIN_ID }), { visible, reveal, read, hold } = usePrivacy();
  const [made, setMade] = useState<{ book: Book; sent: Checked[] }>(), [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  if (!visible && made) setMade(undefined);
  const make = async () => {
    const release = hold();
    setBusy(true); setError(undefined);
    try {
      if (!(await reveal())) return;
      const [book, sent] = await Promise.all([
        open(client as PublicClient, address!, GROUPS.map((g) => g.key), async (items) => (await Promise.allSettled(items.map((i) => read(i.handle, i.contract)))).map((r) => (r.status === "fulfilled" ? r.value : undefined))),
        review(address, 100, nodes),
      ]);
      setMade({ book, sent });
    } catch (e) { setError(explain(e)); } finally { setBusy(false); release(); }
  };
  return (
    <Card title="Private statement" aside={made && <SaveBook {...made} busy={busy} />}>
      <p className="max-w-prose text-sm text-muted">Everything you own, owe and agreed on, in one file for yourself or your accountant. It is made on this device and sent nowhere. The file itself isn&apos;t locked, so anyone you give it to can read it.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3"><Button kind={made ? "secondary" : "primary"} busy={busy} onClick={() => void make()}>{made ? "Read again" : busy ? "Reading your numbers" : "Make my statement"}</Button>{error && <p role="alert" className="text-sm text-bad">{error}</p>}</div>
      {made && <div className="mt-6 border-t border-line pt-6"><BookView book={made.book} /></div>}
    </Card>
  );
}
