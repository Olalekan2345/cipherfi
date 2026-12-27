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

Anyone can send Passport requests to any address. The app shows only the newest 30. Requests cost the sender gas and can't reveal anything.
