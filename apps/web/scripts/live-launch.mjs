// Launches a token on the real contract, sells it to three test wallets, trades one round and checks every number.
//   node scripts/live-launch.mjs     BNB testnet, real decryption, about 12 minutes because a launch lasts at least 5.
//                                    Writes docs/hackathon/TESTNET_EVIDENCE_LAUNCH.md
import { readFileSync } from "node:fs";
import { toHex } from "viem";
import { D, actor, check, event, evidence, fund, moved, openPublic, pub, read, refused, say, stops, usd, wait } from "./actors.mjs";

if (!D.launch) throw new Error("Deploy the launchpad first: node scripts/deploy.mjs extras");
const [alice, bob, verifier, stranger] = ["alice", "bob", "verifier", "stranger"].map(actor), L = (fn, ...args) => read(D.launch, "launch", fn, args);
await fund([[alice, "0.0008"], [bob, "0.0006"], [verifier, "0.0007"], [stranger, "0.0003"]]);
const now = async () => Number((await pub.getBlock()).timestamp), until = async (t, what) => { for (let s; (s = t + 4 - (await now())) > 0; ) { say(`${what} in ${s}s`); await wait(Math.min(45, s) * 1000); } };
const order = (who, label, id, money, tokens, hasty = false) => who.send(label, D.launch, "launch", "order", async () => { const [m, t, p] = await who.enc(D.launch, usd(money), usd(tokens)); return [id, m, t, p, hasty]; });
/** What a receipt says the launchpad paid to `who`, decrypted by them. A rerun reads the same receipt. */
const paid = async (rc, who, token, contract) => { let sum = 0n; for (const l of rc.logs) if (l.address.toLowerCase() === token.toLowerCase() && l.topics[2]?.toLowerCase().endsWith(who.address.slice(2).toLowerCase())) sum += await who.dec(moved({ logs: [l] }, token, D.launch), contract); return sum; };
const shares = (v, all, out) => (all ? (v * ((out << 64n) / all)) >> 64n : 0n);

// 1. Alice launches a token. Three wallets put in amounts that only they can read.
const picture = toHex(readFileSync(new URL("../tests/fixtures/coin.webp", import.meta.url)));
const made = await alice.send("launch a token", D.launch, "launch", "launch", [{ name: "Sleepy Cat", symbol: "NAP", picture, money: D.cUSDC, supply: usd(1_000_000), share: 200, minBuyers: 3, length: 300 }]);
const { id, token } = event(made, "launch", "Launched"), ends = (await L("round", id, 0)).endsAt, hold = async (who) => who.dec(await read(token, "coin", "confidentialBalanceOf", [who.address]), D.pay);
for (const who of [alice, bob, verifier]) if (!(await read(D.cUSDC, "token", "isOperator", [who.address, D.launch]))) await who.send("allow the launchpad", D.cUSDC, "token", "setOperator", [D.launch, (await now()) + 30 * 86400]);
await order(alice, "put 10 into the launch", id, 10, 0);
await order(bob, "put 20 into the launch", id, 20, 0);
await order(verifier, "put 30 into the launch", id, 30, 0);
const bobs = (await L("orderOf", id, 0, bob.address)).money;
await check("Bob reads his own order", () => bob.dec(bobs, D.pay), usd(20));
await refused("Alice, who created the token, can't read Bob's order", () => alice.dec(bobs, D.pay, 1));
const OPENING = 1, collecting = Number((await L("coin", id)).round) === 0;
if (collecting) await refused("Nor can Bob read the total before the end", async () => bob.dec((await L("round", id, 0)).moneyIn, D.launch, 1));

// 2. The time is up. Only the total is opened, and everyone gets the same price.
if (collecting) await until(Number(ends), "the launch ends");
await bob.send("close the launch", D.launch, "launch", "close", [id]);
const first = await L("round", id, 0), total = await openPublic(bob, [first.moneyIn]);
const opening = await bob.send("settle the launch and pay everyone", D.launch, "launch", "settle", [id, total.values[0], 0n, total.proof, [alice.address, bob.address, verifier.address]]);
await check("The opened total", () => total.values[0], usd(60));
const sold = (await L("round", id, 0)).tokensOut;
await check("Half of what Alice didn't keep is sold", () => sold, usd(490_000));
await check("Bob got a third of it", () => paid(opening, bob, token, D.pay), shares(usd(20), usd(60), sold));
await check("The verifier got half", () => paid(opening, verifier, token, D.pay), shares(usd(30), usd(60), sold));
await check("Alice got a sixth, and the 2% everyone was shown", () => paid(opening, alice, token, D.pay), shares(usd(10), usd(60), sold) + usd(20_000));

// 3. One round of trading. Bob sells, the other two buy, all at one price.
await order(bob, "sell 50,000 in round 1", id, 0, 50_000);
await order(alice, "buy for 5 in round 1", id, 5, 0);
await order(verifier, "buy for 1 in round 1", id, 1, 0);
const his = await L("orderOf", id, 1, bob.address), hers = await L("orderOf", id, 1, verifier.address);
await check("A seller and a buyer look the same: both sides of both orders are encrypted", () => [his.money, his.tokens, hers.money, hers.tokens].every((h) => BigInt(h) !== 0n), true);
await refused("The verifier can't tell what Bob sold", () => verifier.dec(his.tokens, D.pay, 1));
const pool = await L("coin", id);
if (Number(pool.round) === 1) await until(Number((await L("round", id, 1)).endsAt), "the round ends");
await verifier.send("close round 1", D.launch, "launch", "close", [id]);
const open = await L("round", id, 1), sums = await openPublic(verifier, [open.moneyIn, open.tokensIn]);
if ((await L("round", id, 1)).stage === OPENING) await stops("A made-up total is refused", bob, D.launch, "launch", "settle", [id, sums.values[0] + 1n, sums.values[1], sums.proof, []], (r) => r.startsWith("KMS"));
const second = await verifier.send("settle round 1 and pay everyone", D.launch, "launch", "settle", [id, ...sums.values, sums.proof, [verifier.address, bob.address, alice.address]]);
await check("The round's totals", () => String(sums.values), String([usd(6), usd(50_000)]));
const r = await L("round", id, 1), C = usd(60) + usd(6) - usd(0.06), T = usd(490_000) + usd(50_000), gross = (usd(50_000) * C) / T;
await check("The sellers' money follows from the pool and the totals", () => r.moneyOut, gross - gross / 100n);
await check("And so do the buyers' tokens", () => r.tokensOut, ((usd(6) - usd(0.06)) * T) / C);
await check("Bob got the money for his tokens", () => paid(second, bob, D.cUSDC, D.cUSDC), shares(usd(50_000), usd(50_000), r.moneyOut));
await check("Alice got five sixths of what was bought", () => paid(second, alice, token, D.pay), shares(usd(5), usd(6), r.tokensOut));
await check("The verifier got the other sixth", () => paid(second, verifier, token, D.pay), shares(usd(1), usd(6), r.tokensOut));
await check("The 1% fees went to Alice, who created the token", () => paid(second, alice, D.cUSDC, D.cUSDC), usd(0.06) + gross / 100n);

// 4. Launched tokens move like any confidential token, and a wallet that never held money can sell.
await alice.send("send 1,000 to the stranger", token, "coin", "confidentialTransfer", async () => { const [h, p] = await alice.enc(token, usd(1_000)); return [stranger.address, h, p]; });
await check("The stranger has them", () => hold(stranger), usd(1_000));
await refused("Bob can't see the stranger's balance", async () => bob.dec(await read(token, "coin", "confidentialBalanceOf", [stranger.address]), D.pay, 1));
if (!(await read(D.cUSDC, "token", "isOperator", [stranger.address, D.launch]))) await stranger.send("allow the launchpad", D.cUSDC, "token", "setOperator", [D.launch, (await now()) + 30 * 86400]);
await order(stranger, "sell 400 in round 2", id, 0, 400);
await refused("Nobody can read a round's total while it collects", async () => stranger.dec((await L("round", id, 2)).tokensIn, D.launch, 1));
await check("They left the stranger's balance", () => hold(stranger), usd(600));
await stops("One trader alone can't end a round they didn't agree to show", stranger, D.launch, "launch", "close", [id], "WrongState");
await stranger.send("take the order back", D.launch, "launch", "takeBack", [id]);
await check("The stranger has everything again", () => hold(stranger), usd(1_000));
process.exit(evidence("TESTNET_EVIDENCE_LAUNCH.md", "launchpad", "live-launch.mjs") ? 1 : 0);
