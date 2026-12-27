# CipherFi

**Prove you're good for it. Keep the numbers private.**

CipherFi is confidential finance on BNB Chain testnet, built on [Zama FHEVM](https://docs.zama.org). You hold, pay, borrow and save with encrypted balances. When someone needs to know whether you qualify, **Capital Passport** answers yes or no, computed by a contract from your real encrypted position.

**Try it: [cipherfi-vert.vercel.app](https://cipherfi-vert.vercel.app)**. You need a wallet, in your browser or on your phone, and a little testnet BNB.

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
- [Deployed addresses](docs/deployment/DEPLOYMENT_MANIFEST.md) and [testnet evidence](docs/hackathon/TESTNET_EVIDENCE.md)
