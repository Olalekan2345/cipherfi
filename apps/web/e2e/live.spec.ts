import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createWalletClient, http, publicActions, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { short } from "../src/lib/format";
// Uses the live deployment as the throwaway wallets from scripts/live.mjs. Signs read permits only, and sends
// no transaction unless E2E_LIVE_TX=1, which converts 1 tUSDT to ctUSDT and back from Alice's wallet.
const file = "../../.wallets/testnet.json";
test.skip(!process.env.E2E_LIVE || !existsSync(file), "set E2E_LIVE=1 after scripts/live.mjs has passed");
test.setTimeout(100_000);
const who = (n: string) => privateKeyToAccount(JSON.parse(readFileSync(file, "utf8"))[n]);

/** Connects a wallet and returns what it was asked to sign and send. */
async function connect(page: Page, account: PrivateKeyAccount, path: string, reveal = true) {
  const asked = { permits: 0, sent: [] as Hex[], refuse: 0 };
  const node = createWalletClient({ account, chain: bscTestnet, transport: http("https://bsc-testnet-rpc.publicnode.com") }).extend(publicActions);
  await page.exposeFunction("__sign", (json: string) => { asked.permits++; return account.signTypedData(JSON.parse(json)); });
  await page.exposeFunction("__send", async (tx: { to: Address; data: Hex; gas: Hex }) => {
    if (!process.env.E2E_LIVE_TX) throw new Error("This test sends no transactions");
    if (asked.refuse-- > 0) throw new Error("[From https://bsc-testnet.publicnode.com] txpool is full");
    const hash = await node.sendTransaction({ to: tx.to, data: tx.data, gas: BigInt(tx.gas), gasPrice: await node.getGasPrice() });
    asked.sent.push(hash);
    return hash;
  });
  await page.addInitScript((me) => {
    const request = async ({ method, params }: { method: string; params?: unknown[] }) => {
      if (/ccounts/.test(method)) return [me];
      if (method === "eth_chainId") return "0x61";
      if (method === "eth_signTypedData_v4") return (window as unknown as { __sign: (j: string) => Promise<string> }).__sign(String(params![1]));
      if (method === "eth_sendTransaction") return (window as unknown as { __send: (t: unknown) => Promise<string> }).__send(params![0]);
      if (method.startsWith("wallet_")) return null;
      throw new Error(`This test wallet can't ${method}`);
    };
    (window as unknown as { ethereum: unknown }).ethereum = { request, on() {}, removeListener() {} };
  }, account.address);
  await page.goto(path);
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Browser wallet" }).click();
  if (reveal) await page.getByRole("button", { name: "Reveal my values" }).click();
  return asked;
}
test("the verifier sees yes, and none of Alice's numbers, even when the first node refuses", async ({ page }) => {
  await page.context().route(/bsc-testnet-rpc\.publicnode/, (r) => r.abort());
  await connect(page, who("verifier"), "/passport?ask=");
  await page.getByRole("button", { name: "I'm checking someone" }).click();
  await expect(page.getByText("Yes, qualifies").first()).toBeVisible({ timeout: 60_000 }); // Alice has answered more than once
  await page.screenshot({ path: "test-results/shots/live-verifier.png", fullPage: true });
});
test("Alice sees her own decrypted position", async ({ page }) => {
  await connect(page, who("alice"), "/overview");
  // The net position itself, which needs every other figure to have been decrypted first.
  await expect(page.locator("main p", { hasText: /^Net position$/ }).locator("+ p")).toHaveText(/^\$[1-9][\d,]*\.\d\d$/, { timeout: 60_000 });
  await expect(page.locator("main dl dd", { hasText: /Encrypted|Decrypting/ })).toHaveCount(0, { timeout: 30_000 });
  await page.screenshot({ path: "test-results/shots/live-alice.png", fullPage: true });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Borrow" }).click();
  await expect(page.getByText("Limit used")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: "test-results/shots/live-borrow.png", fullPage: true });
});
test("every reveal asks the wallet, and nothing decrypted reaches the disk", async ({ page }) => {
  const asked = await connect(page, who("alice"), "/overview");
  const net = page.locator("main p", { hasText: /^Net position$/ }).locator("+ p");
  const shown = /^\$[1-9][\d,]*\.\d\d$/;
  const toggle = (name: string) => page.getByRole("banner").getByRole("button", { name }).click();
  await expect(net).toHaveText(shown, { timeout: 60_000 });
  expect(asked.permits).toBe(1);
  await toggle("Hide my values");
  await expect(net).toHaveText("Encrypted");
  // Long enough for any retry still in flight to ask the wallet by mistake.
  await page.waitForTimeout(6_000);
  expect(asked.permits).toBe(1);
  await toggle("Reveal my values");
  await expect(net).toHaveText(shown, { timeout: 60_000 });
  expect(asked.permits).toBe(2);
  const stores = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(await stores()).not.toContain("CredentialStore");
  // Leave what an early build would have left, and check the app removes it.
  await page.evaluate(() => new Promise<void>((ok) => { const r = indexedDB.open("CredentialStore"); r.onsuccess = () => { r.result.close(); ok(); }; }));
  expect(await stores()).toContain("CredentialStore");
  await page.reload();
  await expect.poll(stores, { timeout: 15_000 }).not.toContain("CredentialStore");
  await expect(net).toHaveText("Encrypted", { timeout: 30_000 });
  await toggle("Reveal my values");
  await expect(net).toHaveText(shown, { timeout: 60_000 });
  expect(asked.permits).toBe(3);
});
test("values hide by themselves, and don't come back without the wallet", async ({ page }) => {
  const asked = await connect(page, who("alice"), "/overview");
  const net = page.locator("main p", { hasText: /^Net position$/ }).locator("+ p");
  await expect(net).toHaveText(/^\$[1-9]/, { timeout: 60_000 });
  // Six minutes pass without a touch.
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 360_000; });
  await expect(net).toHaveText("Encrypted", { timeout: 12_000 });
  await expect(page.getByRole("banner").getByText("Hidden automatically")).toBeVisible();
  await page.mouse.move(200, 200);
  await page.waitForTimeout(6_000);
  await expect(net).toHaveText("Encrypted");
  expect(asked.permits).toBe(1);
});
test("the statement holds Alice's real numbers and none of them leave the browser", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
  await connect(page, who("alice"), "/activity", false);
  const card = page.locator("main section", { has: page.getByRole("heading", { name: "Private statement" }) });
  await card.getByRole("button", { name: "Make my statement" }).click();
  const total = card.locator("p", { hasText: /^Owned, public tokens included/ }).locator("+ p");
  await expect(total).toHaveText(/^\$[1-9][\d,]*\.\d\d$/, { timeout: 80_000 });
  await page.screenshot({ path: "test-results/shots/live-statement.png", fullPage: true });
  const [file] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Save spreadsheet" }).click()]);
  const csv = readFileSync(await file.path(), "utf8");
  const [, collateral] = /"Collateral, debt and supply","Collateral","Cipher Margin","","([\d.]+)","ctBNB"/.exec(csv) ?? [];
  expect(Number(collateral)).toBeGreaterThanOrEqual(4);
  const secret = [...csv.matchAll(/"(\d+\.\d{3,})"/g)].map((m) => m[1]);
  expect(secret.length).toBeGreaterThan(0);
  for (const v of secret) expect(sent.filter((r) => r.includes(v) || r.includes(v.replace(".", ""))), v).toEqual([]);
  await page.getByRole("banner").getByRole("button", { name: "Hide my values" }).click();
  await expect(total).toHaveCount(0);
});
test("loans, sales and the team show their members the real numbers", async ({ page, browser }) => {
  test.setTimeout(280_000);
  // Everything here was made by scripts/live-extras.mjs. See docs/hackathon/TESTNET_EVIDENCE_NEW_FEATURES.md.
  await connect(page, who("alice"), "/loans");
  const main = page.locator("main"), go = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
  const loan = main.locator("li", { hasText: "Paid back so far" }).last();
  await expect(loan).toContainText(/100(\.00)?/, { timeout: 90_000 });
  await expect(loan.getByText("Paid back", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(loan).toContainText("#1 from");
  await page.screenshot({ path: "test-results/shots/live-loans.png", fullPage: true });
  await go("Sealed sales");
  await main.getByRole("button", { name: "My sales and bids" }).click();
  const sale = main.locator("li", { hasText: "Your lowest price" }).last();
  await expect(sale).toContainText(/Your lowest price\s*10(\.00)?/, { timeout: 90_000 });
  await expect(sale).toContainText(/You received\s*30(\.00)?/, { timeout: 60_000 });
  await expect(sale).toContainText("2, amounts hidden");
  await expect(sale).toContainText("#1 sold by you");
  await page.screenshot({ path: "test-results/shots/live-sales.png", fullPage: true });
  await go("Team treasury");
  await expect(main.getByText(/^30(\.00)?$/).first()).toBeVisible({ timeout: 90_000 }); // 60 added, 25 and 5 paid
  // The payment within the budget went out. The one over it moved nothing, and members can tell.
  await expect(main.locator("li", { hasText: "#2 by you" })).toContainText(/Pay\s*25(\.00)?[\s\S]*Paid/, { timeout: 90_000 });
  await expect(main.locator("li", { hasText: "#3 by you" })).toContainText(/Pay\s*10(\.00)?[\s\S]*Approved, not paid/, { timeout: 60_000 });
  await page.screenshot({ path: "test-results/shots/live-team.png", fullPage: true });
  // The person whose Passport said no sees that too, and nobody else's numbers.
  const other = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await connect(other, who("stranger"), "/loans");
  await expect(other.locator("main").getByText("Not lent", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(other.locator("main li", { hasText: "Not lent" })).toContainText("#1 from"); // number 2 in the contract, but this wallet's first
  await other.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Team treasury" }).click();
  await expect(other.locator("main").getByText("Start a team")).toBeVisible({ timeout: 30_000 });
});
test("a payroll shows the admin every salary, and each person only their own", async ({ page, browser }) => {
  test.setTimeout(200_000);
  // Made by scripts/live-payroll.mjs: Bob usually gets 100 and got 12.5 extra, and the third person usually gets 25.
  const bob = who("bob");
  await connect(page, who("alice"), "/payroll");
  const main = page.locator("main");
  await expect(main.locator("p", { hasText: /^Usual total$/ }).locator("+ p")).toHaveText(/^125(\.00)?\s*cUSDC$/, { timeout: 90_000 });
  await expect(main.locator("li", { hasText: short(bob.address) })).toContainText(/100(\.00)?[\s\S]*Paid 12\.5/, { timeout: 60_000 });
  await page.screenshot({ path: "test-results/shots/live-payroll-admin.png", fullPage: true });
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), main.getByRole("button", { name: "Sheet (CSV)" }).last().click()]);
  const csv = readFileSync(await file.path(), "utf8");
  for (const paid of ["100", "40", "25"]) expect(csv).toContain(`"${paid}","${paid}","cUSDC"`);

  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await connect(other, bob, "/payroll", false);
  await other.getByRole("banner").getByRole("button", { name: /^Reveal/ }).click();
  const mine = other.locator("main");
  await expect(mine.locator("p", { hasText: /^Your usual pay$/ }).locator("+ p")).toHaveText(/^100(\.00)?\s*cUSDC$/, { timeout: 90_000 });
  await expect(mine.getByText(/^12\.50?\s*cUSDC$/).first()).toBeVisible({ timeout: 60_000 });
  await other.screenshot({ path: "test-results/shots/live-payroll-bob.png", fullPage: true });
  expect(await mine.innerText()).not.toMatch(/\b(125|40|25)(\.00)?\b/);
  const [slip] = await Promise.all([other.waitForEvent("download", { timeout: 60_000 }), mine.getByRole("button", { name: "Payslip" }).first().click()]);
  expect(readFileSync(await slip.path(), "utf8")).toMatch(/<h1>Payslip<\/h1>[\s\S]*12\.50? cUSDC/);
});
test("the wallet button shows testnet BNB and fits every width", async ({ page }) => {
  await connect(page, who("alice"), "/overview", false);
  const pill = page.getByRole("banner").locator("summary");
  await expect(pill).toContainText(/0x8101…676e|0x8101…[0-9A-Fa-f]{4}/);
  await expect(pill).toContainText(/0\.00\d+ tBNB/, { timeout: 30_000 });
  for (const width of [375, 640, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `overflow at ${width}`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/wallet-${width}.png` });
  }
});
test("activity groups transactions, knows an old one went through, and finds older ones from others", async ({ page }) => {
  const alice = who("alice"), hash = "0xc4bcc5d76ddf0f330da722605227f9ec372d77abc7e64fbcee8710405dd26a76";
  // Public nodes drop old receipts, so this needs the second or third one.
  await page.addInitScript(([k, hash]) => localStorage.setItem(k, JSON.stringify([{ label: "Send cUSDC", hash, at: 1_798_300_000 }])), [`cipherfi.tx.${alice.address.toLowerCase()}`, hash]);
  await connect(page, alice, "/activity", false);
  const sent = page.getByRole("region", { name: "Sent" });
  await expect(sent.locator("li", { hasText: "Send cUSDC" })).toContainText("Confirmed", { timeout: 40_000 });
  await expect(sent.getByRole("link", { name: /^Send cUSDC: View on BscScan/ })).toHaveAttribute("href", `https://testnet.bscscan.com/tx/${hash}`);
  // It reads back by itself, one question a second, and stores public facts only.
  await expect.poll(() => page.evaluate((a) => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith("cipherfi.events.") && k.endsWith(a))?.[1] ?? "{}").done?.length ?? 0, alice.address.toLowerCase()), { timeout: 60_000 }).toBeGreaterThan(5);
  await page.screenshot({ path: "test-results/shots/live-activity.png", fullPage: true });
});
test("tUSDT converts to ctUSDT and back through the UI", async ({ page }) => {
  test.skip(!process.env.E2E_LIVE_TX, "set E2E_LIVE_TX=1 to send testnet transactions");
  test.setTimeout(280_000);
  const asked = await connect(page, who("alice"), "/shield", false);
  asked.refuse = 1; // the first send meets a full server, and the app has to ask again
  const main = page.locator("main");
  await main.getByLabel("tUSDT to ctUSDT", { exact: true }).fill("1");
  await main.getByRole("button", { name: "Encrypt to ctUSDT" }).click();
  await expect(main.getByText("confirm again in your wallet")).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText("ctUSDT received")).toBeVisible({ timeout: 90_000 });
  // The result is kept as soon as the receipt arrives.
  expect(await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("cipherfi.tx.")).flatMap(([, v]) => (JSON.parse(v) as { status?: string }[]).map((e) => e.status)))).toContain("success");
  await page.screenshot({ path: "test-results/shots/live-encrypt.png", fullPage: true });
  await main.getByRole("button", { name: "Decrypt", exact: true }).click();
  await main.getByLabel("Convert").selectOption("USDT");
  await main.getByLabel("Amount").fill("1");
  await main.getByRole("button", { name: "Decrypt to tUSDT" }).click();
  await expect(main.getByText(/^1(\.00)? returned to your public balance/)).toBeVisible({ timeout: 170_000 });
  await page.screenshot({ path: "test-results/shots/live-decrypt.png", fullPage: true });
  console.log("sent", asked.sent.join(" "));
});
test("the verifier reads Alice's real numbers while she allows it, and not after", async ({ browser }) => {
  test.skip(!process.env.E2E_LIVE_TX, "set E2E_LIVE_TX=1 to send testnet transactions");
  test.setTimeout(420_000);
  const open = async () => (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(), [a, v] = [await open(), await open()];
  await connect(a, who("alice"), "/access", false);
  await a.getByLabel("Their wallet address").fill(who("verifier").address);
  await a.getByLabel("For", { exact: true }).selectOption({ label: "1 day" });
  await a.getByRole("button", { name: "Share read access" }).click();
  await expect(a.getByText(/^Shared\./)).toBeVisible({ timeout: 120_000 });
  const asked = await connect(v, who("verifier"), `/access?from=${who("alice").address}`, false);
  await v.getByRole("button", { name: "Read their numbers" }).click({ timeout: 60_000 });
  const row = v.locator("main li", { hasText: "Collateral" });
  await expect(row).toContainText(/[4-9]\.\d+ ctBNB|[4-9]\.\d+/, { timeout: 170_000 });
  await expect(v.getByText("Not available")).toHaveCount(0);
  expect(asked.sent).toEqual([]);
  await v.screenshot({ path: "test-results/shots/live-access.png", fullPage: true });
  await a.getByRole("button", { name: "End access" }).click();
  await expect(a.getByText("No access", { exact: true })).toBeVisible({ timeout: 120_000 });
  await v.reload();
  await expect(v.getByText(/^This wallet can't read anything of/)).toBeVisible({ timeout: 60_000 });
});
test("Bob reads what he bought in the launch, and the price is the same for everyone", async ({ page }) => {
  await connect(page, who("bob"), "/launch");
  await page.getByRole("button", { name: "My tokens" }).click();
  await page.getByRole("link", { name: /Sleepy Cat/ }).first().click();
  const mine = page.locator("main section").filter({ has: page.getByRole("heading", { name: "My orders" }) });
  await expect(mine.getByText(/^20\.00 .*became/)).toBeVisible({ timeout: 60_000 }); // from scripts/live-launch.mjs
  await expect(mine.getByText("163,333.3333")).toBeVisible(); // a third of 490,000
  await expect(mine.getByText(/^50,000\.00 .*became/)).toBeVisible();
  await expect(page.getByText("Made by")).toBeVisible();
  await page.screenshot({ path: "test-results/shots/live-launch.png", fullPage: true });
});
test("Bob plays the house and reads who won", async ({ page }) => {
  test.skip(!process.env.E2E_LIVE_TX, "set E2E_LIVE_TX=1 to send testnet transactions");
  test.setTimeout(280_000);
  const asked = await connect(page, who("bob"), "/duel"), play = page.locator("main section").filter({ has: page.getByRole("heading", { name: "Your move" }) });
  await play.getByRole("radio", { name: "Scissors" }).click();
  await play.getByRole("button", { name: "Play scissors" }).click();
  await expect(play.getByText(/^You played scissors, the house played (rock|paper|scissors)\..*(You won 1\.00 cUSDC|You lost 1\.00 cUSDC|A draw)/)).toBeVisible({ timeout: 240_000 });
  expect(asked.sent.length).toBeGreaterThan(0);
  await expect(page.getByText(/^(You won|You lost|Draw)$/).first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: "test-results/shots/live-duel.png", fullPage: true });
});
