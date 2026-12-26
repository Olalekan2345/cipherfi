// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestnetAsset} from "./TestnetAsset.sol";

interface IMintable { function mint(address to, uint256 amount) external; }

/// One claim per wallet per day: test BNB-equivalent, test USDT and Zama's official USDC mock.
/// It never hands out native tBNB, which users need for gas.
contract CipherFaucet {
    uint256 public constant COOLDOWN = 1 days;
    uint256 public constant BNB_AMOUNT = 5e18;
    uint256 public constant USD_AMOUNT = 5_000e6;

    TestnetAsset public immutable tBNB;
    TestnetAsset public immutable tUSDT;
    IMintable public immutable usdc;
    address private immutable _deployer;
    bool public seeded;
    mapping(address => uint256) public nextClaimAt;

    event Claimed(address indexed user);
    error TooSoon(uint256 availableAt);
    error AlreadySeeded();

    constructor(IMintable usdc_) {
        usdc = usdc_;
        _deployer = msg.sender;
        tBNB = new TestnetAsset("CipherFi Test BNB (no value)", "tBNBx", 18, address(this));
        tUSDT = new TestnetAsset("CipherFi Test USDT (no value)", "tUSDT", 6, address(this));
    }

    function claim() external {
        uint256 at = nextClaimAt[msg.sender];
        if (block.timestamp < at) revert TooSoon(at);
        nextClaimAt[msg.sender] = block.timestamp + COOLDOWN;
        tBNB.mint(msg.sender, BNB_AMOUNT);
        tUSDT.mint(msg.sender, USD_AMOUNT);
        usdc.mint(msg.sender, USD_AMOUNT);
        emit Claimed(msg.sender);
    }

    /// One-off starting inventory for the swap desk. Test tokens only.
    function seed(address to, uint256 bnb, uint256 usdt) external {
        if (msg.sender != _deployer || seeded) revert AlreadySeeded();
        seeded = true;
        tBNB.mint(to, bnb);
        tUSDT.mint(to, usdt);
    }
}
