"use client";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, CircleAlert, ExternalLink, Info, LoaderCircle, Lock } from "lucide-react";
import { txUrl } from "@/lib/config";
import type { FlowState } from "@/lib/flow";
import { fmt, usd } from "@/lib/format";
import { usePrivacy } from "./Privacy";

export const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export function Card({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-card border border-line bg-surface p-5", className)}>
      {(title || aside) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

const KIND = {
  primary: "bg-primary text-on-primary hover:bg-primary/85 font-semibold",
  secondary: "border border-line bg-raised hover:border-muted font-medium",
  quiet: "text-muted hover:text-text font-medium",
};
export function Button({ kind = "primary", busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KIND; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50", KIND[kind], className)}>
      {busy && <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />}{children}
    </button>
  );
}

const input = "min-h-11 w-full min-w-0 rounded-lg border border-line bg-bg px-3 text-sm placeholder:text-muted/70 aria-invalid:border-bad";
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (p: { id: string; className: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, className: input, "aria-invalid": error ? true : undefined, "aria-describedby": hint || error ? `${id}-h` : undefined })}
      {(error || hint) && <p id={`${id}-h`} className={cx("text-xs", error ? "text-bad" : "text-muted")}>{error ?? hint}</p>}
    </div>
  );
}
export function TextField({ label, value, onChange, hint, error, placeholder, type = "text" }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; error?: string; placeholder?: string; type?: string }) {
  return <Field label={label} hint={hint} error={error}>{(p) => <input {...p} type={type} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export function AmountField({ label, value, onChange, unit, max, hint, error, decimals = 6 }: { label: string; value: string; onChange: (v: string) => void; unit: string; max?: bigint; hint?: ReactNode; error?: string; decimals?: number }) {
  return (
    <Field label={label} hint={hint} error={error}>{(p) => (
      <div className="relative">
        <input {...p} className={cx(p.className, "num pr-32 text-base")} inputMode="decimal" autoComplete="off" placeholder="0.00" value={value} onChange={(e) => onChange(e.target.value)} />
        <div className="absolute inset-y-0 right-3 flex items-center gap-2 text-sm">
          {max !== undefined && max > 0n && <button type="button" className="min-h-10 px-1 font-semibold text-primary hover:underline" onClick={() => onChange(plain(max, decimals))}>Max</button>}
          <span className="text-muted">{unit}</span>
        </div>
      </div>
    )}</Field>
  );
}
const plain = (v: bigint, d: number) => { const s = v.toString().padStart(d + 1, "0"); return `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, ""); };
export function SelectField({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; hint?: ReactNode }) {
  return <Field label={label} hint={hint}>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>;
}
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-lg border border-line bg-bg p-1">
      {items.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-10 flex-1 whitespace-nowrap rounded-md px-3 text-sm font-medium", v === value ? "bg-raised text-text" : "text-muted hover:text-text")}>{l}</button>)}
    </div>
  );
}

/** An encrypted number. Shows a lock until the owner reveals it, never a made-up value. */
export function Private({ value, as = "amount", unit, loading, className }: { value?: bigint; as?: "amount" | "usd"; unit?: string; loading?: boolean; className?: string }) {
  const { visible } = usePrivacy();
  if (value !== undefined) return <span className={cx("num", className)}>{as === "usd" ? usd(value) : fmt(value, 6, 4)}{unit && <span className="text-muted"> {unit}</span>}</span>;
  return <span className={cx("inline-flex items-center gap-1.5 text-gold", className)}><Lock size="0.8em" aria-hidden /><span className={cx("font-medium", visible && loading !== false && "working")}>{visible ? "Decrypting" : "Encrypted"}</span></span>;
}

export function Badge({ tone = "muted", children }: { tone?: "ok" | "gold" | "bad" | "muted"; children: ReactNode }) {
  const t = { ok: "border-ok/40 text-ok", gold: "border-gold/40 text-gold", bad: "border-bad/40 text-bad", muted: "border-line text-muted" }[tone];
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium", t)}>{children}</span>;
}
export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={cx("flex gap-2 rounded-lg border p-3 text-sm", tone === "warn" ? "border-gold/40 text-text" : "border-line text-muted")}>{tone === "warn" ? <CircleAlert size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden /> : <Info size={16} className="mt-0.5 shrink-0" aria-hidden />}<div className="min-w-0">{children}</div></div>;
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="grid justify-items-start gap-2 py-4"><p className="font-medium">{title}</p>{children && <p className="max-w-prose text-sm text-muted">{children}</p>}{action}</div>;
}
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="grid gap-3" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="working h-10 rounded-lg bg-raised" />)}</div>;
}
export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"><span className="text-muted">{label}</span><span className="font-medium">{children}</span></div>;
}

/** Progress for one action: current step, real transaction links, and what actually settled. */
export function Status({ state }: { state: FlowState }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {state.status !== "idle" && (
        <div className={cx("grid gap-2 rounded-lg border bg-bg p-3 text-sm", state.status === "error" ? "border-bad/50" : state.status === "empty" ? "border-gold/50" : state.status === "done" ? "border-ok/40" : "border-line")}>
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
