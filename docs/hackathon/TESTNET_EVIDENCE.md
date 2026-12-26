# Testnet evidence

Written by apps/web/scripts/live.mjs on 2026-12-26T10:50:41.462Z. Chain 97, real Zama coprocessor and KMS.

**21 checks passed, 0 failed.** Amounts are raw values with 6 decimals, so 500000000 is 500.

| Check | Result | |
|---|---|---|
| Stranger opens someone else's Passport | refused (NotAuthorized) | pass |
| Stranger opens a revoked Passport | refused (NotValid) | pass |
| Alice reads her collateral (ctBNB, 6 decimals) | 4000000 | pass |
| Over-limit loan confirmed but moved | 0 | pass |
| Strategy repaid | 20000000 | pass |
| Invoice settled (1 = paid in full) | 1 | pass |
| Alice's loan paid out | 500000000 | pass |
| Savings goal reached (1 = yes) | 1 | pass |
| Verifier reads the Passport answer (1 = yes) | 1 | pass |
| Bob reads the failing Passport answer (0 = no) | 0 | pass |
| Swap filled for Alice | 100000000 | pass |
| Bob reads the payment he received | 25000000 | pass |
| Zama's on-chain access list lets stranger read Alice's collateral | false | pass |
| Zama's on-chain access list lets verifier read Alice's collateral | false | pass |
| Zama's on-chain access list lets alice read Alice's collateral | true | pass |
| Verifier decrypts Alice's collateral | refused (not authorized to decrypt) | pass |
| Stranger decrypts Alice's collateral | refused (not authorized to decrypt) | pass |
| Stranger decrypts the Passport answer | refused (not authorized to decrypt) | pass |
| Unshield paid out to Alice | 0x8101195BDC94c274b658F4c38B29CF42720e3676 | pass |
| Unshielded amount | 5000000 | pass |
| Pool usage band, 0 to 5 | 0 | pass |

## Test wallets

| Who | Address |
|---|---|
| alice | [0x8101195BDC94c274b658F4c38B29CF42720e3676](https://testnet.bscscan.com/address/0x8101195BDC94c274b658F4c38B29CF42720e3676) |
| bob | [0x94BFB5900f49785a0551FbDE0B922e5Aa8fF60Cc](https://testnet.bscscan.com/address/0x94BFB5900f49785a0551FbDE0B922e5Aa8fF60Cc) |
| verifier | [0x03d0262efB87886CF1831801501281A0A01eA325](https://testnet.bscscan.com/address/0x03d0262efB87886CF1831801501281A0A01eA325) |
| stranger | [0x17Aa53974CcEA88E824918D4b36dF69d685e142F](https://testnet.bscscan.com/address/0x17Aa53974CcEA88E824918D4b36dF69d685e142F) |

## Transactions

| Who | Action | Block | Gas | Transaction |
|---|---|---|---|---|
| alice | claim test tokens | 150711847 | 144297 | [0xc4bcc5d76d…](https://testnet.bscscan.com/tx/0xc4bcc5d76ddf0f330da722605227f9ec372d77abc7e64fbcee8710405dd26a76) |
| bob | claim test tokens | 150711848 | 144297 | [0xa1029a4656…](https://testnet.bscscan.com/tx/0xa1029a4656e8b8a2f2cbcaade15e6de9e2adc218ad17abe4b40a22a4e0f445da) |
| alice | approve tBNBx | 150711850 | 46366 | [0x908091b58e…](https://testnet.bscscan.com/tx/0x908091b58e7b0ec883d19ace85b5e82ed3bf1e4fc2129b5339aee9a7fc3d67ee) |
| bob | approve USDCMock | 150711867 | 46892 | [0x93c262b600…](https://testnet.bscscan.com/tx/0x93c262b60055240e4fef65af5df7072b2f5218f1759a2e7c6528883328fc22cb) |
| alice | shield tBNBx | 150711867 | 370811 | [0x7cecb01ceb…](https://testnet.bscscan.com/tx/0x7cecb01cebf2852b259ea7d83729f9f800eae9cf5e8182e27009fa252859a8ad) |
| bob | shield USDCMock | 150711960 | 379761 | [0x253f7ccbda…](https://testnet.bscscan.com/tx/0x253f7ccbdafbe6cdcccab80d80fe679bbe95db9848ea630bd50a20747e9f97f9) |
| alice | allow collateral | 150711960 | 46217 | [0xf60dc2d90a…](https://testnet.bscscan.com/tx/0xf60dc2d90a00e9e807219be6243b96cfe7fb1d55cdacd42643b9c8838aedff48) |
| bob | allow lending | 150711965 | 51210 | [0x73ba6cc291…](https://testnet.bscscan.com/tx/0x73ba6cc29152dced5b47f470e7cad2f91990a90173cc0aa1f856b1af3c703236) |
| alice | deposit encrypted collateral | 150712166 | 693126 | [0x139afe92c7…](https://testnet.bscscan.com/tx/0x139afe92c7c258a92ccbda1bfd9b26e97e2b0f685c5cc0c95d569f2b6b8641cf) |
| bob | supply encrypted cUSDC | 150712033 | 819489 | [0x24fa959125…](https://testnet.bscscan.com/tx/0x24fa9591259c8d712e9433aba8c686e3fbaf50bac98667eb135663fe59c59158) |
| bob | create encrypted invoice | 150712853 | 540141 | [0x14546a84df…](https://testnet.bscscan.com/tx/0x14546a84df44b0d9ebe2091803793f92c213f2c47a79da4062c351fafba71ef3) |
| alice | borrow encrypted cUSDC | 150712926 | 1167021 | [0x5318128470…](https://testnet.bscscan.com/tx/0x531812847048879d87002738fa3e18ea18852361f2b676e8acba8ac77d3e36a3) |
| alice | try to borrow over the limit | 150712973 | 1081633 | [0x6be73cc594…](https://testnet.bscscan.com/tx/0x6be73cc594c052554ff65276b20e1d462c82cf9b3c6b58ed1123f3fe5acfa70c) |
| alice | issue Passport to the verifier | 150712979 | 608788 | [0x898111fde4…](https://testnet.bscscan.com/tx/0x898111fde4ecd3a572185a83694d43d3ca983d2c5fa6cfb0829c3788a51c8e4f) |
| alice | issue a Passport she fails | 150712984 | 427686 | [0x38a9c5ae03…](https://testnet.bscscan.com/tx/0x38a9c5ae03c30c18f5c9888f9387c7880d597cfa5ac5514afeac3b143c6e9ed6) |
| alice | issue a Passport to revoke | 150712990 | 427674 | [0x6c6d10d7fb…](https://testnet.bscscan.com/tx/0x6c6d10d7fb43aab5d8fce244a4750abb1387ec662b11f488301f8f76a3c6143e) |
| alice | revoke it before it is opened | 150712995 | 30085 | [0xfeb6088c26…](https://testnet.bscscan.com/tx/0xfeb6088c26dd35b918391a1c683ea4f220e2d138e0c5a61206c557786abe20da) |
| alice | issue Prime to the swap | 150713000 | 624962 | [0xaf4dbf69a1…](https://testnet.bscscan.com/tx/0xaf4dbf69a1ae584917054896ab2f68638a960cd2b8b16b08d052ef44f57d2ae5) |
| verifier | open the Passport | 150713029 | 85112 | [0x1006246211…](https://testnet.bscscan.com/tx/0x10062462111ce8138e8d7a47f94c1adc0d6e3865bbc2b3002de133d45a70748e) |
| bob | open the failing Passport | 150713029 | 85112 | [0xcf8ab4b13d…](https://testnet.bscscan.com/tx/0xcf8ab4b13d0436a119ca21362b15c4b74a786eb78a0ec13cb8e07a11874a1f5b) |
| alice | allow swap | 150713060 | 51210 | [0x88a37e01b7…](https://testnet.bscscan.com/tx/0x88a37e01b7b985420686788de3c6445060cfa9c5d32787e3060766f26ed2be91) |
| alice | allow payments | 150713065 | 51210 | [0x5c4dd2b858…](https://testnet.bscscan.com/tx/0x5c4dd2b85827a59a05f7a2f254189e674894d986d8feca4e38bce4e26a2be780) |
| alice | allow vault | 150713074 | 51210 | [0xfe22354ca3…](https://testnet.bscscan.com/tx/0xfe22354ca38ba36dfec80bf6601c389edebb3860174594709b28ae398da8e8b8) |
| alice | allow strategies | 150713078 | 51210 | [0x1bac340253…](https://testnet.bscscan.com/tx/0x1bac340253d27865513affb7a5270d3759742d3295c0551448ebf963196c14f5) |
| alice | send encrypted payment to Bob | 150713122 | 556492 | [0x07a1c11815…](https://testnet.bscscan.com/tx/0x07a1c11815121d1a54122e355a284bded82051940c805ffcb647c35618cc4aed) |
| alice | swap with Prime attached | 150713167 | 1513119 | [0xa9fab6178a…](https://testnet.bscscan.com/tx/0xa9fab6178a610f45501862e978ab8b141f12900b6cee0df978027c83c4ae61d3) |
| alice | pay the invoice | 150713172 | 714537 | [0xb0bd175543…](https://testnet.bscscan.com/tx/0xb0bd1755432166590abd6e75046220119acf9e9565d3359284a20c30853810ca) |
| alice | create encrypted goal | 150713217 | 397607 | [0x9d628ff063…](https://testnet.bscscan.com/tx/0x9d628ff06316687e73e95f8a898b6c4c43c419ec81d843b6eff2dec0d6012386) |
| alice | save to the goal | 150713313 | 1324285 | [0xff50790134…](https://testnet.bscscan.com/tx/0xff50790134f25bb01cac31822be4e1b8701b80d7aa3da2d4027af26464d4e446) |
| alice | check the goal | 150713318 | 288985 | [0xf2211a75fa…](https://testnet.bscscan.com/tx/0xf2211a75faaed6ed4edbae57f50ddc82d7b8f8ec2216ddcd9ad5fe43ed0dfa8d) |
| alice | approve a repay strategy | 150713412 | 532962 | [0x2af736a7ce…](https://testnet.bscscan.com/tx/0x2af736a7cef6ff03625ab05a75f39a5e668254a6fb881fd4edd4238e67e3ae8f) |
| stranger | run Alice's strategy as keeper | 150713417 | 1351437 | [0xcac374287a…](https://testnet.bscscan.com/tx/0xcac374287af23f100d0dcdec7e6354be6477c9d440532b39815cad6981d3fafb) |
| alice | request unshield | 150713534 | 598533 | [0x3eb8ca6fcf…](https://testnet.bscscan.com/tx/0x3eb8ca6fcf5bc613e45193073482761d081fe78d73e9ce4799e4c50831095e84) |
| public relayer | finish Alice's unshield with KMS proof | 150713566 | 406541 | [0xf87b6b804a…](https://testnet.bscscan.com/tx/0xf87b6b804ae44018038080c267ecaeb033051cf2bca7612035fc6601f1a44d7f) |
| bob | measure pool usage under encryption | 150713830 | 632431 | [0xcd0964341a…](https://testnet.bscscan.com/tx/0xcd0964341a1da6a63ea5977cbfd25099360ad77bcc7f56ae8e1a035e18d10308) |
| bob | set the rate with KMS proof | 150713867 | 386601 | [0x7a8c70a910…](https://testnet.bscscan.com/tx/0x7a8c70a910fd1b6fa20cf5fd19b79bedaf119e2d77d00e9f394d57cb1e7d7aa3) |
