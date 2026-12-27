import { createPublicClient, http } from "viem";
import { bscTestnet } from "viem/chains";
import { RPC_URLS } from "./config";
/** One client per node, for questions where nodes differ. The app's shared client stops at the first answer, even when that is "not found". */
export const nodes = RPC_URLS.map((u) => createPublicClient({ chain: bscTestnet, transport: http(u, { timeout: 8_000, retryCount: 1 }) }));
