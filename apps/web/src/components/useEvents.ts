"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { deployed } from "@/lib/contracts";
import { add, keep, older, recent, seen, todo, type Found } from "@/lib/history";
import { eventNodes } from "@/lib/nodes";

const AGAIN = 20_000, GIVE_UP = 3, MOST = 200, PACE = 1_100;
/** Stretches of blocks in about a day. */
const DAY = 38;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** reading: still going back. paused: there is more to read. full: the node wants a break. done: read to the first block. */
export type Look = { found: Found[]; state: "reading" | "paused" | "full" | "done" };

/**
 * Public events that name this wallet, newest first. Recent ones come from the app's own node. Where that one has
 * forgotten, a second node fills in about a day on each visit, and another day whenever `further` is called.
 */
export function useEvents(me?: Address) {
  const [look, setLook] = useState<Look & { me?: Address }>({ found: [], state: "reading" });
  const allowed = useRef(DAY), wake = useRef<() => void>(undefined);

  useEffect(() => {
    if (!me || !deployed) return;
    let on = true, timer: ReturnType<typeof setTimeout> | undefined, s = seen(me);
    allowed.current = DAY;
    const show = (state: Look["state"]) => { if (on) setLook({ me, found: s.list, state }); };
    const round = async (): Promise<Look["state"]> => {
      const head = Number(await eventNodes.now.getBlockNumber()), newest = todo(s, head)[0];
      let gone = 0, current = false;
      for (const n of todo(s, head).slice(0, MOST)) {
        if (!on || gone === GIVE_UP) break;
        try { s = add(s, await recent(eventNodes.now, me, n, head), n, head); keep(me, s); gone = 0; if (n === newest) current = true; } catch { gone++; }
      }
      for (const n of todo(s, head).filter((n) => n !== newest || !current)) {
        if (!on) break;
        if (allowed.current <= 0) return "paused";
        show("reading");
        for (let tries = 1; ; tries++) {
          const t = Date.now();
          const ok = await older(eventNodes.old, me, n, head).then((f) => { s = add(s, f, n, head); keep(me, s); return true; }, () => false);
          await pause(Math.max(0, PACE - (Date.now() - t)));
          if (ok || !on) break;
          if (tries === 3) return "full";
          await pause(3_000);
        }
        allowed.current--;
      }
      return "done";
    };
    (async () => {
      show("reading");
      while (on) {
        show(await round().catch(() => "full" as const));
        await new Promise<void>((r) => { wake.current = r; timer = setTimeout(r, AGAIN); });
        while (on && document.hidden) await pause(2_000);
      }
    })();
    return () => { on = false; clearTimeout(timer); wake.current?.(); };
  }, [me]);

  const further = useCallback(() => { allowed.current = DAY; setLook((l) => ({ ...l, state: "reading" })); wake.current?.(); }, []);
  return { ...(look.me === me ? look : { found: [], state: "reading" as const }), further };
}
