"use client";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { fmt } from "@/lib/format";
import type { Finding } from "@/lib/linkage";
import { Button, cx } from "./ui";

type Check = { id: string; symbol: string; found: Finding[]; use: (v: bigint) => void };
/** Advice before a conversion. It never blocks: the person decides. */
export function PrivacyCheck({ checks }: { checks: Check[] }) {
  if (!checks.length) return null;
  const warn = checks.some((c) => c.found.some((f) => f.warn));
  return (
    <section aria-label="Privacy check" className={cx("grid gap-3 rounded-lg border p-4 text-sm", warn ? "border-gold/50" : "border-line")}>
      <p className="flex items-center gap-2 font-bold">{warn ? <ShieldAlert size={17} className="text-gold" aria-hidden /> : <ShieldCheck size={17} className="text-ok" aria-hidden />}Privacy check</p>
      {checks.map((c) => c.found.map((f, i) => (
        <div key={`${c.id}${i}`} className="grid justify-items-start gap-2">
          <p className="text-muted">{checks.length > 1 && <span className="font-semibold text-text">{c.symbol}: </span>}{f.text}</p>
          {f.use !== undefined && <Button kind="secondary" className="min-h-10!" onClick={() => c.use(f.use!)}>Use {fmt(f.use, 6, 6).replace(/\.00$/, "")} {c.symbol} instead</Button>}
        </div>
      )))}
    </section>
  );
}
