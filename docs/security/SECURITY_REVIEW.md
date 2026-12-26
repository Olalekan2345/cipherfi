# Security review

This is the builders' own review, written on 26 December 2026. **It is not an audit.** No independent party has reviewed this code.

## What was run

| Check | Result |
|---|---|
| Foundry tests | 59 passed, 0 failed |
| of which random sequences | 64 runs of 14 actions, checking the pool can pay what it owes and collateral is counted once |
| Fork test against real cUSDC, Chainlink and Zama contracts | 1 passed |
| Encrypted compute cost of each entry point | All below Zama's limits |
| Contract size | All below 24 KB. Largest is CipherLend at 11,912 bytes |
| Slither 0.11.6 | 75 results, none rated high. Reviewed below |

## Found and fixed

| Problem | Fix |
|---|---|
| A stale price would have blocked people with no debt from withdrawing collateral | The required collateral is zero without a price lookup when there is no debt |
| Transactions could run out of gas, because FHE calls can cost more when mined than when estimated | The app sets gas 30% above the estimate |
| The unshield screen showed an error if a public relayer finished the request first | The app checks again before and after sending |
| The deploy script saved addresses before the transactions confirmed, and used a 1 wei gas price | It uses the node's price, and saves addresses only once they have code |
| The Zama SDK's default storage cached decrypted values, unencrypted, in the browser's IndexedDB, while these docs said they stayed in memory | The app gives the SDK memory-only storage and deletes the old database when it opens. A live browser test checks both |
| Browser encryption ran on one core, because the site wasn't cross-origin isolated | Isolation headers on every page |

## Slither results

| Detector | Count | Our reading |
|---|---|---|
| unused-return | 47 | Mostly `FHE.allow` calls, which return the same handle. Two were checked by hand: a strategy never pulls more than the current debt, so no tokens are left behind, and a liquidation never asks for more collateral than exists |
| timestamp | 15 | Expiries, intervals and interest. A few seconds either way doesn't matter here |
| calls-loop | 4 | Loops over at most 8 payments, or over modules fixed at deployment |
| reentrancy-events, reentrancy-benign | 5 | The calls go to Zama's contracts or our own test tokens |
| incorrect-equality | 2 | Comparisons of an enum |
| missing-zero-check | 2 | Set once by the deployment script |

## Reviewed

- **Access control.** Setup functions are deployer only and close permanently. Policy and desk functions check their admin.
- **Reentrancy.** State-changing entry points use a transient guard. ERC-7984 callbacks were considered.
- **Input proofs.** Every external ciphertext goes through `FHE.fromExternal`, bound to contract and sender.
- **Handle confusion.** Functions that accept a handle check `FHE.isSenderAllowed`.
- **Overflow.** FHE arithmetic wraps silently. Amounts are bounded and subtractions follow a comparison.
- **Rounding.** Debt rounds up and shares round down, in the pool's favour.
- **Replay.** Unshield and band proofs are tied to one handle and cleared after use.
- **Secrets.** No keys are in the repository. Test wallets live in the ignored `.wallets/` folder.

## Open risks

Listed in [known limitations](KNOWN_LIMITATIONS.md). The most serious for real money are the interest band model, unhandled bad debt, and single price source.
