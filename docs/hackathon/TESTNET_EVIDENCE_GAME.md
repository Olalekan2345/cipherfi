# Testnet evidence: rock, paper, scissors

Written by apps/web/scripts/live-duel.mjs on 2027-01-01T22:27:55.105Z. Chain 97, real Zama coprocessor and KMS.

**14 checks passed, 0 failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.

| Check | Result | |
|---|---|---|
| Bob can't read Alice's move before he plays | refused (not authorized to decrypt) | pass |
| Nobody else can take Bob's place | NotAuthorized | pass |
| Bob won, and reads it | 2 | pass |
| Alice reads the same | 2 | pass |
| Now both see both moves | 0,1 | pass |
| The stranger learns nothing | refused (not authorized to decrypt) | pass |
| Alice is 5 down and Bob is 5 up | -5000000,5000000 | pass |
| Game 1 against the house: paper against paper | 0 | pass |
| and it paid | 0 | pass |
| Game 2 against the house: scissors against scissors | 0 | pass |
| and it paid | 0 | pass |
| Game 3 against the house: rock against paper | 2 | pass |
| and it paid | -1000000 | pass |
| The stake is back | 0 | pass |

## Transactions

| Who | Action | Block | Gas | Transaction |
|---|---|---|---|---|
| alice | allow the game | 151955800 | 51210 | [0x442c011632…](https://testnet.bscscan.com/tx/0x442c0116324317caef1832ccf430d61c37ac89826fe3f1a6a11c2a4042e116f0) |
| bob | allow the game | 151955804 | 51210 | [0x2f3d4f552c…](https://testnet.bscscan.com/tx/0x2f3d4f552cfaf483c97e9dd193a1d762cae1c3e67f56ebc53f56ad7c05b9ce3c) |
| stranger | allow the game | 151955809 | 51210 | [0xfc0298bce6…](https://testnet.bscscan.com/tx/0xfc0298bce6a78d0c4da8b020ea4868643703c99805ce6676fe8e4d100b1a3784) |
| alice | challenge Bob for 5 | 151955899 | 980919 | [0x90e35c1c35…](https://testnet.bscscan.com/tx/0x90e35c1c35d55fc1f25b6fa29d12c72ccd9b4553736654fe2a61c71c1442cedc) |
| bob | play paper | 151955944 | 1756097 | [0xb275c13fcf…](https://testnet.bscscan.com/tx/0xb275c13fcfed4ba620457127599b9f984135bb692ef8ded4c8df297429867879) |
| bob | give the house 40 | 151956038 | 658499 | [0x163c2ac5c7…](https://testnet.bscscan.com/tx/0x163c2ac5c76a84a05ba65549ed21c0fa09990b4ae008765025f76950ee2b676d) |
| alice | play the house, game 1 | 151956073 | 1794728 | [0xca666ce93a…](https://testnet.bscscan.com/tx/0xca666ce93ac44c9c765c8074fd9e4a5ea65a234debd78e90e6da14ad7900f063) |
| bob | play the house, game 2 | 151956149 | 1794716 | [0xe95db0e3df…](https://testnet.bscscan.com/tx/0xe95db0e3df088f989f3f37686a1df0bbd06783c7881afc9ab29402e902167dd7) |
| stranger | play the house, game 3 | 151956234 | 1811804 | [0xf403bd9b62…](https://testnet.bscscan.com/tx/0xf403bd9b62ff31e272da4535a4ae10e9d7624d91aa871a713587e3f867b4a727) |
| stranger | start a game for anyone | 151956303 | 876699 | [0xf6eef65947…](https://testnet.bscscan.com/tx/0xf6eef65947e6c5c6f408c32d2045a5ff0cbf5f747b4e63bf8d677cc5eedbe747) |
| stranger | call it off | 151956308 | 404175 | [0x1b11b229d8…](https://testnet.bscscan.com/tx/0x1b11b229d8566594db3009edf321ac2074b5fe4fc08efd856805ae561b65ebbf) |
