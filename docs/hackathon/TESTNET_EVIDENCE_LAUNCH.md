# Testnet evidence: launchpad

Written by apps/web/scripts/live-launch.mjs on 2027-01-01T22:23:20.178Z. Chain 97, real Zama coprocessor and KMS.

**23 checks passed, 0 failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.

| Check | Result | |
|---|---|---|
| Bob reads his own order | 20000000 | pass |
| Alice, who created the token, can't read Bob's order | refused (not authorized to decrypt) | pass |
| The opened total | 60000000 | pass |
| Half of what Alice didn't keep is sold | 490000000000 | pass |
| Bob got a third of it | 163333333333 | pass |
| The verifier got half | 244999999999 | pass |
| Alice got a sixth, and the 2% everyone was shown | 101666666666 | pass |
| A seller and a buyer look the same: both sides of both orders are encrypted | true | pass |
| The verifier can't tell what Bob sold | refused (not authorized to decrypt) | pass |
| A made-up total is refused | KMSInvalidSigner | pass |
| The round's totals | 6000000,50000000000 | pass |
| The sellers' money follows from the pool and the totals | 6044500 | pass |
| And so do the buyers' tokens | 48644222020 | pass |
| Bob got the money for his tokens | 6044499 | pass |
| Alice got five sixths of what was bought | 40536851683 | pass |
| The verifier got the other sixth | 8107370336 | pass |
| The 1% fees went to Alice, who created the token | 121055 | pass |
| The stranger has them | 1000000000 | pass |
| Bob can't see the stranger's balance | refused (not authorized to decrypt) | pass |
| Nobody can read a round's total while it collects | refused (not authorized to decrypt) | pass |
| They left the stranger's balance | 600000000 | pass |
| One trader alone can't end a round they didn't agree to show | WrongState | pass |
| The stranger has everything again | 1000000000 | pass |

## Transactions

| Who | Action | Block | Gas | Transaction |
|---|---|---|---|---|
| alice | launch a token | 151953966 | 2879050 | [0xa728d87153…](https://testnet.bscscan.com/tx/0xa728d87153518f34d1cbefc53009f7c3c5d27560ce820e7fc389015712aa442c) |
| alice | put 10 into the launch | 151954057 | 828209 | [0x92786845bc…](https://testnet.bscscan.com/tx/0x92786845bc3071c8772f082127949a97a879d89b317ffcdcf9a09c1463da4c93) |
| bob | put 20 into the launch | 151954101 | 806186 | [0x41a67e32b9…](https://testnet.bscscan.com/tx/0x41a67e32b9cc645500457c0a1796dbc4769da8e11f67e5c11ce95a125b4b5621) |
| verifier | put 30 into the launch | 151954138 | 806194 | [0x1519ceb133…](https://testnet.bscscan.com/tx/0x1519ceb1339ab34cc00d23999435e65c2a8c07bbc3f0742c78804dd90997daeb) |
| bob | close the launch | 151954649 | 93016 | [0xb5c7d8b360…](https://testnet.bscscan.com/tx/0xb5c7d8b3602bf72ed08ea72e1b50a89be2f277acffe7392101c91073e4398cf3) |
| bob | settle the launch and pay everyone | 151954670 | 2410662 | [0xd0858234b2…](https://testnet.bscscan.com/tx/0xd0858234b2353c3b633e0b96f3b625c9dbb2a0eff172cef1fda3d0e67e370017) |
| bob | sell 50,000 in round 1 | 151954767 | 1418180 | [0x69ef25c6f1…](https://testnet.bscscan.com/tx/0x69ef25c6f1178c4592491ff2a36d8094ad730c3f6eec5dd64478fbeb199b37b8) |
| alice | buy for 5 in round 1 | 151954799 | 1335931 | [0x5872fd1b50…](https://testnet.bscscan.com/tx/0x5872fd1b502f45f72d0f37a57f6022280360cdfd186590d1b0ca8a410f170991) |
| verifier | buy for 1 in round 1 | 151954830 | 1335907 | [0x455ac7ae41…](https://testnet.bscscan.com/tx/0x455ac7ae4118db20a782f5ff2358c2057c75daecb88f84997ac2bdc6df199342) |
| verifier | close round 1 | 151955050 | 128894 | [0x1d7733b952…](https://testnet.bscscan.com/tx/0x1d7733b9524218ed1a7c98f2a98ff6891950320de3562a4664b6f46ad9fcfdf6) |
| verifier | settle round 1 and pay everyone | 151955468 | 3344927 | [0x942d8871f9…](https://testnet.bscscan.com/tx/0x942d8871f956a50f192c3bde16ec15141ef3a34b204647956ab27469a1fd459b) |
| alice | send 1,000 to the stranger | 151955594 | 667276 | [0x131dbb6dfb…](https://testnet.bscscan.com/tx/0x131dbb6dfba28aa418440d58bd93ca2e76f839d6a43bfa2c906667b7bef067c8) |
| stranger | allow the launchpad | 151955622 | 51210 | [0x5a50a74389…](https://testnet.bscscan.com/tx/0x5a50a74389c98df42f97a225ba4fdc68ba2fb03964b3ecdff40b7d0e42be74b8) |
| stranger | sell 400 in round 2 | 151955662 | 1479144 | [0x8bba8c9745…](https://testnet.bscscan.com/tx/0x8bba8c97455a8a5ef2ec722410660dced38c4c13d60909cccf07b34dce7e1b38) |
| stranger | take the order back | 151955696 | 925892 | [0x887da50939…](https://testnet.bscscan.com/tx/0x887da50939bb310c8e96436a45e31c128bd2c2dbac4ffa5860cb39e91920996d) |
