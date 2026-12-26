// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// ERC-7984 wrapper around a test ERC-20. OpenZeppelin's implementation, unchanged.
contract CipherWrapper is ZamaBscConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 token, string memory n, string memory s) ERC7984(n, s, "") ERC7984ERC20Wrapper(token) {}
}
