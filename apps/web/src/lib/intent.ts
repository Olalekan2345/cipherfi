/**
 * Turns a plain sentence into a structured mandate. Runs entirely in the browser: amounts are private,
 * so the sentence is never sent to a server or a language model. The user reviews the result before signing.
 */
export type Intent = { action: 0 | 1 | 2; amount: string; budget?: string; interval: number; days: number; recipient?: string; goal?: number }; // goal: the number shown to this person, not the contract's
export type Parsed = { ok: true; intent: Intent } | { ok: false; missing: string };

const UNIT: Record<string, number> = { minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000 };
const NUM = String.raw`\$?(\d[\d,]*(?:\.\d+)?)`;

export function parseIntent(text: string): Parsed {
  const address = text.match(/0x[0-9a-fA-F]{40}\b/)?.[0];
  const t = text.toLowerCase().replace(/0x[0-9a-f]+/g, " ").replace(/\s+/g, " ");
  const action = /\b(repay|pay (off|down|back))\b/.test(t) ? 0 : /\b(save|deposit|put|move|set aside)\b/.test(t) ? 1 : /\b(pay|send|transfer)\b/.test(t) ? 2 : null;
  if (action === null) return { ok: false, missing: "Say whether to repay, save or pay." };
  if (action === 2 && !address) return { ok: false, missing: "Add the wallet address to pay." };

  const budget = t.match(new RegExp(String.raw`(?:up to|at most|no more than|max(?:imum)?(?: of)?|budget(?: of)?|limit(?: of)?|total(?: of)?) ${NUM}`));
  const goal = t.match(/goal #?(\d+)/);
  const every = t.match(/every (\d+)? ?(minute|hour|day|week|month)s?/);
  const word = t.match(/\b(hourly|daily|weekly|monthly)\b/)?.[1];
  const interval = every ? Number(every[1] ?? 1) * UNIT[every[2]] : word ? { hourly: 3600, daily: 86400, weekly: 604800, monthly: 2592000 }[word]! : null;
  if (!interval) return { ok: false, missing: "Say how often, for example \u201cevery week\u201d." };
  if (interval < 300) return { ok: false, missing: "The shortest interval is 5 minutes." };
  const life = t.match(/for (\d+) (day|week|month)s?/);

  // The amount is the first number left once the numbers with another meaning are gone.
  let rest = t;
  for (const m of [budget, goal, every, life]) if (m) rest = rest.replace(m[0], " ");
  const amount = rest.match(new RegExp(NUM));
  if (!amount) return { ok: false, missing: "Add the amount for each run." };
  return {
    ok: true,
    intent: {
      action, amount: amount[1].replace(/,/g, ""), budget: budget?.[1].replace(/,/g, ""), interval,
      days: life ? (Number(life[1]) * UNIT[life[2]]) / 86400 : 30,
      recipient: action === 2 ? address : undefined, goal: action === 1 && goal ? Number(goal[1]) : undefined,
    },
  };
}
