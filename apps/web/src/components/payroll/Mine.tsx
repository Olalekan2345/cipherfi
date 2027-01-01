"use client";
import { useState } from "react";
import type { Address, Hex } from "viem";
import { useSignMessage } from "wagmi";
import { payrollAbi } from "@/generated/abis";
import { CopyButton } from "@/components/CopyButton";
import { usePrivacy, useSecrets } from "@/components/Privacy";
import { Badge, Button, Card, Empty, Note, Private, Row, Skeleton, Status, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { D, assetByToken } from "@/lib/contracts";
import { explain } from "@/lib/errors";
import { useFlow } from "@/lib/flow";
import { short } from "@/lib/format";
import { cleanName, message, replyLink, today } from "@/lib/joining";
import { EVERY, dayText, payslip, toDate } from "@/lib/payday";
import { download } from "@/lib/statement";
import { BATCH } from "./Setup";
import { usePayroll, useJobs, type Member } from "./usePayroll";

/** What the connected wallet is paid, by everyone who has it on a payroll. */
export function Mine({ me }: { me: Address }) {
  const jobs = useJobs(me);
  if (jobs.isLoading) return <Card title="My pay"><Skeleton /></Card>;
  if (jobs.isError) return <Note tone="warn">Couldn&apos;t load your pay. It retries by itself.</Note>;
  if (!jobs.data?.length) return <Card><Empty title="Nobody pays you through CipherFi yet">When someone adds your wallet to their payroll, your pay and payslips appear here. Only you and they can read the amounts.</Empty></Card>;
  return <div className="grid gap-5">{[...jobs.data].reverse().map((id) => <Job key={String(id)} id={id} me={me} />)}</div>;
}

function Job({ id, me }: { id: bigint; me: Address }) {
  const { plan, members, failed } = usePayroll(id), f = useFlow(), now = useNow(), [all, setAll] = useState(false);
  const mine = members?.find((m) => m.wallet.toLowerCase() === me.toLowerCase()), pays = [...(mine?.pays ?? [])].reverse(), shown = all ? pays : pays.slice(0, 6);
  const { reveal, read } = usePrivacy(), [usual, ...values] = useSecrets([{ handle: mine?.usual, contract: D.pay }, ...shown.flatMap((p) => [{ handle: p.due, contract: D.pay }, { handle: p.paid, contract: D.pay }])]);
  if (failed) return <Note tone="warn">Couldn&apos;t load this payroll. It retries by itself.</Note>;
  if (!plan || !mine) return <Card><Skeleton /></Card>;
  const unit = assetByToken(plan.token)?.symbol ?? "", inRun = mine.pays.at(-1)?.run === plan.run && plan.run > 0;
  const fresh = plan.open && plan.nextAt > 0 && now >= plan.nextAt, late = !fresh && plan.open && plan.dueAt > 0 && now >= plan.dueAt && !inRun && mine.from <= plan.run;
  const collect = () => f.run(async (x) => {
    // Whoever is first pays everyone in the same go, as far as one transaction reaches.
    const others = (members ?? []).filter((m: Member) => m.active && m !== mine).map((m) => m.wallet);
    const who = fresh ? [mine.wallet, ...others].slice(0, BATCH) : [mine.wallet];
    const rc = await x.send("Collect pay from payroll", { address: D.payroll, abi: payrollAbi, functionName: "pay", args: [id, fresh ? plan.run + 1 : plan.run, fresh, who] });
    return x.settle(rc, plan.token, "Nothing moved: the payer's balance was too low. You can try again once they have added money.", "in");
  });
  const slip = async (p: Member["pays"][number]) => {
    if (!(await reveal())) return;
    const [due, paid] = await Promise.all([p.due, p.paid].map((h: Hex) => read(h, D.pay).catch(() => undefined)));
    download(payslip({ name: "", to: me, from: plan.admin, run: p.run, at: p.at, due, paid, unit, id, contract: D.payroll }), `payslip-${toDate(p.at)}.html`, "text/html");
  };
  return (
    <Card title={<>Paid by <span className="num">{short(plan.admin)}</span></>} aside={mine.active ? <Badge tone="ok">On the payroll</Badge> : <Badge>No longer on it</Badge>}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
        <div>
          <p className="text-sm text-muted">Your usual pay</p><p className="mt-1 text-4xl font-extrabold tracking-tight"><Private value={usual.value} loading={usual.loading} unit={unit} /></p>
          <div className="mt-4 divide-y divide-line"><Row label="Schedule">{plan.every ? EVERY[plan.every] : "When they choose"}</Row>{plan.nextAt > 0 && mine.active && <Row label="Next payday">{dayText(plan.nextAt)}</Row>}</div>
          {mine.active && (fresh || late) && <div className="mt-4 grid gap-2"><Button busy={f.busy} onClick={() => void collect()}>Collect my pay</Button><p className="text-[13px] text-muted">It is payday and your payer lets you start it. It costs a little testnet BNB for gas{fresh && (members?.filter((m) => m.active).length ?? 0) > 1 ? ", and pays your teammates too" : ""}.</p></div>}
          <div className="mt-4"><Status state={f.state} /></div>
        </div>
        <div>
          <h3 className="mb-2 text-lg font-bold">Payments</h3>
          {!pays.length ? <Empty title="Nothing paid yet" /> : <ul className="divide-y divide-line">{shown.map((p, i) => {
            const due = values[i * 2]?.value, paid = values[i * 2 + 1]?.value, short_ = due !== undefined && paid !== undefined && paid < due;
            return <li key={p.run} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"><div><p className="text-lg font-bold"><Private value={paid} loading={values[i * 2 + 1]?.loading} unit={unit} /></p><p className="num text-sm text-muted">{dayText(p.at)}, pay run {p.run}</p></div><div className="flex flex-wrap items-center gap-2">{short_ && <Badge tone="gold">Not covered yet</Badge>}<Button kind="secondary" onClick={() => void slip(p)}>Payslip</Button></div></li>;
          })}</ul>}
          {pays.length > shown.length && <Button kind="quiet" className="px-0!" onClick={() => setAll(true)}>Show all {pays.length}</Button>}
        </div>
      </div>
    </Card>
  );
}

/** Opened from an admin's invite link: type a name, sign for free, send the reply back. */
export function JoinCard({ admin, me, onClose }: { admin: Address; me: Address; onClose: () => void }) {
  const { mutateAsync: sign, isPending } = useSignMessage(), [name, setName] = useState(""), [link, setLink] = useState<string>(), [error, setError] = useState<string>();
  const self = admin.toLowerCase() === me.toLowerCase(), clean = cleanName(name);
  const go = async () => {
    setError(undefined);
    const r = { name: clean, wallet: me, admin, day: today() };
    try { setLink(replyLink(window.location.origin, { ...r, sig: await sign({ message: message(r) }) })); } catch (e) { setError(explain(e)); }
  };
  return (
    <Card title="You're invited to a payroll" aside={<Button kind="quiet" onClick={onClose}>Close</Button>}>
      {self ? <Note>This is your own invite link. Send it to the people you want to pay. <CopyButton text={`${window.location.origin}/payroll#for=${admin}`} label="Copy invite link" done="Invite link copied" blocked="Your browser blocked copying." kind="secondary" className="mt-3" /></Note> : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="grid content-start gap-3 text-[15px]"><p><b className="num">{short(admin)}</b> asks which wallet they should pay you at. Check with them that this is their address.</p><p className="text-muted">You sign a short message with this wallet, <b className="num text-text">{short(me)}</b>. It is free, moves nothing and gives nobody access to your money.</p><p className="text-muted">Your reply shows your name next to your wallet, so send it only to them.</p></div>
          {link ? <div className="grid content-start gap-3"><p className="text-lg font-bold">Signed. Send your reply back to them.</p><p className="num break-all rounded-[22px] bg-raised p-4 text-[13px] text-muted">{link.slice(0, 120)}…</p><CopyButton text={link} label="Copy my reply" done="Reply copied" blocked="Your browser blocked copying." /></div>
            : <form className="grid content-start gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}><TextField label="Your name" value={name} onChange={setName} hint="As the person who pays you knows you." /><Button type="submit" busy={isPending} disabled={!clean}>Sign and make my reply</Button>{error && <p role="alert" className="text-sm text-bad">{error}</p>}</form>}
        </div>
      )}
    </Card>
  );
}
