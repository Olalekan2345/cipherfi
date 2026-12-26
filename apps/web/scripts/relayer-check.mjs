// Proves the live Zama testnet relayer serves chain 97: encrypts an amount, gets a signed input proof,
// and has the REAL cUSDC contract verify it through eth_call. Sends no transaction and needs no funds.
import { createPublicClient, createWalletClient, encodeFunctionData, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet as chain } from "viem/chains";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
const rpc = process.env.BNB_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const token = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const account = privateKeyToAccount(generatePrivateKey()); // throwaway, never funded
const publicClient = createPublicClient({ chain, transport: http(rpc) });
const walletClient = createWalletClient({ account, chain, transport: http(rpc) });
const sdk = new ZamaSDK(createConfig({ chains: [{ ...bscTestnet, network: rpc }], publicClient, walletClient, storage: memoryStorage, relayers: { 97: node() }, telemetry: "off" }));
const t = Date.now();
const r = await sdk.encrypt({ values: [{ type: "euint64", value: 1_234_567n }], contractAddress: token, userAddress: account.address });
console.log(`relayer proof: ${r.inputProof.length / 2 - 1} bytes in ${((Date.now() - t) / 1000).toFixed(1)}s, handle ${r.encryptedValues[0].slice(0, 18)}…`);
const abi = [{ type: "function", name: "unwrap", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "bytes" }], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "confidentialTransfer", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "bytes32" }, { type: "bytes" }], outputs: [{ type: "bytes32" }] }];
const call = (proof) => publicClient.call({ account: account.address, to: token, data: encodeFunctionData({ abi, functionName: "confidentialTransfer", args: ["0x000000000000000000000000000000000000dEaD", r.encryptedValues[0], proof] }) });
const outcome = async (p) => { try { await call(p); return "accepted"; } catch (e) { return `rejected (${e.walk?.((x) => x.data)?.data?.slice?.(0, 10) ?? e.shortMessage})`; } };
console.log("real contract, real proof:    ", await outcome(r.inputProof));
console.log("real contract, tampered proof:", await outcome(r.inputProof.slice(0, -2) + (r.inputProof.endsWith("00") ? "11" : "00")));
process.exit(0);
