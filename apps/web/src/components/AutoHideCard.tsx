"use client";
import { useSyncExternalStore } from "react";
import { DEFAULT, readAutoHide, saveAutoHide, watchAutoHide } from "@/lib/autohide";
import { Card, SelectField } from "./ui";

const IDLE: [string, string][] = [["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"], ["60", "1 hour"], ["0", "Never"]];
const AWAY: [string, string][] = [["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"], ["60", "1 hour"], ["0", "Never"]];
export function AutoHideCard() {
  const s = useSyncExternalStore(watchAutoHide, readAutoHide, () => DEFAULT);
  return (
    <Card title="Hide by itself">
      <p className="mb-4 text-sm text-muted">Revealed values disappear when nobody is using the page. Showing them again needs your wallet. While a transaction is running they stay.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="When you do nothing for" value={String(s.idle)} onChange={(v) => saveAutoHide({ ...s, idle: Number(v) })} options={IDLE} />
        <SelectField label="After leaving the tab for" value={String(s.away)} onChange={(v) => saveAutoHide({ ...s, away: Number(v) })} options={AWAY} />
      </div>
    </Card>
  );
}
