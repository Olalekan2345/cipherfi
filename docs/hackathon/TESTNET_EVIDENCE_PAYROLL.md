# Testnet evidence: payroll

Written by apps/web/scripts/live-payroll.mjs on 2027-01-01T19:36:31.661Z. Chain 97, real Zama coprocessor and KMS.

**15 checks passed, 0 failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.

| Check | Result | |
|---|---|---|
| Bob reads his own pay | 100000000 | pass |
| Alice reads everyone's | 100000000,40000000,25000000 | pass |
| Bob can't read the verifier's pay | refused (not authorized to decrypt) | pass |
| Bob can't collect before payday | TooSoon | pass |
| Bob gets his usual pay | 100000000 | pass |
| The verifier gets theirs in the same transaction | 40000000 | pass |
| The third person gets theirs from Alice | 25000000 | pass |
| Collecting twice moves | 0 | pass |
| The next payday is a week later | 604800 | pass |
| Bob gets the bonus | 12500000 | pass |
| The stranger can't join the bonus | TooSoon | pass |
| A payment Alice can't cover moves | 0 | pass |
| and the record shows both sides the gap | 900000000000,0,0 | pass |
| Alice can't pay someone who left | BadInput | pass |
| They still read their old payslip | 40000000 | pass |

## Transactions

| Who | Action | Block | Gas | Transaction |
|---|---|---|---|---|
| alice | claim test tokens | 151932851 | 75897 | [0x7202288495…](https://testnet.bscscan.com/tx/0x72022884957c9db6446a17de1e6264e2f330e8d9d003ccf4eff820752e9daec0) |
| alice | approve for cUSDC | 151932856 | 46892 | [0x5395438ac1…](https://testnet.bscscan.com/tx/0x5395438ac1d0e4e1cf6e4553817bf2884081ab24a0a8f1b4348a1d666bf1e41c) |
| alice | encrypt to cUSDC | 151932860 | 354360 | [0x1eeae4247e…](https://testnet.bscscan.com/tx/0x1eeae4247e6ed1bb5efac6985bf4edcfe1efaa97740eced11080be3ee1e3cc23) |
| alice | allow payroll | 151932868 | 51210 | [0x5aa9c8ce51…](https://testnet.bscscan.com/tx/0x5aa9c8ce5179d71ce605779835f7c0b251ce7dc757c06b8b01c89472490b6880) |
| alice | create a payroll for three people | 151932965 | 1119788 | [0xa44012d0c8…](https://testnet.bscscan.com/tx/0xa44012d0c8a9bc5359c3955de3112fc6ce0f6efc15da05d7a414dfa900049663) |
| bob | collect pay for two people | 151933352 | 1092128 | [0x30e7add4ad…](https://testnet.bscscan.com/tx/0x30e7add4ad2a5df4d139c29eb50b60103cc89c847ce7d76edbcc9fea2ff92a49) |
| alice | pay the third person | 151933357 | 569167 | [0x1fc0d1f97b…](https://testnet.bscscan.com/tx/0x1fc0d1f97bf48b6765353f0739bd609fe2ae06550e76e992b506d53201a45c3c) |
| bob | try to collect again | 151933361 | 578647 | [0xca2bd99cca…](https://testnet.bscscan.com/tx/0xca2bd99ccafc9f7a9f9849182ff34e519114194ac8a1a45c5f629b8b54e9e3a3) |
| alice | pay a bonus of 12.5 | 151933429 | 853400 | [0x071728b5f1…](https://testnet.bscscan.com/tx/0x071728b5f102cffea5ef3e2fda194628fb42ff70aef1a99bc116669c21ac46c4) |
| alice | pay more than Alice has | 151933480 | 853412 | [0xb202dff6eb…](https://testnet.bscscan.com/tx/0xb202dff6ebfb62c13b2566dcca67b66833574e41b0c5406d4ba4cbf403d270d4) |
| alice | take the verifier off | 151933526 | 32375 | [0xfd851a714f…](https://testnet.bscscan.com/tx/0xfd851a714f3b25b29f04402934bd4b8b005d4b7df5f44cb6ef2d961b27b4bf2f) |
