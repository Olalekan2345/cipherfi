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
- **Private loans have no collateral.** The Passport is checked once, when the borrower accepts. Nothing forces repayment afterwards.
- **A loan offer has no end date.** The money waits in the contract until the borrower answers or the lender cancels.
- **A sale has one winner and one lot.** Bids can be raised but not lowered or withdrawn before the end, and the winner pays their full bid.
- **A team can lock itself out.** If too many members lose their wallets to reach the number of approvals, the money stays there. The number can't be changed later.

## Privacy

See [the privacy matrix](../privacy/PRIVACY_MATRIX.md). Most important: shield and unshield amounts are public, and addresses always are.

## Passport

- It describes the moment it was issued. The holder can borrow a minute later.
- It covers positions inside CipherFi only. It isn't a credit score.
- It isn't a zero-knowledge proof. It relies on Zama's network.
- The deployer can add or retire questions, but can't edit one that exists.
- Loans and sales accept an answer that is up to an hour old, so one answer can be used for several of them in that hour. A different question has to wait 10 minutes, across all loans or all sales.

## App

- Phone wallets connect through Privy and WalletConnect. Both can see the address and that CipherFi is in use, and Privy receives usage data. Its code loads only when someone picks the phone option. Browser wallets never touch it.
- Pairing with a real phone hasn't been tested yet. Some wallet apps refuse test networks.
- Our cross-origin isolation blocks Privy's hidden frame, most wallet logos and WalletConnect's website check. Connecting doesn't need them, but a wallet app may say it can't verify the site. Privy's logins and built-in wallets are not used.
- Private values take a few seconds to appear after a transaction while Zama computes them.
- Generating an encryption proof is heavy. Expect several seconds, and more on a slow device.
- Public RPC nodes limit traffic and sometimes refuse a whole internet connection. The app moves to the next of three. Zama's encryption key check takes a single Sepolia node, so encrypting stops if that one refuses. Set `NEXT_PUBLIC_RPC_URL` for a busy deployment.
- A wallet sends through its own server, which CipherFi can't choose. Free ones sometimes refuse with "txpool is full" (seen on `bsc-testnet.publicnode.com`, 28 December 2026). Nothing is sent when that happens. The app asks the wallet again up to twice, then suggests `https://bsc-testnet.bnbchain.org`.
- Activity reads public events 10,000 blocks at a time, and the free public nodes keep them for between a few hours and about a day. For older events the page links to BscScan. A keyed node in `NEXT_PUBLIC_RPC_URL` that keeps full history removes this limit.
- The privacy check knows only the conversions made in this browser. It gives advice, not a guarantee.
- View access is kept in Zama's access list, which can't be searched by owner. The app lists the viewers added from this browser and checks each one on chain.
- Values hide by themselves after 5 minutes without activity, or a minute after leaving the tab. Both can be changed in Settings. A screenshot or a saved statement isn't affected.
- Goals, invoices, escrows, loans, sales and teams are numbered per account, starting at 1. The same invoice can have a different number for each side, and BscScan shows the contract's own number.
- Nobody is paid to run strategies. Someone has to press Run or run a keeper.

## Not built

Conditional and limit orders, and any use of a language model. The strategy box is a small parser that runs in the browser.
