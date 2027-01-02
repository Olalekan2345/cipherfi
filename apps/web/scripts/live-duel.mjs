// Plays rock, paper, scissors on the real contract: Alice against Bob, then three wallets against the house.
//   node scripts/live-duel.mjs     BNB testnet, real decryption, about 4 minutes. Writes docs/hackathon/TESTNET_EVIDENCE_GAME.md
import { D, actor, check, event, evidence, fund, journal, pub, read, refused, stops, usd } from "./actors.mjs";

if (!D.duel) throw new Error("Deploy the game first: node scripts/deploy.mjs extras");
const [alice, bob, stranger] = ["alice", "bob", "stranger"].map(actor), ROCK = 0n, PAPER = 1n, NOBODY = "0x0000000000000000000000000000000000000000";
await fund([[alice, "0.0006"], [bob, "0.0005"], [stranger, "0.0003"]]);
const until = Number((await pub.getBlock()).timestamp) + 30 * 86400, game = (id) => read(D.duel, "duel", "game", [id]), cash = async (w) => w.dec(await read(D.cUSDC, "token", "confidentialBalanceOf", [w.address]), D.cUSDC);
for (const w of [alice, bob, stranger]) if (!(await read(D.cUSDC, "token", "isOperator", [w.address, D.duel]))) await w.send("allow the game", D.cUSDC, "token", "setOperator", [D.duel, until]);

// 1. Alice challenges Bob with rock. Bob can't see it, and plays paper.
const had = [await cash(alice), await cash(bob)], fresh = !(await read(D.duel, "duel", "gamesOf", [alice.address])).length;
const { id } = event(await alice.send("challenge Bob for 5", D.duel, "duel", "start", async () => [D.cUSDC, usd(5), bob.address, ...(await alice.enc8(D.duel, ROCK))]), "duel", "Started");
if ((await game(id)).stage === 1) {
  await refused("Bob can't read Alice's move before he plays", async () => bob.dec((await game(id)).first, D.pay, 1));
  await stops("Nobody else can take Bob's place", stranger, D.duel, "duel", "play", [id, "0x" + "11".repeat(32), "0x"], "NotAuthorized");
}
await bob.send("play paper", D.duel, "duel", "play", async () => [id, ...(await bob.enc8(D.duel, PAPER))]);
const g = await game(id);
await check("Bob won, and reads it", () => bob.dec(g.outcome, D.pay), 2n);
await check("Alice reads the same", () => alice.dec(g.outcome, D.pay), 2n);
await check("Now both see both moves", async () => String([await bob.dec(g.first, D.pay), await alice.dec(g.second, D.pay)]), String([ROCK, PAPER]));
await refused("The stranger learns nothing", () => stranger.dec(g.outcome, D.pay, 1));
if (fresh) await check("Alice is 5 down and Bob is 5 up", async () => String([(await cash(alice)) - had[0], (await cash(bob)) - had[1]]), String([-usd(5), usd(5)]));

// 2. The house draws its move at random while it is encrypted.
await bob.send("give the house 40", D.duel, "duel", "fund", async () => [D.cUSDC, ...(await bob.enc(D.duel, usd(40)))]);
for (const [n, who] of [[1, alice], [2, bob], [3, stranger]]) {
  const before = await cash(who), again = !!journal[`${who.name}: play the house, game ${n}`], played = event(await who.send(`play the house, game ${n}`, D.duel, "duel", "playHouse", async () => [D.cUSDC, usd(1), ...(await who.enc8(D.duel, BigInt(n % 3)))]), "duel", "Played");
  const h = await game(played.id), [mine, theirs, outcome] = await Promise.all([h.first, h.second, h.outcome].map((x) => who.dec(x, D.pay))), want = (3n + mine - theirs) % 3n;
  await check(`Game ${n} against the house: ${["rock", "paper", "scissors"][mine]} against ${["rock", "paper", "scissors"][theirs]}`, () => outcome, want);
  if (!again) await check("and it paid", async () => (await cash(who)) - before, want === 1n ? usd(1) : want === 2n ? -usd(1) : 0n);
}

// 3. A game nobody joined gives the stake back.
const rest = await cash(stranger), lonely = event(await stranger.send("start a game for anyone", D.duel, "duel", "start", async () => [D.cUSDC, usd(2), NOBODY, ...(await stranger.enc8(D.duel, ROCK))]), "duel", "Started");
await stranger.send("call it off", D.duel, "duel", "callOff", [lonely.id]);
await check("The stake is back", async () => (await cash(stranger)) - rest, 0n);
process.exit(evidence("TESTNET_EVIDENCE_GAME.md", "rock, paper, scissors", "live-duel.mjs") ? 1 : 0);
