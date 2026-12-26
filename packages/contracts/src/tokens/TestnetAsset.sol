// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// TEST TOKEN. No monetary value. Only the CipherFi faucet can mint it.
contract TestnetAsset is ERC20 {
    uint8 private immutable _dec;
    address public immutable faucet;
    uint256 public immutable cap;

    error OnlyFaucet();
    error CapReached();

    constructor(string memory n, string memory s, uint8 dec, address faucet_) ERC20(n, s) {
        _dec = dec;
        faucet = faucet_;
        cap = 1e9 * 10 ** dec; // keeps every encrypted value far below 64 bits
    }

    function decimals() public view override returns (uint8) { return _dec; }

    function mint(address to, uint256 amount) external {
        if (msg.sender != faucet) revert OnlyFaucet();
        if (totalSupply() + amount > cap) revert CapReached();
        _mint(to, amount);
    }
}
