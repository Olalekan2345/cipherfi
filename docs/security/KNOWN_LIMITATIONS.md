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
- **Payroll pays from the admin's own wallet.** If the balance runs out partway, the remaining people get an encrypted zero, and the admin has to add money and pay them again. Staff can't see why.
- **A payroll the team can start needs a long permission**, up to a year, for the contract to move that token. Its code moves only usual pay, once per payday. It can be ended in Settings at any time.
- **Paydays are at 12:00 UTC**, monthly ones on day 1 to 28. A payday nobody starts is skipped, not paid later by itself.
- **Anyone can launch a token, with any name and picture.** The website refuses well-known names in its form and warns about them on the token's page, but the contract can't judge names. Someone who calls the contract directly can copy one. The website can stop showing a token. Nobody can remove it from the chain.
- **Launched tokens can lose all their worth in minutes.** The pool can't be drained by its creator, but anyone who holds tokens can sell them into it. A creator can hold more than the share shown by also buying in the launch.
- **A trade has no price limit.** The price is set when the round ends and depends on everyone in it. An order can be taken back until the round is closed.
- **Small supplies and tiny launches are imprecise.** Everything counts in millionths, and a launch that raised almost nothing has coarse prices.
- **Someone has to press the button.** A round doesn't end by itself. Anyone can close it and bring Zama's result, and they pay the gas.
- **The house in the game has only what people gave it.** When it can't cover a stake, the stake comes back. It has no advantage, so it can run out.
- **The game is for test tokens.** Playing for real money is regulated or banned in many countries.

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
- Activity reads recent public events by itself and about a day further back per visit or press of a button, from free nodes that limit how much they answer. What it found stays in the browser. Transactions you sent from another browser may be missing, and the page links to the full list on BscScan.
- The privacy check knows only the conversions made in this browser. It gives advice, not a guarantee.
- View access is kept in Zama's access list, which can't be searched by owner. The app lists the viewers added from this browser and checks each one on chain.
- Values hide by themselves after 5 minutes without activity, or a minute after leaving the tab. Both can be changed in Settings. A screenshot or a saved statement isn't affected.
- Names on a payroll are kept only in the admin's browser. In another browser the wallets appear without names until the file is uploaded again.
- An invite reply proves that someone controls a wallet, not who they are.
- Goals, invoices, escrows, loans, sales, teams, payrolls and games are numbered per account, starting at 1. The same invoice can have a different number for each side, and BscScan shows the contract's own number.
- Nobody is paid to run strategies. Someone has to press Run or run a keeper.

## Not built

Conditional and limit orders, and any use of a language model. The strategy box is a small parser that runs in the browser.
