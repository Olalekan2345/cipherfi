import { expect, type Browser, type Page } from "@playwright/test";
import { decodeFunctionResult, encodeFunctionData, toHex, type Abi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { erc20Abi, faucetAbi, tokenAbi } from "../src/generated/abis";
import D from "../src/generated/deployment.json" with { type: "json" };
export const RPC = process.env.E2E_FORK;
/** A new throwaway wallet each run. The fork sends for it; signatures are made here. */
export const person = () => privateKeyToAccount(generatePrivateKey());
export type Person = ReturnType<typeof person>;
export const node = async (method: string, params: unknown[]) => (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();

export async function wallet(page: Page, account: Person) {
  await node("anvil_setBalance", [account.address, "0xde0b6b3a7640000"]);
  await node("anvil_impersonateAccount", [account.address]);
  await page.exposeFunction("__sign", (json: string) => account.signTypedData(JSON.parse(json)));
  await page.exposeFunction("__signText", (raw: Hex) => account.signMessage({ message: { raw } }));
  // Point the unmodified build's BNB testnet RPCs at the fork. Zama's SDK also reads Sepolia to verify its public key: leave that alone.
  await page.route(/bsc-testnet|bnb-testnet|prebsc|127\.0\.0\.1:85\d\d/, async (route) => {
    const r = await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: route.request().postData() });
    await route.fulfill({ status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: await r.text() });
  });
  await page.addInitScript(({ rpc, me }) => {
    const request = async ({ method, params }: { method: string; params?: unknown[] }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [me];
      if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts" }];
      if (method.startsWith("wallet_")) return null;
      if (method === "eth_signTypedData_v4") return (window as unknown as { __sign: (j: string) => Promise<string> }).__sign(String(params![1]));
      if (method === "personal_sign") return (window as unknown as { __signText: (m: string) => Promise<string> }).__signText(String(params![0]));
      const r = await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }) })).json();
      if (r.error) throw Object.assign(new Error(r.error.message), r.error);
      return r.result;
    };
    (window as unknown as { ethereum: unknown }).ethereum = { request, on() {}, removeListener() {}, isMetaMask: true };
  }, { rpc: RPC!, me: account.address });
}

export const at = D as unknown as Record<string, Address>;
export const read = async (to: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[]) => {
  const r = await node("eth_call", [{ to, data: encodeFunctionData({ abi, functionName, args } as never) }, "latest"]);
  return decodeFunctionResult({ abi, functionName, data: r.result as Hex } as never) as never;
};
export const send = async (from: Address, to: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[]) => {
  const r = await node("eth_sendTransaction", [{ from, to, data: encodeFunctionData({ abi, functionName, args } as never), gas: toHex(8_000_000) }]);
  expect(r.error, functionName).toBeUndefined();
  await expect.poll(async () => (await node("eth_getTransactionReceipt", [r.result])).result?.status, { timeout: 30_000 }).toBe("0x1");
};
/** A fork fetches everything a call touches the first time, which can outlast the app's request limit. This gets it beforehand. */
export const warm = async (from: Address, to: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[]) => {
  const r = await node("eth_call", [{ from, to, data: encodeFunctionData({ abi, functionName, args } as never) }, "latest"]);
  expect(r.error, functionName).toBeUndefined();
};
export async function enter(browser: Browser, who: Person, errors: string[], width = 1440) {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await wallet(page, who);
  // Test money, encrypted. The screens for this have their own test.
  await send(who.address, at.faucet, faucetAbi, "claim", []);
  for (const [open, sealed, amount] of [[at.USDC, at.cUSDC, 500_000_000n], [at.tBNB, at.cBNB, 2n * 10n ** 18n]] as const) {
    await send(who.address, open, erc20Abi, "approve", [sealed, amount]);
    await send(who.address, sealed, tokenAbi, "wrap", [who.address, amount]);
  }
  await page.goto("/overview");
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Browser wallet" }).click();
  await expect(page.getByRole("banner").locator("summary")).toBeVisible();
  return page;
}
export const card = (page: Page, title: string) => page.locator("main section", { has: page.getByRole("heading", { level: 2, name: title, exact: true }) });
