import { expect, test, type Page } from "@playwright/test";
import type { Hex } from "viem";
import { duelAbi } from "../src/generated/abis";
import { RPC, at, card, enter, person, read } from "./fork";
// Rock, paper, scissors through the real screens and with real encryption proofs. A fork can't decrypt, so who won is
// covered by the contract tests and by scripts/live-duel.mjs on the live chain.
test.skip(!RPC, "needs a local fork");
test.setTimeout(900_000);
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/duel-${name}.png`, fullPage: true });
type Game = { stage: number; starter: Hex; rival: Hex; stake: bigint; endedAt: number };

test("a friend, the house and nobody at all", async ({ browser }) => {
  const errors: string[] = [], ann = person(), ben = person(), slow = { timeout: 240_000 };
  const a = await enter(browser, ann, errors), b = await enter(browser, ben, errors, 390);
  await a.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const D = (fn: string, ...args: unknown[]) => read(at.duel, duelAbi, fn, args), last = async () => (await D("count")) as bigint, game = async (id: bigint) => (await D("game", id)) as Game;

  await test.step("Ann challenges Ben and sends him the link", async () => {
    await a.goto("/duel");
    const play = card(a, "Your move");
    await shot(a, "1-start");
    await play.getByRole("radio", { name: "Paper" }).click();
    await play.getByRole("button", { name: "A friend" }).click();
    await play.getByLabel("Your friend's wallet").fill(ben.address);
    await play.getByLabel("Each side puts in").fill("101");
    await expect(play.getByText("Up to 100 in one game.")).toBeVisible();
    await play.getByLabel("Each side puts in").fill("5");
    await play.getByRole("button", { name: "Play paper" }).click();
    await expect(play.getByText("Your game is open.")).toBeVisible(slow);
    await play.getByRole("button", { name: "Copy the game's link" }).click();
    await shot(a, "2-open");
  });
  const id = await last(), link = new URL(await a.evaluate(() => navigator.clipboard.readText()));
  expect(link.hash).toBe(`#${id}`);
  expect(await game(id)).toMatchObject({ stage: 1, stake: 5_000_000n });

  await test.step("Ben opens it on his phone and plays", async () => {
    await b.goto(link.pathname + link.hash);
    await expect(b.getByText("Each side puts in 5.00 cUSDC")).toBeVisible({ timeout: 20_000 });
    await b.getByRole("radio", { name: "Rock" }).click();
    await shot(b, "3-phone");
    await b.getByRole("button", { name: "Play rock" }).click();
    await expect.poll(async () => (await game(id)).stage, slow).toBe(2);
    await expect(b.getByText(/^(The game is over|Confirmed)/)).toBeVisible(slow);
    await expect(card(a, "My games").getByText("Result encrypted")).toBeVisible({ timeout: 20_000 });
  });
  await test.step("Ann fills the house and plays it", async () => {
    await a.getByText("Top up the house").click();
    await a.getByLabel("Amount", { exact: true }).fill("20");
    await a.getByRole("button", { name: "Add to the house" }).click();
    await expect.poll(async () => (await a.getByText("Add to the house").count()) > 0 && (await a.locator("details").getByText(/Confirmed\./).count()), slow).toBeGreaterThan(0);
    const play = card(a, "Your move");
    await play.getByRole("button", { name: "The house" }).click();
    await play.getByLabel("Each side puts in").fill("2");
    await play.getByRole("button", { name: "Play paper" }).click();
    await expect.poll(last, slow).toBe(id + 1n);
    const g = await game(id + 1n);
    expect([g.stage, g.rival.toLowerCase()]).toEqual([2, at.duel.toLowerCase()]);
    await expect(play.getByText(/^(The game is over|Confirmed)/)).toBeVisible(slow);
  });
  await test.step("a game for anyone is called off again", async () => {
    const play = card(a, "Your move"), mine = card(a, "My games");
    await play.getByRole("button", { name: "Anyone" }).click();
    await play.getByRole("button", { name: "Play paper" }).click();
    await expect(play.getByText("Your game is open.")).toBeVisible(slow);
    await b.goto("/duel#");
    await expect(card(b, "Waiting for someone").getByRole("button", { name: "Play" })).toBeVisible({ timeout: 20_000 });
    await mine.getByRole("button", { name: "Call it off" }).click();
    await expect(mine.getByText("Called off. Your stake is back in your balance.")).toBeVisible(slow);
    await expect(play.getByText("Your game is open.")).toHaveCount(0);
    expect((await game(id + 2n)).stage).toBe(3);
    await shot(a, "4-games");
  });
  await test.step("Activity files them under Games", async () => {
    await a.goto("/activity");
    await expect(a.getByText("Play the house", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(a.getByText("Games", { exact: true }).first()).toBeVisible();
  });
  expect(errors).toEqual([]);
});
