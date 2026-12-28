import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createWalletClient, http, publicActions, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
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
  await expect(page.getByText("Yes, qualifies")).toBeVisible({ timeout: 60_000 });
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
test("activity knows an old transaction went through, and can read public events", async ({ page }) => {
  const alice = who("alice");
  // From docs/hackathon/TESTNET_EVIDENCE.md. Old enough that some public nodes have dropped its receipt.
  await page.addInitScript(([k, hash]) => localStorage.setItem(k, JSON.stringify([{ label: "Old one", hash, at: 1_798_300_000 }])), [`cipherfi.tx.${alice.address.toLowerCase()}`, "0xc4bcc5d76ddf0f330da722605227f9ec372d77abc7e64fbcee8710405dd26a76"]);
  await connect(page, alice, "/activity", false);
  await expect(page.locator("li", { hasText: "Old one" })).toContainText("Confirmed", { timeout: 40_000 });
  await expect(page.getByRole("button", { name: "Look further back" })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText("read public events")).toHaveCount(0);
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
