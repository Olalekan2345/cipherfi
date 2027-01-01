import { createPublicClient, http } from "viem";
import { bscTestnet } from "viem/chains";
import { OLD_EVENTS_RPC, RPC_URLS } from "./config";
/** One client per node, for questions where nodes differ. The app's shared client stops at the first answer, even when that is "not found". */
export const nodes = RPC_URLS.map((u) => createPublicClient({ chain: bscTestnet, transport: http(u, { timeout: 8_000, retryCount: 1 }) }));
/** For public events. `now` sends the questions about one stretch together, so one server answers them all. */
export const eventNodes = {
  now: createPublicClient({ chain: bscTestnet, transport: http(RPC_URLS[0], { timeout: 12_000, retryCount: 0, batch: { batchSize: 10 } }) }),
  old: createPublicClient({ chain: bscTestnet, transport: http(OLD_EVENTS_RPC, { timeout: 12_000, retryCount: 0 }) }),
};
