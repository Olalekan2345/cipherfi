# Testnet evidence: loans, sales, team treasury, view access

Written by apps/web/scripts/live-extras.mjs on 2026-12-29T11:29:55.981Z. Chain 97, real Zama coprocessor and KMS.

**16 checks passed, 0 failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.

| Check | Result | |
|---|---|---|
| Nothing left the team on one approval (1 = still open) | 1 | pass |
| Verifier reads Alice's collateral with her permission | true | pass |
| Verifier can't read her loan, which she didn't share | error: No active delegation from 0x8101195BDC94c274b658F4c38B29CF42720e3676 to 0x03d0262efB87886CF1831801501281A0A01eA325 for 0x279d63611D0343c63A02D8cE75B21eBeA5fC8246 | pass |
| The access list says it ended (0 = none) | 0 | pass |
| Verifier can't read after it ended | error: No active delegation from 0x8101195BDC94c274b658F4c38B29CF42720e3676 to 0x03d0262efB87886CF1831801501281A0A01eA325 for 0x1d090b41d4FfAf8115894e59A72eA55f7fA8F3b4 | pass |
| Alice's Passport says yes, so the loan arrives | 100000000 | pass |
| The stranger's says no, so they receive | 0 | pass |
| Alice tried to pay 150, and paid only what she owed | 105000000 | pass |
| Bob reads that the loan is paid back | 105000000 | pass |
| Two approvals pay the team's bill | 25000000 | pass |
| A payment over the hidden budget moves | 0 | pass |
| Bob reads what the team has left | 35000000 | pass |
| Highest bidder receives the tokens | 500000 | pass |
| The other bidder gets no tokens | 0 | pass |
| and their whole bid back | 25000000 | pass |
| Alice receives the winning price | 30000000 | pass |

## Transactions

| Who | Action | Block | Gas | Transaction |
|---|---|---|---|---|
| alice | claim test tokens | 151292078 | 92997 | [0xe45fc332d1…](https://testnet.bscscan.com/tx/0xe45fc332d1e4dca84220da16fd3a8261a08fdb80d3743a6c58eb4203ad380448) |
| bob | claim test tokens | 151292078 | 75897 | [0x76e2cd2e1d…](https://testnet.bscscan.com/tx/0x76e2cd2e1d8e9f565cf13df924dcf7e87a99ef579b600ffbedf9aa44e5ce2c40) |
| stranger | claim test tokens | 151292081 | 144297 | [0x506405e3ce…](https://testnet.bscscan.com/tx/0x506405e3cef9c64758b6efc4c32b272c5ac1fcabfe54dd3185fb4de42692d0d2) |
| stranger | approve for cUSDC | 151292085 | 46892 | [0x07969df25c…](https://testnet.bscscan.com/tx/0x07969df25c331b623e0d5debc379fab4baeb4d4294fcd9bcd8dc670faede3c9f) |
| bob | approve for cUSDC | 151292086 | 46892 | [0xc2a9f90c25…](https://testnet.bscscan.com/tx/0xc2a9f90c25863df389684bd5126108a310643551c2327d18ddf1ed09c7d60509) |
| alice | approve for cUSDC | 151292087 | 46892 | [0x0ad6b1675a…](https://testnet.bscscan.com/tx/0x0ad6b1675ab05f1303171a77fc707e375df473314a941de48f227f71f410cf0f) |
| bob | encrypt to cUSDC | 151292091 | 354360 | [0x66fff9abc8…](https://testnet.bscscan.com/tx/0x66fff9abc812f14bf15224b9576964aa573e5c471d1f67f72d4a18060415471a) |
| alice | encrypt to cUSDC | 151292092 | 354360 | [0x333602b061…](https://testnet.bscscan.com/tx/0x333602b0617fd045af364fa2f0d389eb4f5fce94f72f12dab66cee2903d64391) |
| stranger | encrypt to cUSDC | 151292094 | 379761 | [0x72ec5a8cb2…](https://testnet.bscscan.com/tx/0x72ec5a8cb246516b5353524621172cc78b36c2c33be365ff777b70f703775c6b) |
| alice | approve for ctBNB | 151292097 | 46366 | [0x2b0d65c621…](https://testnet.bscscan.com/tx/0x2b0d65c6215c0b6175403c0ce8c173c2e4d65101834edc0374e08aba7bf63566) |
| alice | encrypt to ctBNB | 151292102 | 351754 | [0x9f506c587c…](https://testnet.bscscan.com/tx/0x9f506c587c2b7bf861c0c6555b8bf34460ff463546fcdaea94401f32f80cde50) |
| bob | allow loans | 151292107 | 51210 | [0x5f20d357d1…](https://testnet.bscscan.com/tx/0x5f20d357d1056855d87fda86ee3125441752c7399a346c14fe9f3a79cc114186) |
| alice | allow loans | 151292111 | 51210 | [0xb44e18a783…](https://testnet.bscscan.com/tx/0xb44e18a783cc6c5c1d0f03a1784febe55f0dc6480cf13beb695d9766a219791e) |
| stranger | allow sales | 151292113 | 51210 | [0x11eae092e4…](https://testnet.bscscan.com/tx/0x11eae092e48a00a59ab55c39a8811092b28e0053b01978463255676af1783cd7) |
| alice | allow treasury | 151292117 | 51210 | [0xb8634d2dbd…](https://testnet.bscscan.com/tx/0xb8634d2dbd9eb086c39cc3db0e553a6a88284f0394a533a4e7769b4445b01638) |
| alice | allow sales | 151292125 | 46217 | [0xa268f7a5a8…](https://testnet.bscscan.com/tx/0xa268f7a5a8f54282f22f8c2f46f9c031759d4fb36d8e99ee826ad238ad0b7758) |
| bob | allow sales | 151292118 | 51210 | [0xb23810e8e5…](https://testnet.bscscan.com/tx/0xb23810e8e5551214e9c7b455da2f087db9c45743dc015aa236356ee59a8ec61d) |
| alice | start a sale of 0.5 ctBNB | 151292237 | 1146274 | [0x97d6d76dde…](https://testnet.bscscan.com/tx/0x97d6d76dde58a060a4194452043f13c7805d1e8ad108104a59c5d5ae25ef38ad) |
| bob | bid 30 | 151292298 | 898636 | [0xb61602587e…](https://testnet.bscscan.com/tx/0xb61602587ee55f437d1efdfe8287b953102fcfa769ab5fc5b904b0bc83320e0b) |
| stranger | bid 20 | 151292376 | 856159 | [0xc3f3c2ee37…](https://testnet.bscscan.com/tx/0xc3f3c2ee3768a43db3e829ee62bb15d363626c2de0b796a250069ceae65b59b9) |
| stranger | raise the bid by 5 | 151292446 | 834774 | [0xead08b1197…](https://testnet.bscscan.com/tx/0xead08b11977fc68afbfba16765709493112152a025572732071b7f3e4ab4ba10) |
| bob | offer alice a loan | 151292513 | 1113152 | [0x6d87b57ccc…](https://testnet.bscscan.com/tx/0x6d87b57ccce000bb3b1e20f8f11564431b97f3b4210202180d3dcbfb15219ef0) |
| bob | offer stranger a loan | 151292577 | 1053515 | [0x6cb2c94d9f…](https://testnet.bscscan.com/tx/0x6cb2c94d9f961a4edf316d71e2cd7924fbd18738c83cb6bfb7558bd3fbf95f32) |
| stranger | answer with Passport | 151292587 | 455087 | [0xa6f665dda8…](https://testnet.bscscan.com/tx/0xa6f665dda8d2fddc70f461ddb6638fb2a18ead8548620b361d83261cac410cc9) |
| alice | answer with Passport | 151292589 | 557476 | [0x5f43fbe21b…](https://testnet.bscscan.com/tx/0x5f43fbe21bc68970928f341b795c0016e4899fac0dc029cdb87cec4a4e9c7811) |
| stranger | accept the loan | 151292594 | 1168724 | [0xb9f51f1d92…](https://testnet.bscscan.com/tx/0xb9f51f1d9224f08e79f0caaabafa66bdccdf51c7e7024401da73e984d126a8b2) |
| alice | accept the loan | 151292599 | 1168724 | [0x462094a7a2…](https://testnet.bscscan.com/tx/0x462094a7a29df0f4cac6ce3aba06010a3d9b830be4b29b597979627a0571ac53) |
| alice | pay back more than is owed | 151292686 | 765632 | [0x7a9fe257f9…](https://testnet.bscscan.com/tx/0x7a9fe257f9299c5306a7ba6463ceef25ccac3e621480c146aad1f25c3c061114) |
| alice | create a team of two | 151292705 | 295216 | [0x6696a6d3c9…](https://testnet.bscscan.com/tx/0x6696a6d3c95aca360358e288b2a67e656e48667c64686ca6b2d8cdb4995bf229) |
| alice | add 60 to the team | 151292770 | 705383 | [0x5800a03585…](https://testnet.bscscan.com/tx/0x5800a0358579e33940d0e74ee5fe0f02829291bfa96e66b23c70182563cfa305) |
| alice | propose a budget of 30 | 151292837 | 532149 | [0xa225ae1568…](https://testnet.bscscan.com/tx/0xa225ae156896fbcfb18fb7145039805212852c887b824e9ec49a24319091a11c) |
| bob | approve the budget | 151292849 | 337075 | [0xb71036138a…](https://testnet.bscscan.com/tx/0xb71036138a18e4e8edac5265dec5a08fe7f122e27c054ee00839bbfd8c123268) |
| alice | propose paying 25 | 151292936 | 684581 | [0x95ec8f863a…](https://testnet.bscscan.com/tx/0x95ec8f863ab7e3311210dfc737357bb0d47ff603bdae3e2634403273c4b332d1) |
| bob | approve the payment | 151292967 | 1019902 | [0x530155f79a…](https://testnet.bscscan.com/tx/0x530155f79ab28da3aa3cc3fed6718d5eadbe56abaa7bd2579425e8bea6e597ee) |
| alice | propose paying 10 more | 151293021 | 684557 | [0x28c7b98658…](https://testnet.bscscan.com/tx/0x28c7b986581c746b69b48046a432ac8e4a41086edbf22ca184fb759f95066058) |
| bob | approve a payment over the budget | 151293027 | 1019902 | [0x4e49b73451…](https://testnet.bscscan.com/tx/0x4e49b73451f2e3432baa32d29508de6fe435f26fab1688ee60638f90c88e4b41) |
| alice | share read access | 151293039 | 55857 | [0x5463489bf0…](https://testnet.bscscan.com/tx/0x5463489bf0a80386ab4ea07b2e7de471e72cd1bbc6aad47f095419dd0932dd1c) |
| alice | end read access | 151293102 | 54410 | [0xfd54b8b2a9…](https://testnet.bscscan.com/tx/0xfd54b8b2a95ff4202d9ee935e3b0775d1d7459f321252e4d31e1576600353ffc) |
| stranger | get the sale result | 151293662 | 941140 | [0x64d3d1037d…](https://testnet.bscscan.com/tx/0x64d3d1037d19f7a384607d8de8d82edb6047b37963cf0498b005f1e06a8a7617) |
| alice | collect the price | 151293662 | 918903 | [0x99555c5b1c…](https://testnet.bscscan.com/tx/0x99555c5b1c3b77624f0c2d25e40ca39145204366e53727df9d56ec0cda3172a1) |
| bob | get the sale result | 151293662 | 941144 | [0x7d65b1b55d…](https://testnet.bscscan.com/tx/0x7d65b1b55d8b83e7b4535e2843cb157f747d609c54a4c1673d8935d85fad2a50) |
