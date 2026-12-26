"use client";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, ChevronDown, CircleAlert, ExternalLink, Info, LoaderCircle, Lock } from "lucide-react";
import { txUrl } from "@/lib/config";
import type { FlowState } from "@/lib/flow";
import { cx } from "@/lib/cx";
import { fmt, usd } from "@/lib/format";
import { usePrivacy } from "./Privacy";
import { Token, TokenIcon } from "./Token";

export { cx };

export function Card({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-card border border-line/60 bg-surface p-5 text-text sm:p-6", className)}>
      {(title || aside) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold tracking-tight">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

const KIND = {
  primary: "bg-primary text-on-primary hover:bg-primary/85 font-bold",
  secondary: "border border-line bg-surface hover:border-text font-semibold",
  quiet: "text-muted hover:text-text font-semibold",
};
export function Button({ kind = "primary", busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KIND; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] transition-[background-color,border-color,color,scale] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50", KIND[kind], className)}>
      {busy && <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />}{children}
    </button>
  );
}

const input = "min-h-12 w-full min-w-0 rounded-full border border-line bg-raised px-5 text-[15px] placeholder:text-muted aria-invalid:border-bad";
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: string; children: (p: { id: string; className: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="pl-1 text-sm font-semibold">{label}</label>
      {children({ id, className: input, "aria-invalid": error ? true : undefined, "aria-describedby": hint || error ? `${id}-h` : undefined })}
      {(error || hint) && <p id={`${id}-h`} className={cx("pl-1 text-[13px]", error ? "font-semibold text-bad" : "text-muted")}>{error ?? hint}</p>}
    </div>
  );
}
export function TextField({ label, value, onChange, hint, error, placeholder, type = "text" }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; error?: string; placeholder?: string; type?: string }) {
  return <Field label={label} hint={hint} error={error}>{(p) => <input {...p} type={type} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export function AmountField({ label, value, onChange, unit, max, hint, error, decimals = 6 }: { label: ReactNode; value: string; onChange: (v: string) => void; unit: string; max?: bigint; hint?: ReactNode; error?: string; decimals?: number }) {
  return (
    <Field label={label} hint={hint} error={error}>{(p) => (
      <div className="relative">
        <input {...p} className={cx(p.className, "num pr-40 text-lg font-semibold")} inputMode="decimal" autoComplete="off" placeholder="0.00" value={value} onChange={(e) => onChange(e.target.value)} />
        <div className="absolute inset-y-0 right-5 flex items-center gap-2 text-sm">
          {max !== undefined && max > 0n && <button type="button" className="min-h-10 px-1 font-bold text-text underline underline-offset-4" onClick={() => onChange(plain(max, decimals))}>Max</button>}
          <span className="text-muted"><Token symbol={unit} /></span>
        </div>
      </div>
    )}</Field>
  );
}
const plain = (v: bigint, d: number) => { const s = v.toString().padStart(d + 1, "0"); return `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, ""); };
/** `token` puts that token's logo inside the box, since a native list can only hold text. */
export function SelectField({ label, value, onChange, options, hint, token }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; hint?: ReactNode; token?: string }) {
  return <Field label={label} hint={hint}>{(p) => <div className="relative">{token && <TokenIcon symbol={token} size={24} className="pointer-events-none absolute! inset-y-0 left-4 my-auto" />}<select {...p} className={cx(p.className, "appearance-none pr-12", token && "pl-13")} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><ChevronDown size={18} className="pointer-events-none absolute inset-y-0 right-5 my-auto text-muted" aria-hidden /></div>}</Field>;
}
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-[24px] bg-raised p-1">
      {items.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-10 flex-1 whitespace-nowrap rounded-full px-4 text-[15px]", v === value ? "bg-primary font-bold text-on-primary" : "font-semibold text-muted hover:text-text")}>{l}</button>)}
    </div>
  );
}

/** An encrypted number. Asterisks until the owner reveals it, never a made-up value. */
export function Private({ value, as = "amount", unit, loading, className }: { value?: bigint; as?: "amount" | "usd"; unit?: string; loading?: boolean; className?: string }) {
  const { visible } = usePrivacy();
  if (value !== undefined) return <span className={cx("num", className)}>{as === "usd" ? usd(value) : fmt(value, 6, 4)}{unit && <span className="text-muted"> <Token symbol={unit} /></span>}</span>;
  return <span className={cx("inline-flex items-center gap-[0.3em] text-gold", visible && loading !== false && "working", className)}><Lock size="0.72em" aria-hidden /><span aria-hidden className="stars" /><span className="sr-only">{visible ? "Decrypting" : "Encrypted"}</span>{unit && <span className="ml-1 text-muted"><Token symbol={unit} /></span>}</span>;
}

export function Badge({ tone = "muted", children }: { tone?: "ok" | "gold" | "bad" | "muted"; children: ReactNode }) {
  const t = { ok: "border-ok/40 text-ok", gold: "border-gold/40 text-gold", bad: "border-bad/40 text-bad", muted: "border-line text-muted" }[tone];
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-[13px] font-semibold", t)}>{children}</span>;
}
export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={cx("flex gap-3 rounded-lg p-4 text-sm", tone === "warn" ? "border border-gold/50 text-text" : "bg-text/[0.04] text-muted")}>{tone === "warn" ? <CircleAlert size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden /> : <Info size={16} className="mt-0.5 shrink-0" aria-hidden />}<div className="min-w-0">{children}</div></div>;
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="grid justify-items-start gap-2 py-4"><p className="text-lg font-bold">{title}</p>{children && <p className="max-w-prose text-sm text-muted">{children}</p>}{action}</div>;
}
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="grid gap-3" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="working h-10 rounded-lg bg-raised" />)}</div>;
}
export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-[15px]"><span className="text-muted">{label}</span><span className="font-bold">{children}</span></div>;
}

/** Progress for one action: current step, real transaction links, and what actually settled. */
export function Status({ state }: { state: FlowState }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {state.status !== "idle" && (
        <div className={cx("grid gap-2 rounded-lg border bg-raised p-4 text-sm", state.status === "error" ? "border-bad/50" : state.status === "empty" ? "border-gold/50" : state.status === "done" ? "border-ok/40" : "border-line")}>
          <p className="flex items-start gap-2">
            {state.status === "working" && <LoaderCircle size={16} className="mt-0.5 shrink-0 text-gold motion-safe:animate-spin" aria-hidden />}
            {state.status === "done" && <Check size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden />}
            {(state.status === "error" || state.status === "empty") && <CircleAlert size={16} className={cx("mt-0.5 shrink-0", state.status === "error" ? "text-bad" : "text-gold")} aria-hidden />}
            <span className="min-w-0">{state.status === "working" ? state.stage : state.note}</span>
          </p>
          {state.links.length > 0 && <ul className="grid gap-1 pl-6">{state.links.map((l) => <li key={l.hash}><a className="inline-flex items-center gap-1 text-muted underline underline-offset-2 hover:text-text" href={txUrl(l.hash)} target="_blank" rel="noreferrer">{l.label}<ExternalLink size={12} aria-hidden /><span className="sr-only">(BscScan, opens in a new tab)</span></a></li>)}</ul>}
        </div>
      )}
    </div>
  );
}
