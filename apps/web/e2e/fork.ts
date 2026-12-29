import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
export const RPC = process.env.E2E_FORK;
/** A new throwaway wallet each run. The fork sends for it; signatures are made here. */
export const person = () => privateKeyToAccount(generatePrivateKey());
export type Person = ReturnType<typeof person>;
export const node = async (method: string, params: unknown[]) => (await fetch(RPC!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();

export async function wallet(page: Page, account: Person) {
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
