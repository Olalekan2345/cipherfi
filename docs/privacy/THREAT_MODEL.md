# Threat model

## What we protect

Amounts, balances, limits, liquidation prices, goal targets, strategy budgets and Passport answers. We don't protect identity, timing or which feature was used.

## Attackers and defences

| Attacker | Tries to | What stops it |
|---|---|---|
| Anyone reading the chain | Read a position | Values are ciphertext, and the ACL lists who may decrypt |
| Anyone reading the chain | Tell a failed borrow from a successful one | Both transfer an encrypted amount, and neither reverts |
| Passport verifier | Search for exact numbers with many questions | Thresholds are fixed, the subject must agree each time, and there is a 10 minute wait per verifier |
| Passport verifier | Read before being allowed, or after revocation | Access is granted only in `open()`, which checks status and expiry |
| Subject | Reuse someone else's answer | Answers are bound to subject, verifier and question. `consume()` checks the caller is the verifier |
| Borrower | Use collateral twice | One ledger, and every module's requirement is counted |
| Borrower | Borrow on a stale price | The oracle rejects old or non-positive prices |
| User | Pass in another person's ciphertext | Input proofs bind contract and sender. Internal handles need `isSenderAllowed` |
| Strategy runner | Take funds or change the job | `run()` has no parameters except the id. Amounts, schedule and recipient come from the owner |
| Bidder | Learn other bids, or whether a rival won | Bids and the leader are readable by nobody else. Winner and losers call the same function and receive the same two transfers |
| Bidder | Win with money they don't have | A bid counts only for what was really taken from the balance |
| Borrower | Take a loan without qualifying | The answer must be theirs, made out to the loan contract, for the lender's question and less than an hour old. On a no the contract moves zero |
| Team member | Pay without the others, or twice | The last required approval runs the payment. A second run pays only what is still owed, which is zero once paid |
| Former team member | Read or approve | Approvals count current members only, and new amounts are not shared with them |
| Trader | Trade ahead of a large order, or read its size from the price | Orders meet at one price at the end of a round, and only totals of three or more people are opened unless everyone in the round agrees |
| Trader | Settle a round with made-up totals | The contract accepts only totals signed by Zama's key network for that round |
| Trader | Buy with money, or sell tokens, they don't have | An order counts only for what was really taken from the balance |
| Token creator | Take the pool, make more tokens or block sales | There is no function for any of it |
| Token creator | Attack visitors through a name or picture | Names can't hold control characters or quotes, the website removes invisible ones, and it shows only real images of a sane size |
| Player | See the other move first, change their own, or refuse to lose | Both moves stay encrypted, and the second player's transaction finds the winner and pays |
| Player | Play without the stake, or send a fourth move | If a stake isn't covered, everything goes back. Any number becomes one of the three moves |
| Person given view access | Move money, or read past the end date | Zama's list grants reading only, per contract, and refuses after the date |
| Token recipient | Re-enter | Transient reentrancy guard on state-changing entry points |
| Website attacker | Steal decrypted values | They stay in memory only. There is no server and we add no analytics. Privy's code joins the page only when someone connects a phone, and it sends Privy usage data. Like any code on the page it has to be trusted, so its version is pinned |

## What we trust

1. **Zama's coprocessors** to compute correctly.
2. **Zama's key network** not to decrypt outside the ACL. Enough colluding members could.
3. **Chainlink's testnet BNB feed.**
4. **The browser and wallet.** A malicious extension can read the page.
5. **A public Ethereum Sepolia node.** Zama's SDK reads it to verify the encryption key. It sees the visitor's IP address.
6. **The website's host.** A changed website could show wrong numbers or ask for a bad signature.

## Known griefing

Anyone can offer you a loan, add you to a team or challenge you to a game without asking. All of them show up in your lists and cost you nothing.

Anyone can launch tokens with ugly names. The website's owner can stop showing one.

Anyone can send Passport requests to any address. The app shows only the newest 30. Requests cost the sender gas and can't reveal anything.
