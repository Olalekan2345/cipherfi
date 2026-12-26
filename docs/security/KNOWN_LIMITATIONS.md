# Known limitations

CipherFi is testnet software. It has not been audited. Don't use it with real funds.

## Money

- **Supplier interest can be slightly too high.** The rate follows the last proven usage band. If borrowers repay just after a proof, suppliers keep earning at the old band until the next one, for at most a day. The rate uses the band's lower bound, 10% of interest is held back, and deployment adds a 10,000 cUSDC reserve. A real deployment would need a stronger design.
- **The band can be pushed.** Someone with a large balance can supply or borrow just before a proof to move it.
- **No bad debt auction.** If collateral falls below the debt, the loss stays with the pool.
- **A stale price blocks borrowers from withdrawing collateral** and pauses borrowing and swaps. Repaying still works.
- **Stablecoins are fixed at $1.** That is an assumption for test tokens.
- **The swap desk is not a market.** It is inventory we fund, and its owner can withdraw it. It fills completely or not at all.
- **Supply withdrawals need free cash in the pool.**

## Privacy

See [the privacy matrix](../privacy/PRIVACY_MATRIX.md). Most important: shield and unshield amounts are public, and addresses always are.

## Passport

- It describes the moment it was issued. The holder can borrow a minute later.
- It covers positions inside CipherFi only. It isn't a credit score.
- It isn't a zero-knowledge proof. It relies on Zama's network.
- The deployer can add or retire questions, but can't edit one that exists.

## App

- Browser wallets only. There is no WalletConnect because that needs a project ID.
- Private values take a few seconds to appear after a transaction while Zama computes them.
- Generating an encryption proof is heavy. Expect several seconds, and more on a slow device.
- Public RPC nodes limit traffic. Set `NEXT_PUBLIC_RPC_URL` for a busy deployment.
- Activity reads 10,000 blocks at a time, so older history needs more clicks.
- Nobody is paid to run strategies. Someone has to press Run or run a keeper.

## Not built

Treasury with several signers, conditional and limit orders, and any use of a language model. The strategy box is a small parser that runs in the browser.
