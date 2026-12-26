// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CipherMargin} from "../src/core/CipherMargin.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {ICipherObligor} from "../src/interfaces/ICipher.sol";

/// Random sequences of every money-moving action by three users, with time and prices moving.
contract SolvencyTest is Base {
    function testFuzz_booksBalance(uint256 seed) public {
        for (uint256 i; i < 14; ++i) {
            seed = uint256(keccak256(abi.encode(seed, i)));
            address u = [alice, bob, carol][seed % 3];
            uint64 v = uint64((seed >> 8) % 3_000e6);
            uint256 k = (seed >> 80) % 9;
            if (k == 0) _supply(u, v);
            else if (k == 1) _withdraw(u, v);
            else if (k == 2) _deposit(u, v % 5e6);
            else if (k == 3) _borrow(u, v);
            else if (k == 4) _repay(u, v);
            else if (k == 5) _uncollateral(u, v % 5e6);
            else if (k == 6) _liquidate(u, u == alice ? bob : alice, v);
            else if (k == 7) { vm.warp(block.timestamp + 10 minutes + (seed >> 100) % 12 hours); feed.set(int256(300e8 + (seed >> 120) % 400e8)); }
            else { vm.warp(block.timestamp + 10 minutes); feed.set(feed.answer()); _band(); }
        }
        _check();
    }
    function _check() internal {
        address[3] memory us = [alice, bob, carol];
        uint256 coll; uint256 debt; uint256 claims; uint256 usd;
        for (uint256 i; i < 3; ++i) { coll += _coll(us[i]); debt += _debt(us[i]); claims += _supplied(us[i]); usd += _usd(us[i]); }
        uint256 cash = _usd(address(s.lend));
        assertEq(_bnb(address(s.margin)), coll, "collateral fully backed");
        assertEq(usd + cash, 15_000e6, "no money created");
        // Rates are set from the last proven band, so utilisation can fall afterwards. The most that can
        // overpay is one day of the top supply rate: 20.25% / 365 = 0.0555% of claims.
        assertGe(cash + debt + claims * 6 / 10_000 + 20, claims, "suppliers covered");
    }

    /// A second module with a claim on the same collateral: one deposit can never back two debts.
    function test_twoModulesCannotShareTheSameCollateral() public {
        CipherMargin m = new CipherMargin(IERC7984(address(s.cBNB)));
        FakeObligor a = new FakeObligor(m); FakeObligor b = new FakeObligor(m);
        m.addModule(address(a), 3); m.addModule(address(b), 3); m.lockModules();
        vm.prank(alice); s.cBNB.setOperator(address(m), FOREVER);
        (externalEuint64 x, bytes memory p) = encryptUint64(5e6, address(m), alice);
        vm.prank(alice); m.deposit(x, p);
        a.claim(alice, 3e6); b.claim(alice, 3e6); // the second only finds 2 left
        assertEq(plaintextOf(a.held(alice)), 3e6); assertEq(plaintextOf(b.held(alice)), 0);
        (x, p) = encryptUint64(MAX, address(m), alice);
        vm.prank(alice); m.withdraw(x, p);
        assertEq(_bnb(alice), 2e6);
    }
}

contract FakeObligor is CipherBase, ICipherObligor {
    CipherMargin immutable m;
    mapping(address => euint64) public held;
    constructor(CipherMargin m_) { m = m_; }
    function claim(address u, uint64 v) external {
        euint64 free = m.availableFor(u);
        held[u] = FHE.select(FHE.ge(free, v), FHE.asEuint64(v), FHE.asEuint64(0));
        FHE.allowThis(held[u]);
    }
    function requiredCollateral(address u) external returns (euint64 h) {
        h = FHE.isInitialized(held[u]) ? held[u] : FHE.asEuint64(0);
        FHE.allowTransient(h, msg.sender);
    }
}
