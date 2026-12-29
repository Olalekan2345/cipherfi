"use client";
import { GROUPS } from "@/lib/access";
import { net, usdOf, type Book } from "@/lib/book";
import { fmt, usd, when } from "@/lib/format";
import type { Checked } from "@/lib/log";
import { download, toCsv, toHtml } from "@/lib/statement";
import { Token } from "./Token";
import { Button, Note } from "./ui";

/** A snapshot of one wallet's numbers. It lives in the page's memory only. */
export function BookView({ book }: { book: Book }) {
  const total = net(book);
  return (
    <div className="grid gap-6">
      <div><p className="text-sm text-muted">Owned, public tokens included, after what is owed to the pool</p><p className="num text-4xl font-extrabold tracking-tight">{total === undefined ? "Not complete" : total < 0n ? `-${usd(-total)}` : usd(total)}</p><p className="num text-[13px] text-muted">Read {when(book.at)}. Press Read again for newer numbers.</p></div>
      {book.missing > 0 && <Note tone="warn">{book.missing === 1 ? "One value" : `${book.missing} values`} couldn&apos;t be read just now.</Note>}
      {GROUPS.filter((g) => book.lines.some((l) => l.group === g.key)).map((g) => (
        <section key={g.key}><h3 className="mb-1 font-bold">{g.name}</h3><ul className="divide-y divide-line">{book.lines.filter((l) => l.group === g.key).map((l, i) => {
          const d = usdOf(l, book.price);
          return <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-[15px]"><span className="min-w-0"><span className="font-semibold">{l.item}</span><span className="block text-[13px] text-muted">{l.detail}{l.at ? `, ${when(l.at)}` : ""}</span></span><span className="num text-right font-bold">{l.value === undefined ? <span className="text-muted">Not available</span> : <>{fmt(l.value, 6, 6)} <Token symbol={l.unit} /></>}{d !== undefined && <span className="block text-[13px] font-normal text-muted">{usd(d)}</span>}</span></li>;
        })}</ul></section>
      ))}
    </div>
  );
}
export function SaveBook({ book, sent = [], busy }: { book: Book; sent?: Checked[]; busy?: boolean }) {
  const name = `cipherfi-${book.owner.slice(0, 8)}-${new Date(book.at * 1000).toISOString().slice(0, 10)}`;
  return <div className="flex flex-wrap gap-2"><Button kind="secondary" busy={busy} onClick={() => download(toCsv(book, sent), `${name}.csv`, "text/csv;charset=utf-8")}>Save spreadsheet</Button><Button kind="secondary" busy={busy} onClick={() => download(toHtml(book, sent), `${name}.html`, "text/html;charset=utf-8")}>Save printable page</Button></div>;
}
