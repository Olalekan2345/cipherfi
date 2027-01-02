import { expect, test, type Page } from "@playwright/test";
import type { Hex } from "viem";
import { coinAbi, launchAbi } from "../src/generated/abis";
import { pictureUrl } from "../src/lib/coins";
import { RPC, at, card, enter, node, person, read, send } from "./fork";
// A token from its first picture to its second price, through the real screens and with real encryption proofs. A fork
// can't decrypt, so Zama's check of the opened totals is switched off on the fork only, and the totals are the ones
// typed below. The contract tests and scripts/live-launch.mjs cover the real check.
test.skip(!RPC, "needs a local fork");
test.setTimeout(900_000);
const KMS = "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB", ALWAYS_TRUE = "0x600160005260206000f3";
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/launch-${name}.png`, fullPage: true });
const later = async (s: number) => { await node("evm_increaseTime", [s]); await node("evm_mine", []); };
type Round = { stage: number; traders: number; hasty: number; tokensOut: bigint };
type Coin = { token: Hex; round: number; live: boolean; poolMoney: bigint; poolTokens: bigint };

test("a token is launched, bought by three people, traded and sent", async ({ browser }) => {
  const errors: string[] = [], people = [person(), person(), person()], [ann, ben, cat] = people;
  const a = await enter(browser, ann, errors), b = await enter(browser, ben, errors, 390), c = await enter(browser, cat, errors);
  const L = (fn: string, ...args: unknown[]) => read(at.launch, launchAbi, fn, args);
  const before = Number((await L("count")) as bigint), id = BigInt(before + 1);

  await test.step("Ann launches a token with a picture", async () => {
    await a.goto("/launch");
    await expect(a.getByText("CipherFi doesn't check or endorse them")).toBeVisible();
    await shot(a, "1-list");
    await a.getByRole("button", { name: "Launch a token" }).click();
    const form = card(a, "Launch a token");
    await form.getByLabel("Name").fill("Binance Coin");
    await form.getByLabel("Symbol").fill("bnb");
    await expect(form.getByText("That is the name of a well-known token")).toBeVisible();
    await expect(form.getByRole("button", { name: "Launch BNB" })).toBeDisabled();
    await form.getByLabel("Name").fill("Sleepy Cat");
    await form.getByLabel("Symbol").fill("nap");
    await form.getByLabel("Picture file").setInputFiles("tests/fixtures/coin.png");
    await expect(form.getByRole("button", { name: "Change picture" })).toBeVisible();
    await form.getByLabel("The launch lasts").selectOption("300");
    await form.getByLabel("You keep").selectOption("200");
    await shot(a, "2-form");
    await form.getByRole("button", { name: "Launch NAP" }).click();
    await expect(a.getByRole("heading", { name: "Sleepy Cat" })).toBeVisible({ timeout: 120_000 });
    expect(new URL(a.url()).hash).toBe(`#${id}`);
  });
  const token = ((await L("coin", id)) as Coin).token;
  expect(pictureUrl((await read(token, coinAbi, "picture", [])) as string)).toMatch(/^data:image\/webp/);

  await test.step("three people put in hidden amounts", async () => {
    for (const p of [b, c]) await p.goto(`/launch#${id}`);
    for (const [p, v] of [[a, "10"], [b, "20"], [c, "30"]] as const) {
      const join = card(p, "Join the launch");
      await join.getByLabel("You put in").fill(v);
      await join.getByRole("button", { name: "Put in" }).click();
      await expect(join.getByText("Confirmed")).toBeVisible({ timeout: 240_000 });
    }
    expect(((await L("round", id, 0)) as Round).traders).toBe(3);
    await expect(card(a, "The launch").getByText("3 people taking part. Enough to start.")).toBeVisible({ timeout: 20_000 });
    await shot(a, "3-launching"); await shot(b, "3-phone");
  });
  await test.step("the launch ends at one price for everyone", async () => {
    await later(301);
    await send(cat.address, at.launch, launchAbi, "close", [id]);
    await node("anvil_setCode", [KMS, ALWAYS_TRUE]);
    await expect(card(a, "The launch").getByRole("button", { name: "Open the result" })).toBeVisible({ timeout: 20_000 });
    await send(cat.address, at.launch, launchAbi, "settle", [id, 60_000_000n, 0n, "0x", people.map((p) => p.address)]);
    await expect(card(a, "My orders").getByText("Paid out")).toBeVisible({ timeout: 30_000 });
    await expect(a.getByText("Trading", { exact: true })).toBeVisible();
    await expect(a.getByText("0.0001224").first()).toBeVisible(); // 60 for 490,000
  });
  await test.step("Ben sells and Ann buys in the same round", async () => {
    for (const [p, side, v, people] of [[b, "Sell", "1000", 1], [a, "Buy", "5", 2]] as const) {
      const trade = card(p, "Trade");
      await trade.getByRole("button", { name: side, exact: true }).click();
      await trade.getByLabel(side === "Buy" ? "You pay" : "You sell", { exact: true }).fill(v);
      await expect(trade.getByText("You get about")).toBeVisible();
      await trade.getByLabel(/^Don't wait for 3 people/).check();
      if (p === a) await shot(a, "4-trade");
      await trade.getByRole("button", { name: `${side} NAP` }).click();
      await expect.poll(async () => ((await L("round", id, 1)) as Round).traders, { timeout: 240_000 }).toBe(people);
      await expect(trade.getByRole("button", { name: "Take it back" })).toBeEnabled({ timeout: 90_000 });
    }
    const r = (await L("round", id, 1)) as Round;
    expect([r.traders, r.hasty]).toEqual([2, 2]);
  });
  await test.step("Ann changes her mind, and the round goes on without her", async () => {
    await card(a, "Trade").getByRole("button", { name: "Take it back" }).click();
    await expect(card(a, "Trade").getByText("Everything you had in this round is back")).toBeVisible({ timeout: 120_000 });
    await later(125);
    await send(cat.address, at.launch, launchAbi, "close", [id]);
    await send(cat.address, at.launch, launchAbi, "settle", [id, 0n, 1_000_000_000n, "0x", []]);
    const mine = card(b, "My orders");
    await expect(mine.getByText("Ready to collect")).toBeVisible({ timeout: 30_000 });
    await mine.getByRole("button", { name: "Collect" }).click();
    await expect(mine.getByText("Collected. It is in your balance.")).toBeVisible({ timeout: 120_000 });
    await expect(mine.getByText("Paid out")).toHaveCount(2, { timeout: 20_000 });
    const now = (await L("coin", id)) as Coin;
    expect(now.poolTokens).toBe(491_000_000_000n); expect(now.poolMoney).toBeLessThan(60_000_000n);
  });
  await test.step("the chart shows both prices and can be read with the keyboard", async () => {
    const chart = a.getByRole("img", { name: /^Price after each of 2 rounds/ });
    await expect(chart).toBeVisible({ timeout: 20_000 });
    await chart.focus(); await chart.press("ArrowLeft");
    await expect(a.getByText(/^Launch, /)).toBeVisible();
    await shot(a, "5-trading"); await shot(b, "5-phone");
  });
  await test.step("Ann sends some to Ben", async () => {
    const box = card(a, "Send NAP");
    await box.getByLabel("To").fill(ben.address);
    await box.getByLabel("Amount").fill("5");
    await box.getByRole("button", { name: "Send", exact: true }).click();
    await expect(box.getByText("Confirmed")).toBeVisible({ timeout: 240_000 });
  });
  await test.step("the list and Activity know about it", async () => {
    await a.goto("/launch");
    await a.getByRole("button", { name: "My tokens" }).click();
    await expect(a.getByRole("link", { name: /Sleepy Cat/ })).toBeVisible({ timeout: 20_000 });
    await shot(a, "6-list");
    await a.goto("/activity");
    await expect(a.getByText("Launch token NAP", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(a.getByText("Launchpad").first()).toBeVisible();
  });
  expect(errors).toEqual([]);
});
