# How CipherFi uses Zama FHEVM

Every private number in CipherFi is an `euint64` or `ebool` handle. Contracts hold handles, never plaintext.

## Versions

| Package | Version |
|---|---|
| `@fhevm/solidity` | 0.14.9 |
| `@fhevm/forge` (tests only) | 0.14.2 |
| `@openzeppelin/confidential-contracts` | 0.5.3 |
| `@openzeppelin/contracts` | 5.6.1 |
| `@zama-fhe/sdk`, `@zama-fhe/react-sdk` | 3.10.0 |

`@openzeppelin/confidential-contracts` declares `@fhevm/solidity` 0.11.1 as its peer. CipherFi compiles and tests it against 0.14.9, which matches the contracts live on BNB testnet.

## Zama contracts on BNB testnet

Read from chain on 26 December 2026.

| Contract | Address | Version |
|---|---|---|
| ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` | 0.5.0 |
| FHEVMExecutor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` | 0.6.0 |
| InputVerifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` | 0.2.0 |
| KMSVerifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` | 0.4.0 |
| HCULimit | `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` | 20M per transaction, 5M in sequence |
| Wrapper registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` | Lists USDCMock and cUSDCMock |

Relayer: `https://relayer.testnet.zama.org`. No API key is needed on testnet.

## Rules the contracts follow

**No branch on a secret.** A failed limit doesn't revert, because a revert would tell everyone the limit failed. The contract selects between the amount and zero, and the transaction looks the same either way. The app decrypts what moved and tells the user when it was nothing.

**Every input is bound.** `FHE.fromExternal` checks a proof tied to one contract and one sender, so a ciphertext copied from someone else's transaction is rejected.

**Access is granted narrowly.** After an operation the contract grants itself and the owner access. A Passport verifier is granted access only inside `open()`.

**Handles passed between contracts are checked.** `FHE.isSenderAllowed` stops someone passing in a handle they can't read to learn about it from the result.

**Reading can be shared.** View access calls `delegateForUserDecryption` on Zama's access list, once per contract, bundled in one `multicall`. The viewer then decrypts with the owner's rights until the date passes or the owner ends it. It grants reading only.

**One signature reads everything.** A permit covers at most 10 contracts. Values in loans, sales, the treasury, payroll, the launchpad, launched tokens and the game are also allowed to CipherPay's address, which is already one of the 10.

**Public decryption is proven.** Unshielding and the pool usage band verify a key network signature on chain before using a plaintext.

**Division uses public numbers only.** FHE division by a ciphertext isn't supported, so limits are rearranged into multiplications by public prices and indexes (`src/libraries/CipherMath.sol`).

**Gas gets a 30% margin.** Zama meters work per block, so an FHE call can cost slightly more when mined than when estimated. The app hit this in testing: a shield transaction ran out of gas with an exact estimate.
