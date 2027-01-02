# Security review

This is the builders' own review, written on 26 December 2026 and extended on 29 December 2026 for loans, sales and the team treasury, and on 1 January 2027 for payroll, the launchpad and the game. **It is not an audit.** No independent party has reviewed this code.

## What was run

| Check | Result |
|---|---|
| Foundry tests | 149 passed, 0 failed |
| of which random sequences | 64 runs of 14 actions, checking the pool can pay what it owes and collateral is counted once |
| Fork test against real cUSDC, Chainlink and Zama contracts | 1 passed |
| Encrypted compute cost of each entry point | All below Zama's limits |
| Contract size | All below 24 KB. Largest is CipherLaunch at 15,470 bytes |
| Slither 0.11.6 | 132 results, 54 of them in the contracts added later. Two are rated high, and both are the same false alarm. Reviewed below |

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
| unused-return | 69 | Mostly `FHE.allow` calls, which return the same handle. Two were checked by hand: a strategy never pulls more than the current debt, so no tokens are left behind, and a liquidation never asks for more collateral than exists |
| timestamp | 29 | Expiries, intervals, paydays, trading rounds and interest. A few seconds either way doesn't matter here |
| calls-loop | 8 | Loops over at most 16 payments, over the wallets a caller asks to pay, or over modules fixed at deployment |
| uninitialized-state | 2, high | False alarms. It says the lists of payroll payments and of the rounds a trader joined are never filled. The contracts add to them through a storage pointer, which the tool doesn't follow. The tests read both lists back |
| divide-before-multiply | 5 | Whole-number calendar arithmetic, where rounding down is the point. Tests cover month lengths and leap years |
| reentrancy-events, reentrancy-benign | 6 | The calls go to Zama's contracts, our own test tokens or our own token factory |
| reentrancy-no-eth | 3 | Accepting a loan calls our Passport, and a team payment and the end of a trading round call Zama, before the state is stored. All three functions carry the reentrancy guard and no callee calls back |
| missing-inheritance | 1 | Style |
| incorrect-equality | 2 | Comparisons of an enum |
| missing-zero-check | 5 | Two are set once by the deployment script. Three are in the launched token, which only the launchpad creates: a token without a picture has a zero address there on purpose |
| assembly | 2 | Storing a token's picture as contract code and reading it back. Tests compare the bytes |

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
- **Launchpad.** Tests cover made-up totals, another round's proof, too few buyers, a launch that raised almost nothing, a round Zama never opens, leaving and joining again, being paid twice, strangers closing and settling, rounds with fewer than three people, and random series of rounds that check the contract always holds what the pool and the unpaid orders need. The contract has no owner. Launch money can leave only through refunds, or through trades once the token is trading.
- **Launched tokens.** The supply is made once and there is no function to mint, pause, block or change anything. The launchpad can move a holder's tokens without a separate approval, and its code does that only for the wallet that is calling it. Names can't contain quotes or control characters, and the app shows a picture only if its first bytes are those of a PNG, JPEG or WebP.
- **Game.** Tests cover all nine combinations of moves, a stake that isn't covered on either side, an empty house, numbers that aren't a move, joining someone else's game, joining twice, and calling off a game that is over. The house's move comes from Zama's encrypted random numbers and is never opened to anyone before the game is decided.
- **Values shared with CipherPay's address.** CipherPay takes only fresh inputs with a proof bound to the sender, and none of its functions accepts an existing handle, so it can't pass these values on.
- **Decrypted values in the browser.** Tests check that the numbers in a statement appear in no network request, and that they are gone after hiding.
- **Secrets.** No keys are in the repository. Test wallets live in the ignored `.wallets/` folder.

## Open risks

Listed in [known limitations](KNOWN_LIMITATIONS.md). The most serious for real money are the interest band model, unhandled bad debt, and single price source.
