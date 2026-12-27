import { beforeEach, describe, expect, it, vi } from "vitest";
import { bscTestnet } from "viem/chains";
import { createConfig, createStorage, http } from "wagmi";
import { connect, disconnect, getConnection, reconnect } from "wagmi/actions";
import { phoneWallet } from "../src/lib/phone";

const me = "0x8101195BDC94c274b658F4c38B29CF42720e3676";
const privy = vi.hoisted(() => ({ pair: vi.fn(), restore: vi.fn() }));
vi.mock("@/components/PhoneWallet", () => privy);

function phone(start = "0x61") {
  const on: Record<string, ((x: unknown) => void)[]> = {}, asked: string[] = [];
  let chain = start;
  const emit = (e: string, x: unknown) => on[e]?.forEach((f) => f(x));
  const request = async ({ method, params }: { method: string; params?: { chainId: string }[] }) => {
    asked.push(method);
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [me];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { chain = params![0].chainId; emit("chainChanged", chain); return null; }
    throw new Error(`unexpected ${method}`);
  };
  return { asked, emit, disconnect: vi.fn(), provider: { request, on: (e: string, f: (x: unknown) => void) => { (on[e] ??= []).push(f); }, removeListener: (e: string, f: unknown) => { on[e] = (on[e] ?? []).filter((x) => x !== f); } } };
}
let kept: Map<string, string>;
const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
/** A page load: a new config over whatever the browser kept. */
const load = () => createConfig({ chains: [bscTestnet], connectors: [phoneWallet()], transports: { [bscTestnet.id]: http("http://127.0.0.1:1") }, storage: createStorage({ storage }), multiInjectedProviderDiscovery: false });

beforeEach(() => { kept = new Map(); vi.stubGlobal("window", globalThis); vi.stubGlobal("localStorage", storage); privy.pair.mockReset(); privy.restore.mockReset(); });

describe("phone wallet", () => {
  it("doesn't load Privy on a visit without a phone", async () => {
    await reconnect(load());
    expect(privy.pair).not.toHaveBeenCalled();
    expect(privy.restore).not.toHaveBeenCalled();
  });
  it("connects, survives a page load and forgets the phone on disconnect", async () => {
    const p = phone();
    privy.pair.mockResolvedValue(p); privy.restore.mockResolvedValue(p);
    const first = load();
    await connect(first, { connector: first.connectors[0], chainId: 97 });
    expect(getConnection(first)).toMatchObject({ address: me, chainId: 97, status: "connected" });
    expect(p.asked).not.toContain("wallet_requestPermissions");
    const second = load();
    await reconnect(second);
    expect(getConnection(second)).toMatchObject({ address: me, status: "connected" });
    expect(privy.pair).toHaveBeenCalledTimes(1);
    await disconnect(second);
    expect(p.disconnect).toHaveBeenCalledTimes(1);
    privy.restore.mockClear();
    const third = load();
    await reconnect(third);
    expect(getConnection(third).status).toBe("disconnected");
    expect(privy.restore).not.toHaveBeenCalled();
  });
  it("asks a phone on another network to move to BNB testnet", async () => {
    const p = phone("0x1"), c = load();
    privy.pair.mockResolvedValue(p);
    await connect(c, { connector: c.connectors[0], chainId: 97 });
    expect(p.asked).toContain("wallet_switchEthereumChain");
    expect(getConnection(c).chainId).toBe(97);
  });
  it("lets go when the phone ends the session", async () => {
    const p = phone(), c = load();
    privy.pair.mockResolvedValue(p);
    await connect(c, { connector: c.connectors[0], chainId: 97 });
    p.emit("disconnect", new Error("ended on the phone"));
    await vi.waitFor(() => expect(getConnection(c).status).toBe("disconnected"));
    await reconnect(load());
    expect(privy.restore).not.toHaveBeenCalled();
  });
  it("stays disconnected and can retry after someone closes the window", async () => {
    const c = load();
    privy.pair.mockRejectedValueOnce(new Error("No wallet was connected."));
    await expect(connect(c, { connector: c.connectors[0], chainId: 97 })).rejects.toThrow("No wallet was connected.");
    expect(getConnection(c).status).toBe("disconnected");
    privy.pair.mockResolvedValue(phone());
    await connect(c, { connector: c.connectors[0], chainId: 97 });
    expect(getConnection(c).status).toBe("connected");
  });
  it("gives up quietly when the phone can't be found again", async () => {
    kept.set("cipherfi.phone", "1");
    privy.restore.mockResolvedValue(undefined);
    const c = load();
    await reconnect(c);
    expect(getConnection(c).status).toBe("disconnected");
    expect(kept.has("cipherfi.phone")).toBe(false);
  });
});
