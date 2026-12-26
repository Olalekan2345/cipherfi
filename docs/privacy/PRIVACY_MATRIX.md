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

## Leaks we can't remove

- Addresses, timing and call patterns are public. This is confidentiality, not anonymity.
- Shielding 731.20 and unshielding 731.20 links the two.
- A pool with one borrower turns the band into a hint about that borrower.
- A liquidator learns whether the loan they tried was unhealthy, because they see what they received.
- The RPC node and Zama's relayer see IP addresses and which handles are requested.
- After a verifier opens a Passport the answer can't be made secret again.
