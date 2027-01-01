# Contract architecture

```
CipherFaucet --> tBNBx, tUSDT            Zama cUSDC (official)
                   |                          |
              CipherWrapper (ctBNB, ctUSDT)   |
                   |                          |
                   v                          v
             CipherMargin <---- reads ---- CipherLend <---- CipherVault
              (collateral)   seizes on      (pool)            (goals)
                   ^         liquidation       ^                 ^
                   |                           |                 |
             CipherPassport ---- reads debt, savings ----    CipherPilot
                   |                                      (repay, save, pay)
                   v
              CipherSwap (Prime waives the fee)          CipherPay (invoices, batch, escrow)
```

| Contract | Holds | Encrypted state |
|---|---|---|
| CipherWrapper | tBNBx, tUSDT | Balances (ERC-7984) |
| CipherMargin | ctBNB collateral | Collateral per user |
| CipherLend | cUSDC | Supply shares, debt, totals |
| CipherVault | Supply shares in CipherLend | Goal balance, target, reached |
| CipherPassport | Nothing | Answers |
| CipherSwap | Test inventory | Receipts, inventory |
| CipherPay | Escrowed tokens | Invoice amounts, escrow amounts, settled flags |
| CipherPilot | Nothing between calls | Amount per run, budget left |
| CipherLoans | Offered loans until they are answered | Amount lent, owed and paid |
| CipherSale | Lots and bids until the end | Bids, lowest price, best bid, leader |
| CipherTreasury | Team money | Team balances, budgets, proposal amounts |
| CipherPayroll | Nothing | Usual pay per person, and what each payment owed and moved |
| CipherPriceOracle | Nothing | None |

## Loans, sales and treasury

These three came later and stand alone. Nothing in the first deployment was changed for them, and they can't touch collateral, the pool or savings. They share `CipherShared`:

- **Passport answers.** `_answer()` accepts one that belongs to the caller, was made out to this contract for this question, and is less than an hour old. The result stays encrypted and only selects between an amount and zero.
- **One read permit.** Zama covers at most 10 contracts per signature, and the app already used all 10. The new contracts also grant their values to CipherPay's address, so the same signature covers them. CipherPay has no function that takes an existing handle, so this gives it no power over them.

## Payroll

`CipherPayroll` came last, in the same way, and never holds money. A payment goes straight from the admin's wallet to each person, using the time-limited permission the admin gave the contract.

- **Usual pay is stored encrypted once.** A normal payday needs no new encryption. `payExact()` takes one-off amounts for a bonus, a deduction or hours worked.
- **Nobody is paid twice.** Each payment is recorded under a numbered run as what was due and what moved. Repeating `pay()` for someone in the same run moves only the difference, which is an encrypted zero once they have it all. So a payday that stopped halfway, or one the balance couldn't cover, can simply be run again.
- **A team can start its own payday.** When the admin allows it, anyone may call `pay()` after the scheduled time. They can't choose amounts, join an extra run, or collect a payday from before they joined.
- **16 people per transaction.** That uses 9.4 of the 20 million computation units Zama allows, or 14.6 when a run is repeated. The app splits longer lists.

## Collateral is counted once

`CipherMargin` is the only holder of collateral. Lending modules register as obligors and report how much collateral their debt needs. A withdrawal is limited to what is left after every module's requirement, so the same ctBNB can't back two loans. Module registration is closed for good by `lockModules()` during deployment. `test/Solvency.t.sol` checks this with two modules and random action sequences.

## Interest without revealing totals

A normal pool sets its rate from public utilisation. Here totals are encrypted. `requestBand()` compares borrowed against supplied under encryption and produces a number from 0 to 5. Only that number is made public. `settleBand()` accepts it with a key network signature, and the band selects a fixed rate. Users' balances grow through public indexes applied to encrypted principal.

| Band | Pool usage | Borrow rate |
|---|---|---|
| 0 | under 20% | 2% |
| 1 | 20 to 40% | 4% |
| 2 | 40 to 60% | 6% |
| 3 | 60 to 80% | 9% |
| 4 | 80 to 90% | 14% |
| 5 | over 90% | 25% |

Suppliers receive 90% of what borrowers pay at the band's lower bound, so estimated income errs low.

## Limits

70% loan to value, liquidation at 80%, 5% bonus. `test/Hcu.t.sol` measures the encrypted compute cost of every entry point against Zama's limits of 20,000,000 per transaction and 5,000,000 in sequence. The heaviest is `requestBand` at 7,172,256.

## Privileged roles

| Role | Can | Can't |
|---|---|---|
| Deployer of CipherPassport | Add or retire policies | Change or read an issued answer |
| Deployer of CipherSwap | Fund and withdraw the desk's own inventory | Touch user funds |
| Deployer of CipherFaucet | Seed once | Mint again |

No contract is upgradeable. There is no pause switch over user funds.
