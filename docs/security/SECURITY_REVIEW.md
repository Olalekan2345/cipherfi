# Security review

This is the builders' own review, written on 26 December 2026 and extended on 29 December 2026 for loans, sales and the team treasury, and on 1 January 2027 for payroll. **It is not an audit.** No independent party has reviewed this code.

## What was run

| Check | Result |
|---|---|
| Foundry tests | 112 passed, 0 failed |
| of which random sequences | 64 runs of 14 actions, checking the pool can pay what it owes and collateral is counted once |
| Fork test against real cUSDC, Chainlink and Zama contracts | 1 passed |
| Encrypted compute cost of each entry point | All below Zama's limits |
| Contract size | All below 24 KB. Largest is CipherLend at 11,912 bytes |
| Slither 0.11.6 | 106 results, 30 of them in the contracts added later. One is rated high and is a false alarm. Reviewed below |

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
| unused-return | 58 | Mostly `FHE.allow` calls, which return the same handle. Two were checked by hand: a strategy never pulls more than the current debt, so no tokens are left behind, and a liquidation never asks for more collateral than exists |
| timestamp | 24 | Expiries, intervals, paydays and interest. A few seconds either way doesn't matter here |
| calls-loop | 6 | Loops over at most 16 payments, or over modules fixed at deployment |
| uninitialized-state | 1, high | False alarm. It says the list of payroll payments is never filled. The contract adds to it through a storage pointer, which the tool doesn't follow. The tests and the testnet run read the payments back |
| divide-before-multiply | 5 | Whole-number calendar arithmetic, where rounding down is the point. Tests cover month lengths and leap years |
| reentrancy-events, reentrancy-benign | 5 | The calls go to Zama's contracts or our own test tokens |
| reentrancy-no-eth | 2 | Accepting a loan calls our Passport, and a team payment calls Zama, before the state is stored. Both functions carry the reentrancy guard and neither callee calls back |
| missing-inheritance | 1 | Style |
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
- **Loans, sales, treasury.** Tests cover a borrower using someone else's answer, an old answer, an answer to another question, overpaying, bidding without the money, ties, bids after the end, claiming twice, paying twice, approving after leaving a team, and a payment above the balance or budget. They hold only what was sent to them and have no owner or admin.
- **Payroll.** Tests cover paying twice in one run, a balance that runs out and is topped up later, strangers, staff who try before payday, join a bonus run, collect a payday from before they joined or one they were left out of, missed paydays and month lengths. Two of these were gaps we found while building the page and closed before deployment. The contract holds no money and has no owner.
- **Payroll files and links.** The file reader runs in the browser, limits file and unpacked size, and never runs formulas. Names and amounts are escaped in payslips, and cells that could act as formulas are neutralised in exported sheets. A reply link is accepted only with a valid signature from the wallet in it, made for this admin.
- **Values shared with CipherPay's address.** CipherPay takes only fresh inputs with a proof bound to the sender, and none of its functions accepts an existing handle, so it can't pass these values on.
- **Decrypted values in the browser.** Tests check that the numbers in a statement appear in no network request, and that they are gone after hiding.
- **Secrets.** No keys are in the repository. Test wallets live in the ignored `.wallets/` folder.

## Open risks

Listed in [known limitations](KNOWN_LIMITATIONS.md). The most serious for real money are the interest band model, unhandled bad debt, and single price source.
