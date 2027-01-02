# Privacy matrix

| Action | Public on chain | Encrypted | Who can decrypt |
|---|---|---|---|
| Shield | Amount, address, time | New balance | Owner |
| Unshield | Amount, address, time | Remaining balance | Owner |
| Transfer | Sender, recipient, asset, time | Amount, success or failure | Sender and recipient |
| Batch pay | Sender, every recipient, asset | Each amount | Sender and that recipient |
| Invoice | Payee, payer, asset, dates, hash of the reference | Amount, whether it is settled | Payee and payer |
| Proof of payment | Viewer, any minimum entered | Yes or no | Viewer, and the person granting it |
| Escrow | Payer, payee, referee, asset, expiry, state | Amount | Payer and payee |
| Deposit or withdraw collateral | That it happened | Amount, whether it was allowed | Owner |
| Borrow or repay | That it happened | Amount, whether it was allowed | Owner |
| Supply or withdraw | That it happened | Amount | Owner |
| Pool | Usage band 0 to 5, rates, indexes | Totals | Nobody. Only the band is ever published |
| Liquidation | Borrower, liquidator, time | Amounts, whether it did anything | Each side sees what it paid or received |
| Swap | Trader, pair, time, whether a Passport was attached | Size, limit, fill, fee waiver | Trader |
| Savings goal | Purpose label, unlock date | Target, balance, reached | Owner, plus anyone they share "reached" with |
| Strategy | Job, schedule, recipient, runs | Amount per run, budget left | Owner |
| Passport | Subject, verifier, question, expiry, status | Yes or no | Subject. Verifier after opening |
| Private loan | Lender, borrower, asset, question, dates, each repayment | Amount lent, amount to pay back, amount paid, whether the answer was yes | Lender and borrower |
| Sealed sale | Seller, both assets, size of the lot, end time, required question, who bid and when | Every bid, the lowest price, the winner, the winning price | Bidder: own bid and own result. Seller: lowest price and winning price, not who won |
| Team treasury | Team name, members, approvals needed, who proposed and approved what, who gets paid, hash of the reference | Balances, payment amounts, budget and its use, whether a payment went out | All members. The person paid sees their payment |
| Payroll | Admin, everyone on it, asset, schedule, who was paid in which run and when, that someone's pay was set or changed, that a one-off amount was used | Usual pay, every amount due and paid, whether the balance covered it | Admin: all amounts. Each person: their own |
| Token launch | The token, its picture, supply and creator, the creator's share, who takes part, the total raised once it ends | What each person put in, and the total until the end | Each person: their own amount |
| Trading a launched token | Who takes part in a round, both totals of the round once it closes, the price, the pool, whether someone agreed not to wait | Each amount, and whether someone bought or sold | Each person: their own order |
| Sending a launched token | Sender, recipient, token, time | Amount, success or failure | Sender and recipient |
| Rock, paper, scissors | Both players, or that it was against the house, the stake, the times | Both moves, who won, what was paid | Before the end, each player their own move. After it, both players everything |
| View access | Owner, viewer, contracts covered, end date | Nothing new | The viewer, everything the owner can read in those contracts, old amounts included |

## Leaks we can't remove

- Addresses, timing and call patterns are public. This is confidentiality, not anonymity.
- Shielding 731.20 and unshielding 731.20 links the two.
- A pool with one borrower turns the band into a hint about that borrower.
- A liquidator learns whether the loan they tried was unhealthy, because they see what they received.
- The RPC node and Zama's relayer see IP addresses and which handles are requested.
- After a verifier opens a Passport the answer can't be made secret again.
- In a loan or a sale that needs a Passport, the other side can infer the answer. A lender whose money comes back learns it was no.
- With few bidders the winner of a sale is easy to guess, above all when there is only one.
- A round of trading shows its totals. With one trader the total is that person's amount, and with two each can work out the other's. A round waits for three unless everyone in it agrees not to. Someone with several wallets can still fill a round and work out what the one other person did.
- A wallet that never held a launched token can only be buying it.
- The same few people trading round after round give more away than one round does, because the totals of each round are public.
- Ending view access stops new reading. It can't undo what the viewer already saw, and a former team member may have read earlier amounts.
- A saved statement, payslip or payroll file is an ordinary file. Whoever has it can read it.
- A payroll shows who works for whom. Use a wallet that isn't linked to you elsewhere if that matters.
