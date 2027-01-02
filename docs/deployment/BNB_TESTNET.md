# Deploying to BNB testnet

You need Node 22 or newer, pnpm 9, Foundry, and about 0.05 testnet BNB. The deployment itself used 30.4 million gas on a fork, about 0.003 BNB at 0.1 gwei.

```sh
pnpm install
cd apps/web && node scripts/wallets.mjs     # creates .wallets/testnet.json, prints addresses only
```

CipherFi is already deployed. See the [manifest](DEPLOYMENT_MANIFEST.md). To deploy your own copy, move `packages/contracts/deployments/97.json` and `.wallets/journey-97.json` away first.

Send testnet BNB to the `deployer` address from the [official faucet](https://www.bnbchain.org/en/testnet-faucet). Then:

```sh
cd apps/web
node scripts/deploy.mjs     # deploys, writes packages/contracts/deployments/97.json, updates the app
node scripts/live.mjs       # runs the full journey and writes docs/hackathon/TESTNET_EVIDENCE.md
pnpm build && pnpm start
```

`deploy.mjs` refuses to run if `97.json` already exists, so a second run can't silently replace a live deployment. The Solidity script refuses any chain except 97.

### Adding loans, sales, the team treasury, payroll, the launchpad and the game

They came after the first deployment and are added next to it. `extras` deploys only what `97.json` doesn't have yet. Nothing that is already deployed is called or changed. All of them take about 20 million gas, or 0.002 BNB.

```sh
node scripts/deploy.mjs extras   # adds the missing addresses to 97.json, updates the app
node scripts/live-extras.mjs     # about 12 minutes; writes docs/hackathon/TESTNET_EVIDENCE_NEW_FEATURES.md
node scripts/live-payroll.mjs    # about 6 minutes; writes docs/hackathon/TESTNET_EVIDENCE_PAYROLL.md
node scripts/live-launch.mjs     # about 12 minutes; writes docs/hackathon/TESTNET_EVIDENCE_LAUNCH.md
node scripts/live-duel.mjs       # about 4 minutes; writes docs/hackathon/TESTNET_EVIDENCE_GAME.md
```

If you use your own key instead, set `BNB_TESTNET_DEPLOYER_PRIVATE_KEY`. Use a wallet that has never held real funds.

## Source verification

Set `BSCSCAN_API_KEY` and add `VERIFY=1` when running `deploy.mjs`.

## Rehearsing on a local fork

```sh
anvil --fork-url https://bsc-testnet-rpc.publicnode.com --chain-id 97 --port 8598 --compute-units-per-second 250
FORK=http://127.0.0.1:8598 node scripts/deploy.mjs
FORK=http://127.0.0.1:8598 node scripts/live.mjs
FORK=http://127.0.0.1:8598 node scripts/live-extras.mjs
E2E_FORK=http://127.0.0.1:8598 npx playwright test fork extras     # after a build with the fork's addresses
node scripts/sync.mjs     # puts the real addresses back
```

Encryption proofs on a fork are real. Decryption can't work there, because Zama's network has never seen the fork's transactions. Public nodes block heavy traffic, so keep the request limit.
