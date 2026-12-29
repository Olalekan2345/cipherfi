import { expect, test, type Browser, type Page } from "@playwright/test";
import { decodeFunctionResult, encodeFunctionData, toHex, type Abi, type Address, type Hex } from "viem";
import { erc20Abi, faucetAbi, loansAbi, saleAbi, tokenAbi, treasuryAbi } from "../src/generated/abis";
import D from "../src/generated/deployment.json" with { type: "json" };
import { RPC, node, person, wallet, type Person } from "./fork";
// Loans, team treasury, sales and view access through the real screens, with real encryption proofs. A fork can't
// decrypt, so what the numbers do is covered by the contract tests and here only what the chain shows.
test.skip(!RPC, "needs a local fork");
test.setTimeout(900_000);
const at = D as unknown as Record<string, Address>, ONE = 10n ** 18n, slow = { timeout: 170_000 };

const read = async (to: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[]) => {
  const r = await node("eth_call", [{ to, data: encodeFunctionData({ abi, functionName, args } as never) }, "latest"]);
  return decodeFunctionResult({ abi, functionName, data: r.result as Hex } as never) as never;
};
const send = async (from: Address, to: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[]) => {
  const r = await node("eth_sendTransaction", [{ from, to, data: encodeFunctionData({ abi, functionName, args } as never), gas: toHex(8_000_000) }]);
  expect(r.error, functionName).toBeUndefined();
  await expect.poll(async () => (await node("eth_getTransactionReceipt", [r.result])).result?.status, { timeout: 30_000 }).toBe("0x1");
};
async function enter(browser: Browser, who: Person, errors: string[], width = 1440) {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await wallet(page, who);
  // Test money, encrypted. The screens for this have their own test.
  await send(who.address, at.faucet, faucetAbi, "claim", []);
  for (const [open, sealed, amount] of [[at.USDC, at.cUSDC, 500_000_000n], [at.tBNB, at.cBNB, 2n * ONE]] as const) {
    await send(who.address, open, erc20Abi, "approve", [sealed, amount]);
    await send(who.address, sealed, tokenAbi, "wrap", [who.address, amount]);
  }
  await page.goto("/overview");
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Browser wallet" }).click();
  await expect(page.getByRole("banner").locator("summary")).toBeVisible();
  return page;
}
const card = (page: Page, title: string) => page.locator("main section", { has: page.getByRole("heading", { level: 2, name: title, exact: true }) });
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/extras-${name}.png`, fullPage: true });

test("two people lend, share a treasury, run a sale and share their numbers", async ({ browser }) => {
  const errors: string[] = [], ann = person(), ben = person();
  const [a, b] = [await enter(browser, ann, errors), await enter(browser, ben, errors, 390)];

  await test.step("a loan is offered and accepted with a Passport", async () => {
    await a.goto(`/loans?to=${ben.address}`);
    const form = card(a, "Offer a loan");
    await form.getByLabel("They receive").fill("40");
    await form.getByLabel("They pay back").fill("42");
    await expect(form.getByText("You earn 2.00 cUSDC, or 5.00%.")).toBeVisible();
    await form.getByLabel("Their Passport must say yes to").selectOption({ label: "Outstanding debt of at most $500" });
    await form.getByRole("button", { name: "Offer loan" }).click();
    await expect(form.getByText(/^Confirmed/)).toBeVisible(slow);
    await b.goto("/loans");
    await expect(b.getByText("Waiting for you")).toBeVisible(slow);
    await shot(b, "loans-phone");
    await b.getByRole("button", { name: "Accept with my Passport" }).click();
    await expect(b.locator("main").getByText(/^Confirmed/)).toBeVisible(slow);
    const [id] = await read(at.loans, loansAbi, "loansOf", [ben.address]) as bigint[];
    expect((await read(at.loans, loansAbi, "loan", [id]) as { state: number }).state).toBe(2);
    await expect(a.getByText("Answered, result encrypted")).toBeVisible(slow);
    await shot(a, "loans");
  });

  await test.step("a team pays only once both agree", async () => {
    await a.goto("/team");
    const start = card(a, "Start a team");
    await start.getByLabel("Team name").fill("Studio");
    await start.getByLabel("Member 2").fill(ann.address);
    await expect(start.getByText("That is your own wallet.")).toBeVisible();
    await start.getByLabel("Member 2").fill(ben.address);
    await start.getByRole("button", { name: "Create team" }).click();
    await expect(card(a, "Team money")).toBeVisible(slow);
    await card(a, "Add money").getByLabel("Amount").fill("100");
    await card(a, "Add money").getByRole("button", { name: "Add money" }).click();
    await expect(card(a, "Add money").getByText(/^Confirmed/)).toBeVisible(slow);
    const propose = card(a, "Propose");
    await propose.getByLabel("Who gets paid").fill(ben.address);
    await propose.getByLabel("Amount").fill("25");
    await propose.getByRole("button", { name: "Propose" }).click();
    await expect(propose.getByText("Proposed. Your approval is counted; 1 more needed.")).toBeVisible(slow);
    const [team] = await read(at.treasury, treasuryAbi, "teamsOf", [ben.address]) as bigint[], [id] = await read(at.treasury, treasuryAbi, "proposalsOf", [team]) as bigint[];
    const state = async () => (await read(at.treasury, treasuryAbi, "proposal", [id]) as { state: number }).state;
    expect(await state()).toBe(1);
    await b.goto("/team");
    await expect(b.getByText("1 of 2 approved")).toBeVisible(slow);
    await shot(b, "team-phone");
    await b.getByRole("button", { name: "Approve and pay" }).click();
    await expect(b.getByText(/Approved, and the payment ran/)).toBeVisible(slow);
    expect(await state()).toBe(2);
    await expect(a.getByText("Approved, result encrypted")).toBeVisible(slow);
    await shot(a, "team");
  });

  await test.step("a sale takes a hidden bid and settles for both", async () => {
    await a.goto("/sales");
    const sell = card(a, "Sell something");
    await sell.getByLabel("How much").fill("1");
    await sell.getByLabel("Lowest price you accept (optional)").fill("10");
    await sell.getByLabel("Open for").selectOption({ label: "10 minutes" });
    await sell.getByRole("button", { name: "Start sale" }).click();
    await expect(sell.getByText(/^Confirmed/)).toBeVisible(slow);
    const id = await read(at.sale, saleAbi, "count", []) as bigint;
    await b.goto("/sales");
    const row = b.locator("main li", { hasText: `#${id} ` });
    await row.getByLabel("Your bid for all of it").fill("30");
    await row.getByRole("button", { name: "Place bid" }).click();
    await expect(row.getByText(/^Confirmed/)).toBeVisible(slow);
    await shot(b, "sales-phone");
    await node("evm_increaseTime", [700]); await node("evm_mine", []);
    for (const p of [a, b]) await p.addInitScript(() => { const real = Date.now; Date.now = () => real() + 700_000; });
    await b.reload(); await a.reload();
    await b.getByRole("button", { name: "My sales and bids" }).click();
    await b.getByRole("button", { name: "Get my result" }).click();
    await expect(b.locator("main").getByText(/^Confirmed/)).toBeVisible(slow);
    await a.getByRole("button", { name: "My sales and bids" }).click();
    await a.getByRole("button", { name: "Collect" }).click();
    await expect(a.locator("main").getByText(/^Confirmed/)).toBeVisible(slow);
    expect(await read(at.sale, saleAbi, "sale", [id])).toMatchObject({ collected: true, bidders: 1 });
    expect(await read(at.sale, saleAbi, "bidOf", [id, ben.address])).toMatchObject({ claimed: true });
    await shot(a, "sales");
  });

  await test.step("read access starts, shows up for the other person, and ends", async () => {
    await a.goto("/access");
    const form = card(a, "Share with someone");
    await form.getByLabel("Their wallet address").fill(ben.address);
    await form.getByRole("button", { name: "Share read access" }).click();
    await expect(form.getByText(/^Shared\./)).toBeVisible(slow);
    await expect(a.getByText("Can read", { exact: true })).toBeVisible(slow);
    await shot(a, "access");
    await b.goto(`/access?from=${ann.address}`);
    await expect(b.getByText(/^You can read their balances; collateral, debt and supply; savings goals\./)).toBeVisible(slow);
    await shot(b, "access-phone");
    await node("evm_mine", []); // Zama's list refuses two changes in one block
    await a.getByRole("button", { name: "End access" }).click();
    await expect(a.getByText("No access", { exact: true })).toBeVisible(slow);
    await b.reload();
    await expect(b.getByText(/^This wallet can't read anything of/)).toBeVisible(slow);
  });
  expect(errors).toEqual([]);
});
