# System architecture

CipherFi is a set of contracts on BNB testnet and a web app that talks to them directly. There is no CipherFi server, database or indexer. That is deliberate: a server would be one more place that learns who is asking about what.

```
Browser                               BNB testnet (97)                    Zama testnet
-------                               ----------------                    ------------
wallet  ---- signed transactions ---> CipherFi contracts --- FHE ops ---> coprocessors
web app ---- encrypts amounts ------> (ciphertext + proof)                      |
   ^                                        |                                   |
   |                                        +--- access list (ACL) --------> key network (KMS)
   +---- signed read permit ----> relayer ---- re-encrypted value ------------- +
```

## One private action, end to end

1. The browser encrypts the amount for one contract and one wallet. Zama's relayer returns a proof that the ciphertext is well formed.
2. The wallet sends the ciphertext handle and proof to the contract.
3. The contract checks the proof and computes on handles. FHE operations are emitted as events and carried out by the coprocessors.
4. A rule such as "is this within the borrow limit" gives an encrypted yes or no. The contract uses `FHE.select` to move either the amount or zero.
5. The contract grants read access to the person who owns each new value, and to nobody else.
6. The user signs a free read permit. The key network checks the on-chain access list and returns the value encrypted to the browser.

## Parts

| Part | Where | Notes |
|---|---|---|
| Contracts | `packages/contracts` | Solidity 0.8.27, Foundry |
| Web app | `apps/web` | Next.js, wagmi, viem, Zama SDK |
| ABIs and addresses | `apps/web/src/generated` | Written by `scripts/sync.mjs` from the build and the deployment manifest |
| Live journey | `apps/web/scripts/live.mjs` | Runs the full story on testnet and records the evidence |
| Second journey | `apps/web/scripts/live-extras.mjs` | The same for loans, sales, the team treasury and view access |
| Payroll journey | `apps/web/scripts/live-payroll.mjs` | The same for payroll, including a payday the team starts itself |
| Launchpad journey | `apps/web/scripts/live-launch.mjs` | A token launched, sold to three wallets and traded for one round, with every number checked |
| Game journey | `apps/web/scripts/live-duel.mjs` | Two players, then the house |

## Payroll files

An Excel or CSV file is read by `src/lib/sheet.ts` inside the browser, with no library and no upload. Amounts from it stay in memory until they are encrypted. Invite links carry a wallet address, and replies carry a name, a wallet and its signature, all after the `#`, which browsers don't send to a server.

## Public events

Activity joins what this browser sent with public events that name the wallet. Recent events come from the app's own node. Some servers behind that free node answer "none" for blocks they have already deleted, so every answer is checked against an event that exists in each block. Where the check fails, a second free node (OnFinality) is asked, one question a second.

## State the browser keeps

Decrypted values, the read permit and its key stay in the tab's memory. All three are dropped when the wallet changes, on Hide, after a few minutes without activity, and when the page reloads or closes, so every reveal asks the wallet to sign again. A statement, and numbers someone shared through view access, follow the same rule. A permit lasts one day at most.

This needs `storage: memoryStorage` in `Providers.tsx`. The Zama SDK's default is IndexedDB, where it also caches decrypted values in the clear.

Local storage holds transaction hashes with their labels and results, public events that name your wallet, the names you gave people on your payroll, any unfinished unshield, the wallets you gave view access to, and when values should hide. For the privacy check it also keeps the amounts you encrypted or decrypted, which are public on chain. It never holds a number that was decrypted for your eyes only.
