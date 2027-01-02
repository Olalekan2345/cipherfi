"use client";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { SETTLED, priceOf, showPrice, type Round } from "@/lib/coins";
import { fmt, when } from "@/lib/format";

type Point = { n: number; price: number; r: Round };
const name = (n: number) => (n ? `Round ${n}` : "Launch");

/** The price after each finished round. Every number here is public. */
export function PriceChart({ rounds, from, money, symbol }: { rounds: Round[]; from: number; money: string; symbol: string }) {
  const [at, setAt] = useState<number>();
  const pts = rounds.flatMap((r, i): Point[] => { const price = priceOf(r.poolMoney, r.poolTokens); return r.stage === SETTLED && price !== undefined ? [{ n: from + i, price, r }] : []; });
  if (!pts.length) return null;
  const last = pts.length - 1, prices = pts.map((p) => p.price), lo = Math.min(...prices), hi = Math.max(...prices), pad = (hi - lo || hi) * 0.18, min = Math.max(0, lo - pad), max = hi + pad;
  const x = (i: number) => (last ? (i / last) * 100 : 50), y = (v: number) => (1 - (v - min) / (max - min)) * 100;
  const pick = at !== undefined && at <= last ? at : undefined, shown = pts[pick ?? last], lines = last ? [lo, hi].filter((v, i, a) => a.indexOf(v) === i) : [];
  const move = (e: PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - b.left) / b.width) * last)))); };
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(last, (pick ?? last) + d))); } };
  return (
    <figure className="grid gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span><span className="num text-3xl font-extrabold tracking-tight sm:text-4xl">{showPrice(shown.price)}</span> <span className="text-muted">{money} for 1 {symbol}</span></span>
        <span className="num text-sm text-muted" aria-live="polite">{name(shown.n)}, {when(shown.r.closedAt)}</span>
      </figcaption>
      {last > 0 && (
        <div className="relative h-44 pr-20 sm:h-52">
          <div role="img" tabIndex={0} aria-label={`Price after each of ${pts.length} rounds, from ${showPrice(pts[0].price)} to ${showPrice(pts[last].price)} ${money}. Use the left and right arrow keys to read each one.`} className="relative h-full cursor-crosshair touch-pan-y rounded-lg" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(undefined)} onBlur={() => setAt(undefined)} onKeyDown={key}>
            {lines.map((v) => <span key={v} aria-hidden className="absolute inset-x-0 border-t border-line/70" style={{ top: `${y(v)}%` }}><span className="num absolute left-full top-0 -translate-y-1/2 whitespace-nowrap pl-4 text-[13px] text-muted">{showPrice(v)}</span></span>)}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden><path d={pts.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.price)}`).join("")} fill="none" stroke="var(--c-text)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
            {pick !== undefined && <span aria-hidden className="absolute inset-y-0 w-px bg-text/30" style={{ left: `${x(pick)}%` }} />}
            <span aria-hidden className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text bg-yellow ring-2 ring-surface" style={{ left: `${x(pick ?? last)}%`, top: `${y(shown.price)}%` }} />
          </div>
        </div>
      )}
      <details className="text-[15px]">
        <summary className="w-fit py-1 font-semibold underline underline-offset-4">Every round</summary>
        <div className="mt-2 max-h-72 overflow-auto"><table className="num w-full min-w-[440px] text-left text-sm">
          <thead className="text-muted"><tr>{["Round", "Price after", `${money} put in`, `${symbol} sold`, "People"].map((h, i) => <th key={h} className={`py-1.5 font-semibold ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{[...pts].reverse().map((p) => <tr key={p.n} className="border-t border-line/60"><th scope="row" className="py-1.5 font-semibold">{name(p.n)}</th><td className="text-right">{showPrice(p.price)}</td><td className="text-right">{fmt(p.r.money, 6, 2)}</td><td className="text-right">{fmt(p.r.tokens, 6, 2)}</td><td className="text-right">{p.r.traders}</td></tr>)}</tbody>
        </table></div>
      </details>
    </figure>
  );
}
