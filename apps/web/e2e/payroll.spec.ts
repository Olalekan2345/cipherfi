import { expect, test, type Page } from "@playwright/test";
import { getAddress, type Address, type Hex } from "viem";
import { payrollAbi } from "../src/generated/abis";
import { RPC, at, card, enter, person, read, warm } from "./fork";
// A payroll from an empty page to a bonus, through the real screens and with real encryption proofs. A fork can't
// decrypt, so the amounts themselves are covered by the contract tests and by scripts/live-payroll.mjs on the live chain.
test.skip(!RPC, "needs a local fork");
test.setTimeout(900_000);
const slow = { timeout: 170_000 }, shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/payroll-${name}.png`, fullPage: true });
type Plan = { run: number; every: number; open: boolean; nextAt: number };
const payments = async (id: bigint, who: Address) => (await read(at.payroll, payrollAbi, "paymentsOf", [id, who])) as { run: number; due: Hex; paid: Hex }[];

test("an admin builds a payroll four ways, pays it, and staff see their pay", async ({ browser }) => {
  const errors: string[] = [], ann = person(), ben = person(), typed = Array.from({ length: 13 }, () => person().address);
  const [a, b] = [await enter(browser, ann, errors), await enter(browser, ben, errors, 390)];
  for (const p of [a, b]) await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const who = card(a, "Who gets paid"), rows = who.getByRole("listitem");

  await test.step("an Excel file fills the list", async () => {
    await a.goto("/payroll");
    await shot(a, "1-empty");
    await who.getByLabel("Payroll file").setInputFiles("tests/fixtures/payroll.xlsx");
    await expect(who.getByText("3 people read from payroll.xlsx")).toBeVisible();
    await expect(who.getByLabel("Name, row 1")).toHaveValue("Ann O'Neil & Co");
    await expect(who.getByLabel("Pay in cUSDC, row 2")).toHaveValue("0.3");
    await expect(who.getByText("3,300.55 cUSDC")).toBeVisible();
    for (const k of [1, 3]) await who.getByLabel(`Pay in cUSDC, row ${k}`).fill("2");
    await shot(a, "2-file");
  });
  await test.step("pasted lines join it", async () => {
    await who.getByRole("button", { name: "Paste" }).click();
    await who.getByRole("textbox", { name: /Copy the cells/ }).fill([...typed.map((w, i) => `Person ${i + 1}, ${w}, ${i + 1}.50`), `Broken, ${typed[0].slice(0, -1)}`].join("\n"));
    await who.getByRole("button", { name: "Add these people" }).click();
    await expect(rows).toHaveCount(16);
  });
  await test.step("Ben signs the invite on his phone and Ann gets his wallet from the reply", async () => {
    await who.getByRole("button", { name: "Invite by link" }).click();
    await who.getByRole("button", { name: "Copy invite link" }).click();
    const invite = await a.evaluate(() => navigator.clipboard.readText());
    expect(invite).toContain(`/payroll#for=${getAddress(ann.address)}`);
    await shot(a, "3-invite");
    await b.goto(new URL(invite).pathname + new URL(invite).hash);
    await b.getByLabel("Your name").fill("Ben Test");
    await shot(b, "4-join-phone");
    await b.getByRole("button", { name: "Sign and make my reply" }).click();
    await b.getByRole("button", { name: "Copy my reply" }).click();
    const reply = await b.evaluate(() => navigator.clipboard.readText());
    await who.getByLabel("Replies you got").fill(`Hi Ann ${reply}`);
    await who.getByRole("button", { name: "Check and add" }).click();
    await expect(who.getByText("Signed by this wallet")).toBeVisible();
    await expect(who.getByLabel("Wallet address, row 17")).toHaveValue(getAddress(ben.address));
    await who.getByLabel("Pay in cUSDC, row 17").fill("25");
  });
  const how = card(a, "How you pay"), next = new Date(Date.now() + 40 * 86_400_000); next.setUTCDate(15);
  let id = 0n;
  await test.step("17 people are saved in two groups", async () => {
    await how.getByLabel("Next payday").fill(next.toISOString().slice(0, 10));
    await how.getByLabel("Let my team collect their own pay on payday").check();
    await expect(how.getByText("Your wallet asks 2 times")).toBeVisible();
    await shot(a, "5-ready");
    await how.getByRole("button", { name: "Create payroll" }).click();
    await expect(card(a, "Your team")).toBeVisible({ timeout: 300_000 });
    [id] = (await read(at.payroll, payrollAbi, "payrollsOf", [ann.address])) as bigint[];
    expect((await read(at.payroll, payrollAbi, "listOf", [id])) as Address[]).toHaveLength(17);
    expect(((await read(at.payroll, payrollAbi, "payroll", [id])) as Plan).every).toBe(3);
  });
  const team = card(a, "Your team");
  await test.step("payday, with one different amount and one person left out", async () => {
    await expect(team.getByRole("checkbox", { name: /^Pay / })).toHaveCount(18); // 17 people and the early tick
    await team.getByLabel("Pay Person 13").uncheck();
    await team.getByLabel("Different amount for Ben Test this time").fill("1,030.5");
    await team.getByLabel("Different amount for Ben Test this time").blur();
    await expect(team.getByLabel("Different amount for Ben Test this time")).toHaveValue("1030.5");
    const go = team.getByRole("button", { name: "Pay 16 people" });
    await expect(go).toBeDisabled(); // it isn't payday yet
    await team.getByLabel(/^Pay the 15 .* payday now/).check();
    await shot(a, "6-pay");
    const list = (await read(at.payroll, payrollAbi, "listOf", [id])) as Address[];
    await warm(ann.address, at.payroll, payrollAbi, "pay", [id, 1, true, list.filter((w) => w !== ben.address && w !== typed[12])]);
    await go.click();
    await expect(team.getByText("Done. The list shows who was paid")).toBeVisible({ timeout: 300_000 });
    expect(((await read(at.payroll, payrollAbi, "payroll", [id])) as Plan).run).toBe(1);
    expect(await payments(id, ben.address)).toHaveLength(1);
    expect(await payments(id, typed[12])).toHaveLength(0);
    // Ben's one-off amount isn't his usual one.
    expect((await payments(id, ben.address))[0].due).not.toBe(((await read(at.payroll, payrollAbi, "person", [id, ben.address])) as { usual: Hex }).usual);
  });
  await test.step("the person left out can still be paid, in the same run", async () => {
    await expect(team.getByText(/^1 person didn't get the payday/)).toBeVisible(slow);
    await team.getByRole("button", { name: "Pay them that payday" }).click();
    await expect.poll(async () => (await payments(id, typed[12])).map((p) => Number(p.run)), slow).toEqual([1]);
    await expect(team.getByText("Done. The list shows who was paid")).toBeVisible(slow);
    await expect(team.getByText(/^1 person didn't get the payday/)).toBeHidden(slow);
    await shot(a, "7-paid");
  });
  await test.step("a bonus from a sheet goes only to the people ticked", async () => {
    await team.getByRole("button", { name: "Bonus or extra pay" }).click();
    await expect(team.getByRole("button", { name: "Tick who to pay" })).toBeDisabled(); // a bonus starts with nobody
    await team.getByLabel("Tick everyone").check();
    await expect(team.getByRole("button", { name: "Pay 17 people" })).toBeEnabled();
    await team.getByLabel("Tick everyone").uncheck();
    await a.getByLabel("File with amounts for this pay run").setInputFiles({ name: "bonus.csv", mimeType: "text/csv", buffer: Buffer.from(`Wallet,Bonus\n${ben.address},"1.25"\n${ann.address},9\n`) });
    await expect(team.getByText("1 person filled in from bonus.csv. 1 wallet in it isn't on this payroll.")).toBeVisible();
    await shot(a, "7b-bonus");
    await team.getByRole("button", { name: "Pay 1 person" }).click();
    await expect.poll(async () => (await payments(id, ben.address)).length, slow).toBe(2);
    await expect(card(a, "Pay runs").getByText("Pay run 2")).toBeVisible(slow);
  });
  await test.step("Ben sees his pay on his phone, and can't collect before payday", async () => {
    await b.goto("/payroll");
    await expect(b.getByText("Your usual pay")).toBeVisible(slow);
    await expect(b.getByText(/pay run 2$/)).toBeVisible(slow);
    await expect(b.getByRole("button", { name: "Collect my pay" })).toHaveCount(0);
    await shot(b, "8-mine-phone");
  });
  await test.step("Activity keeps each kind in its own group, with its link", async () => {
    await a.goto("/activity");
    const payroll = a.getByRole("region", { name: "Payroll" });
    await payroll.getByRole("button", { name: "Show all 6" }).click(slow);
    await expect(payroll.getByText("Create payroll (1 of 2)", { exact: true })).toBeVisible();
    await a.getByRole("button", { name: /^Encrypted/ }).click();
    await expect(a.getByRole("region", { name: "Payroll" })).toHaveCount(0);
    await a.getByRole("button", { name: /^All/ }).click();
    await a.getByLabel("Search your transactions").fill("pay run 2");
    await expect(a.getByRole("link", { name: /^Pay run 2 of payroll: View on BscScan/ })).toHaveAttribute("href", /^https:\/\/testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/);
    await a.getByLabel("Search your transactions").fill("");
    await shot(a, "9-activity");
  });
  await test.step("the admin's pages fit a phone", async () => {
    await a.setViewportSize({ width: 390, height: 844 });
    for (const [path, seen] of [["/activity", "Your transactions"], ["/payroll", "Your team"]] as const) {
      await a.goto(path);
      await expect(card(a, seen)).toBeVisible(slow);
      expect(await a.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
      await shot(a, `10${path.replace("/", "-")}-phone`);
    }
  });
  expect(errors).toEqual([]);
});
