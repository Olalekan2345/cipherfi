# CipherFi

**Prove you're good for it. Keep the numbers private.**

CipherFi is confidential finance on BNB Chain testnet, built on [Zama FHEVM](https://docs.zama.org). You hold, pay, borrow and save with encrypted balances. When someone needs to know whether you qualify, **Capital Passport** answers yes or no, computed by a contract from your real encrypted position.

**Try it: [cipherfi-vert.vercel.app](https://cipherfi-vert.vercel.app)**. You need a wallet, in your browser or on your phone, and a little testnet BNB.

**Watch the 3-minute demo: [youtu.be/P2LxdxlzWjU](https://youtu.be/P2LxdxlzWjU)**

> Testnet only. Tokens have no value. Not audited. See [known limitations](docs/security/KNOWN_LIMITATIONS.md).

## What works

| | |
|---|---|
| **Shield** (Encrypt / Decrypt in the app) | Convert test tokens into encrypted ERC-7984 balances, and back |
| **Pay** | Transfers, batches of up to 8, invoices, escrow, proof of payment |
| **Lend and borrow** | Overcollateralised cUSDC loans against ctBNB, with private limits and liquidation |
| **Capital Passport** | Yes or no answers for a verifier you choose. Request, approve, open, revoke |
| **Vaults** | Savings goals with private targets, earning what borrowers pay |
| **Swap** | Oracle-priced test desk with a private size and limit. A Passport can waive the fee without revealing whether it did |
| **Strategies** | Scheduled repay, save or pay with an encrypted budget |
| **Private loans** | Person to person. The money moves only if the borrower's Passport says yes |
| **Sealed sales** | Bids nobody can read, not even the seller. A Passport can be required to bid |
| **Payroll** | Pay a team from an Excel or CSV file, a pasted list or an invite link. Schedules, bonuses and payslips. Nobody else sees a salary |
| **Launchpad** | Launch your own confidential token with a picture, sell it at one price for everyone, then trade it in short rounds. Nobody sees who bought, sold or holds how much |
| **Rock, paper, scissors** | Play a friend, a stranger or the house for test tokens. Both moves and the winner stay hidden from everyone else |
| **Team treasury** | Shared money with 2 or more approvals, hidden amounts and a hidden budget |
| **View access** | Let an accountant read your numbers until a date you choose, and end it early |
| **Activity** | Every transaction grouped as sent, received, encrypted, decrypted and more, each with its BscScan link |
| **Private statement** | Everything you own and owe in one file, made on your device |
| **Privacy check** | Warns before you encrypt or decrypt an amount that can be linked to an earlier one |

These share state. Collateral you deposit backs your loan, your Passport and your swap discount. Savings are supplied to the same pool borrowers use.

## Run it

Node 22 or newer, pnpm 9 and [Foundry](https://getfoundry.sh).

```sh
pnpm install
cd packages/contracts && forge test
cd ../../apps/web && pnpm dev
```

To deploy, follow [Deploying to BNB testnet](docs/deployment/BNB_TESTNET.md).

## How it stays private

The browser encrypts amounts before they leave your device. Contracts compute on ciphertext. A borrow over your limit doesn't fail publicly: it confirms and moves an encrypted zero, and only you can tell. Addresses, times, and the amounts you encrypt or decrypt are public. The [privacy matrix](docs/privacy/PRIVACY_MATRIX.md) lists every action.

## Read more

- [System](docs/architecture/SYSTEM_ARCHITECTURE.md) and [contract](docs/architecture/CONTRACT_ARCHITECTURE.md) architecture
- [FHE integration](docs/privacy/FHE_INTEGRATION.md) and [threat model](docs/privacy/THREAT_MODEL.md)
- [Security review](docs/security/SECURITY_REVIEW.md)
- [Deployed addresses](docs/deployment/DEPLOYMENT_MANIFEST.md) and testnet evidence for the [first journey](docs/hackathon/TESTNET_EVIDENCE.md), the [new features](docs/hackathon/TESTNET_EVIDENCE_NEW_FEATURES.md), [payroll](docs/hackathon/TESTNET_EVIDENCE_PAYROLL.md), the [launchpad](docs/hackathon/TESTNET_EVIDENCE_LAUNCH.md) and the [game](docs/hackathon/TESTNET_EVIDENCE_GAME.md)
