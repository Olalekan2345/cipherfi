"use client";
import { useId } from "react";
import { Field, SelectField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { EVERY, dateProblem, dayText, following, toTime } from "@/lib/payday";

export type PlanDraft = { every: number; date: string; open: boolean };
export const planProblem = (p: PlanDraft, now: number) => dateProblem(p.every, p.date, now);
/** What the contract takes. */
export const planArgs = (p: PlanDraft) => [p.every, p.every ? toTime(p.date) : 0, p.every > 0 && p.open] as const;

export function PlanFields({ value: p, onChange }: { value: PlanDraft; onChange: (p: PlanDraft) => void }) {
  const now = useNow(), id = useId(), bad = p.date ? planProblem(p, now) : undefined, t = toTime(p.date);
  return (
    <>
      <SelectField label="How often" value={String(p.every)} onChange={(v) => onChange({ ...p, every: Number(v) })} options={EVERY.map((l, i) => [String(i), l])} />
      {p.every > 0 && (
        <>
          <Field label="Next payday" error={bad} hint={p.date && !bad ? `Then ${dayText(following(t, p.every))}, and so on.` : "At 12:00 UTC."}>{(f) => <input {...f} type="date" value={p.date} onChange={(e) => onChange({ ...p, date: e.target.value })} />}</Field>
          <div className="flex items-start gap-3 rounded-[22px] bg-raised p-4">
            <input id={id} type="checkbox" checked={p.open} onChange={(e) => onChange({ ...p, open: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-ink" aria-describedby={`${id}-h`} />
            <div><label htmlFor={id} className="text-[15px] font-semibold">Let my team collect their own pay on payday</label><p id={`${id}-h`} className="mt-1 text-[13px] text-muted">From payday on, anyone on the list can press one button and get their usual amount from your wallet, even if you are away. They can&apos;t change any amount or get paid twice. It keeps working for up to a year, or until you turn it off.</p></div>
          </div>
        </>
      )}
    </>
  );
}
