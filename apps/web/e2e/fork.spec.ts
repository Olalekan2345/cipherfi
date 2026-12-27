import { expect, test, type Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
const RPC = process.env.E2E_FORK;
// A new throwaway wallet each run. The fork sends for it; signatures are made here.
const account = privateKeyToAccount(generatePrivateKey());
const node = async (method: string, params: unknown[]) => (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
test.skip(!RPC, "needs a local fork");
test.setTimeout(270_000);

async function wallet(page: Page) {
  await node("anvil_setBalance", [account.address, "0xde0b6b3a7640000"]);
  await node("anvil_impersonateAccount", [account.address]);
  await page.exposeFunction("__sign", (json: string) => account.signTypedData(JSON.parse(json)));
  // Point the unmodified build's BNB testnet RPCs at the fork. Zama's SDK also reads Sepolia to verify its public key: leave that alone.
  await page.route(/bsc-testnet|prebsc|127\.0\.0\.1:85\d\d/, async (route) => {
    const r = await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: route.request().postData() });
    await route.fulfill({ status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: await r.text() });
  });
  await page.addInitScript(({ rpc, me }) => {
    const request = async ({ method, params }: { method: string; params?: unknown[] }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [me];
      if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts" }];
      if (method.startsWith("wallet_")) return null;
      if (method === "eth_signTypedData_v4") return (window as unknown as { __sign: (j: string) => Promise<string> }).__sign(String(params![1]));
      const r = await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }) })).json();
      if (r.error) throw Object.assign(new Error(r.error.message), r.error);
      return r.result;
    };
    (window as unknown as { ethereum: unknown }).ethereum = { request, on() {}, removeListener() {}, isMetaMask: true };
  }, { rpc: RPC!, me: account.address });
}
test("claim, shield and deposit encrypted collateral through the UI", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await wallet(page);
  const main = page.locator("main");
  await page.goto("/faucet");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Browser wallet" }).click();
  await main.getByRole("button", { name: "Claim test tokens" }).click();
  await expect(main.getByText("Claimed. These are")).toBeVisible({ timeout: 80_000 });
  await main.getByRole("link", { name: "Encrypt or decrypt tokens" }).click();
  await main.getByLabel("tBNBx to ctBNB", { exact: true }).fill("3");
  await main.locator("form").getByRole("button", { name: "Encrypt to ctBNB" }).click();
  await expect(main.getByText("ctBNB received", { exact: false }).first()).toBeVisible({ timeout: 80_000 });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Borrow" }).click();
  await main.getByLabel("Amount").first().fill("2");
  await main.locator("form").first().getByRole("button", { name: "Add collateral" }).click();
  // The fork accepts the real relayer's encryption proof. Decrypting is impossible there, so the app must say so plainly.
  await expect(main.getByText(/^Confirmed/).first()).toBeVisible({ timeout: 110_000 });
  await page.screenshot({ path: "test-results/shots/fork-borrow.png", fullPage: true });
  for (const r of ["Overview", "Capital Passport", "Activity", "Settings", "Strategies"]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: r }).click();
    await expect(page.locator("h1")).toHaveText(r);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `test-results/shots/fork-${r.replace(" ", "-")}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});
