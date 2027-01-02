# Deployment manifest

Deployed to BNB testnet (chain 97) on 26 December 2026, from block 150,711,492. 32 transactions, 23,086,550 gas.

The app reads these from `packages/contracts/deployments/97.json`, which is written only after every address has code on chain.

| Contract | Address | Transaction |
|---|---|---|
| Capital Passport | [`0x5EE1CA24fc1Cd5d5A5572498C3EBb686e5eAa919`](https://testnet.bscscan.com/address/0x5EE1CA24fc1Cd5d5A5572498C3EBb686e5eAa919) | [created](https://testnet.bscscan.com/tx/0xb10e4b7dfeb4897d4c0f5376f1b4b1b1bd4010094ba9c833d27e56773329337c) |
| Cipher Margin | [`0x1d090b41d4FfAf8115894e59A72eA55f7fA8F3b4`](https://testnet.bscscan.com/address/0x1d090b41d4FfAf8115894e59A72eA55f7fA8F3b4) | [created](https://testnet.bscscan.com/tx/0x27257d82a0c77c93233eeab82bc00d6de53e7338745e7ea316fde9e431f69f87) |
| Cipher Lend | [`0x3da9b389876A40De986cED2C3EB9089fA9063D2a`](https://testnet.bscscan.com/address/0x3da9b389876A40De986cED2C3EB9089fA9063D2a) | [created](https://testnet.bscscan.com/tx/0x391a4944b531647b88a50f42de071840e2850b38f8b57dc9a6890b7008977e4b) |
| Cipher Vault | [`0x8c7d76E777e12C5d1b2656c78DeeB40a37a81dD4`](https://testnet.bscscan.com/address/0x8c7d76E777e12C5d1b2656c78DeeB40a37a81dD4) | [created](https://testnet.bscscan.com/tx/0xdfa889603f14572cdd52df1b8ad4507d6e9a8543edbf583c87a71634936c1043) |
| Cipher Swap | [`0x2Be2f591Fb4e12131Ee584Ecdf69f0d7F1779A1e`](https://testnet.bscscan.com/address/0x2Be2f591Fb4e12131Ee584Ecdf69f0d7F1779A1e) | [created](https://testnet.bscscan.com/tx/0x3ebde3072c7eec7db94377b6fe5c2aac64af0bfe1d5483ae4d8c3e96cf9f3455) |
| Cipher Pay | [`0x279d63611D0343c63A02D8cE75B21eBeA5fC8246`](https://testnet.bscscan.com/address/0x279d63611D0343c63A02D8cE75B21eBeA5fC8246) | [created](https://testnet.bscscan.com/tx/0x86dc1dba84dcfc38e1656efd05e6ebb4034a9a467c2fa371ff8c1e04da18bfe0) |
| Cipher Pilot | [`0x8A8bB0ac20Ab4F95dcbbD91E7e45A7d1741BE9E4`](https://testnet.bscscan.com/address/0x8A8bB0ac20Ab4F95dcbbD91E7e45A7d1741BE9E4) | [created](https://testnet.bscscan.com/tx/0x62502578720c48e2f5c7ab7013e6e8c9686806745238a766d201a08561efb452) |
| Price oracle | [`0xE1cb76ff86c60530199e3db02112939df7EA324B`](https://testnet.bscscan.com/address/0xE1cb76ff86c60530199e3db02112939df7EA324B) | [created](https://testnet.bscscan.com/tx/0x53ec9019eb1f64ff44be107b84942c5a803b21b604b64d67438f2247da95be68) |
| Faucet | [`0x001CD93289F1c038CA53795cA97B6557Ab4f39ad`](https://testnet.bscscan.com/address/0x001CD93289F1c038CA53795cA97B6557Ab4f39ad) | [created](https://testnet.bscscan.com/tx/0x15f84b50bc076e3e1c5e0d47c2d89f7f642adffa201183e5253aa9714e88acb3) |
| ctBNB (ERC-7984) | [`0x270FcC9Bd5f575630Ace49eF6498549e129f79ec`](https://testnet.bscscan.com/address/0x270FcC9Bd5f575630Ace49eF6498549e129f79ec) | [created](https://testnet.bscscan.com/tx/0xcd9ff51d4773383dead2684a2007dd50a8419525b5c23dd7f4297acb3c75fd99) |
| ctUSDT (ERC-7984) | [`0xF4374A94f1820BaE08b89b7850838517fdE55d1b`](https://testnet.bscscan.com/address/0xF4374A94f1820BaE08b89b7850838517fdE55d1b) | [created](https://testnet.bscscan.com/tx/0xe83f9ee3c0c4fc067b7bf7af30a5098c102ea9ba5e6a10d96251b77bb2193341) |
| tBNBx | [`0xb4A464F42e453d4Cd2068c91FE2F88bEA8C887F3`](https://testnet.bscscan.com/address/0xb4A464F42e453d4Cd2068c91FE2F88bEA8C887F3) | [created](https://testnet.bscscan.com/tx/0x15f84b50bc076e3e1c5e0d47c2d89f7f642adffa201183e5253aa9714e88acb3) |
| tUSDT | [`0xE43bDade641D0bceb180cd58F4Ae5C73B8edbdF3`](https://testnet.bscscan.com/address/0xE43bDade641D0bceb180cd58F4Ae5C73B8edbdF3) | [created](https://testnet.bscscan.com/tx/0x15f84b50bc076e3e1c5e0d47c2d89f7f642adffa201183e5253aa9714e88acb3) |

## Added on 29 December 2026

Loans, the team treasury and sealed sales, from block 151,291,944. 3 transactions, 6,666,003 gas. The contracts above weren't called or changed.

| Contract | Address | Transaction |
|---|---|---|
| Cipher Loans | [`0xc8b10Aa8456C7038cF7CE0B1CDFb43cd9FC78a97`](https://testnet.bscscan.com/address/0xc8b10Aa8456C7038cF7CE0B1CDFb43cd9FC78a97) | [created](https://testnet.bscscan.com/tx/0x179c783a5b33e748fa24531dce945c377ab904352e85f48ce661cdd56475bb32) |
| Cipher Treasury | [`0xeA9A5374a6EDce99F2f91766A707224A725056e8`](https://testnet.bscscan.com/address/0xeA9A5374a6EDce99F2f91766A707224A725056e8) | [created](https://testnet.bscscan.com/tx/0x5986952a446699d0d296d105495bab5d648a3c87669ca7c8c673e4ddb8328a74) |
| Cipher Sale | [`0xaa9F4BDd9F20AB3bD8195B91a23a517c114F08Fc`](https://testnet.bscscan.com/address/0xaa9F4BDd9F20AB3bD8195B91a23a517c114F08Fc) | [created](https://testnet.bscscan.com/tx/0xb7ecb68d83e67997ab93b8613c6a8ac5011fa721721734fdb735e1488c06ea5c) |

## Added on 1 January 2027

Payroll, in block 151,932,785. 1 transaction, 2,438,571 gas. The contracts above weren't called or changed.

| Contract | Address | Transaction |
|---|---|---|
| Cipher Payroll | [`0xA34B51FB0158f40220eD1C64070361251D7f5F01`](https://testnet.bscscan.com/address/0xA34B51FB0158f40220eD1C64070361251D7f5F01) | [created](https://testnet.bscscan.com/tx/0xda6cd76275ecac441dea64f261e2d7a10c797db74289fc4f3b5316d2461a5176) |

Later the same day, the launchpad and the game, from block 151,953,817. 3 transactions, 8,998,411 gas. The contracts above weren't called or changed.

| Contract | Address | Transaction |
|---|---|---|
| Cipher Launch | [`0xDE3A351926d56A4C7AB8A618Bf8433B852422Df4`](https://testnet.bscscan.com/address/0xDE3A351926d56A4C7AB8A618Bf8433B852422Df4) | [created](https://testnet.bscscan.com/tx/0x584fceff2329789aefe92b217647ad3e516a5f7d6fe6c383461191ab485610d2) |
| Cipher Mint, which creates the launched tokens | [`0xFF2736a4B2c3e875eC631f0cD362749876681343`](https://testnet.bscscan.com/address/0xFF2736a4B2c3e875eC631f0cD362749876681343) | [created](https://testnet.bscscan.com/tx/0xf52c168ad633d38d8762239e8f3ce05be14a0add50412cf8b0d1f4af4a393093) |
| Cipher Duel | [`0x775EE542129C885f13E6D0E194832D92d80E84A0`](https://testnet.bscscan.com/address/0x775EE542129C885f13E6D0E194832D92d80E84A0) | [created](https://testnet.bscscan.com/tx/0xf0c1090971934cc2ca9b62b862128a0771bd311a85297855e67370fefb29a0a9) |

Deployer: [`0xDf8eFcC6d958821196Da1B5C3167E64f048405F4`](https://testnet.bscscan.com/address/0xDf8eFcC6d958821196Da1B5C3167E64f048405F4), a throwaway testnet wallet.

Source code isn't verified on BscScan yet. That needs an API key.

## External contracts used

Checked on chain 97 on 26 December 2026.

| Contract | Address |
|---|---|
| USDCMock | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` |
| cUSDCMock (ERC-7984) | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| Zama wrapper registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| Chainlink BNB / USD | `0x2514895c72f50D8bd4B4F9b1110F0D6bD2c97526` |

Zama's core contract addresses and versions are in [FHE integration](../privacy/FHE_INTEGRATION.md).
