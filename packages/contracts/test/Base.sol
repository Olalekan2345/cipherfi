// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherDeployer} from "../script/CipherDeployer.sol";
import {CipherWrapper} from "../src/tokens/CipherWrapper.sol";
import {IAggregatorV3} from "../src/oracle/CipherPriceOracle.sol";

contract MockUSDC is ERC20("USD Coin Mock", "USDCMock") {
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 v) external { _mint(to, v); }
}

contract MockFeed is IAggregatorV3 {
    int256 public answer = 500e8;
    uint256 public updatedAt = block.timestamp;
    function decimals() external pure returns (uint8) { return 8; }
    function set(int256 a) external { answer = a; updatedAt = block.timestamp; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) { return (1, answer, updatedAt, updatedAt, 1); }
}

abstract contract Base is TestFhevm, CipherDeployer {
    uint48 constant FOREVER = type(uint48).max;
    uint64 constant MAX = type(uint64).max;

    Suite s;
    MockUSDC usdc;
    MockFeed feed;
    CipherWrapper wUSDC;
    address alice; uint256 aliceKey;
    address bob; uint256 bobKey;
    address carol; uint256 carolKey;

    function setUp() public virtual override {
        super.setUp();
        vm.warp(1_798_000_000);
        disableHCULimits(); // setup only; HCU tests put the limits back by measuring each call
        (alice, aliceKey) = makeAddrAndKey("alice");
        (bob, bobKey) = makeAddrAndKey("bob");
        (carol, carolKey) = makeAddrAndKey("carol");
        usdc = new MockUSDC();
        feed = new MockFeed();
        wUSDC = new CipherWrapper(IERC20(address(usdc)), "Confidential USDC (Mock)", "cUSDCMock");
        s = _deployAll(address(usdc), IERC7984(address(wUSDC)), feed, 6 hours);
        address[3] memory us = [alice, bob, carol];
        for (uint256 i; i < 3; ++i) _onboard(us[i]);
    }

    /// Claims the faucet, shields everything and approves every module.
    function _onboard(address u) internal {
        vm.startPrank(u);
        s.faucet.claim();
        IERC20 b = IERC20(address(s.faucet.tBNB()));
        IERC20 t = IERC20(address(s.faucet.tUSDT()));
        b.approve(address(s.cBNB), type(uint256).max);
        t.approve(address(s.cUSDT), type(uint256).max);
        usdc.approve(address(wUSDC), type(uint256).max);
        s.cBNB.wrap(u, 5e18);
        s.cUSDT.wrap(u, 5_000e6);
        wUSDC.wrap(u, 5_000e6);
        s.cBNB.setOperator(address(s.margin), FOREVER);
        address[6] memory ops = [address(s.lend), address(s.vault), address(s.pay), address(s.pilot), address(s.swap), address(s.margin)];
        for (uint256 i; i < 6; ++i) {
            wUSDC.setOperator(ops[i], FOREVER);
            s.cBNB.setOperator(ops[i], FOREVER);
            s.cUSDT.setOperator(ops[i], FOREVER);
        }
        vm.stopPrank();
    }

    function _bal(IERC7984 t, address u) internal returns (uint64) {
        euint64 h = t.confidentialBalanceOf(u);
        return euint64.unwrap(h) == 0 ? 0 : plaintextOf(h);
    }
    function _usd(address u) internal returns (uint64) { return _bal(s.cUSDC, u); }
    function _bnb(address u) internal returns (uint64) { return _bal(IERC7984(address(s.cBNB)), u); }
    function _val(euint64 h) internal returns (uint64) { return euint64.unwrap(h) == 0 ? 0 : plaintextOf(h); }
    function _coll(address u) internal returns (uint64) { return _val(s.margin.collateralOf(u)); }
    function _debt(address u) internal returns (uint64) {
        (, uint256 bi) = s.lend.indexes();
        return uint64((uint256(_val(s.lend.scaledDebtOf(u))) * bi + 1e27 - 1) / 1e27);
    }
    function _supplied(address u) internal returns (uint64) {
        (uint256 si,) = s.lend.indexes();
        return uint64(uint256(_val(s.lend.sharesOf(u))) * si / 1e27);
    }

    function _deposit(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.margin), u);
        vm.prank(u); s.margin.deposit(a, p);
    }
    function _uncollateral(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.margin), u);
        vm.prank(u); s.margin.withdraw(a, p);
    }
    function _supply(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.lend), u);
        vm.prank(u); s.lend.supply(a, p);
    }
    function _withdraw(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.lend), u);
        vm.prank(u); s.lend.withdraw(a, p);
    }
    function _borrow(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.lend), u);
        vm.prank(u); s.lend.borrow(a, p);
    }
    function _repay(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.lend), u);
        vm.prank(u); s.lend.repay(a, p);
    }
    function _liquidate(address by, address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.lend), by);
        vm.prank(by); s.lend.liquidate(u, a, p);
    }
    function _band() internal {
        s.lend.requestBand();
        (uint8 b, bytes memory proof) = decryptPublicWithSignatures(s.lend.pendingBand());
        s.lend.settleBand(b, proof);
    }
    function _two(uint64 a, uint64 b, address c, address u) internal returns (externalEuint64 x, externalEuint64 y, bytes memory p) {
        EncryptedInput memory e = encryptValues(TypedValue(5, a), TypedValue(5, b), c, u);
        x = externalEuint64.wrap(e._h[0]); y = externalEuint64.wrap(e._h[1]); p = e._ip;
    }
}
