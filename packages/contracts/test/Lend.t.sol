// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherLend} from "../src/lending/CipherLend.sol";
import {CipherMargin} from "../src/core/CipherMargin.sol";
import {CipherPriceOracle} from "../src/oracle/CipherPriceOracle.sol";

contract LendTest is Base {
    // BNB = $500, LTV 70%, liquidation 80%.
    function setUp() public override {
        super.setUp();
        _supply(bob, 4_000e6);
        _deposit(alice, 2e6); // $1,000 of collateral, so up to $700 of debt
    }

    function test_borrowWithinLimit() public {
        _borrow(alice, 700e6 - 1);
        assertEq(_usd(alice), 5_700e6 - 1);
        assertEq(_debt(alice), 700e6 - 1);
        assertEq(decrypt(s.margin.collateralOf(alice), address(s.margin), aliceKey), 2e6);
    }
    function test_borrowTooMuchMovesZero() public {
        _borrow(alice, 701e6);
        assertEq(_usd(alice), 5_000e6); assertEq(_debt(alice), 0);
        _borrow(carol, 1e6); // no collateral at all
        assertEq(_usd(carol), 5_000e6); assertEq(_debt(carol), 0);
    }
    function test_borrowCannotWrapAround() public {
        _borrow(alice, 100e6);
        _borrow(alice, MAX);
        _borrow(alice, MAX - 100e6 + 1);
        assertEq(_debt(alice), 100e6); assertEq(_usd(alice), 5_100e6);
    }
    function test_borrowSplitCannotBeatLimit() public {
        _borrow(alice, 400e6); _borrow(alice, 400e6);
        assertEq(_debt(alice), 400e6);
    }
    function test_borrowNoCashMovesZero() public {
        _withdraw(bob, 3_900e6);
        _borrow(alice, 500e6);
        assertEq(_debt(alice), 0); assertEq(_usd(alice), 5_000e6);
    }
    function test_strangersCannotReadPositions() public {
        _borrow(alice, 300e6);
        euint64 d = s.lend.scaledDebtOf(alice); euint64 c = s.margin.collateralOf(alice); euint64 b = s.lend.sharesOf(bob);
        assertEq(decrypt(d, address(s.lend), aliceKey), 300e6);
        assertEq(decrypt(b, address(s.lend), bobKey), 4_000e6);
        vm.expectRevert(); this.read(d, address(s.lend), bobKey);
        vm.expectRevert(); this.read(c, address(s.margin), bobKey);
        vm.expectRevert(); this.read(b, address(s.lend), aliceKey);
    }
    function read(euint64 h, address c, uint256 k) external returns (uint64) { return decrypt(h, c, k); }

    function test_repayPartAndAll() public {
        _borrow(alice, 600e6);
        _repay(alice, 200e6);
        assertEq(_debt(alice), 400e6);
        vm.warp(block.timestamp + 30 days); feed.set(500e8);
        uint64 owed = _debt(alice);
        assertGt(owed, 400e6);
        uint64 before = _usd(alice);
        _repay(alice, MAX); // charges only what is owed and clears the last unit
        assertEq(before - _usd(alice), owed);
        assertEq(_val(s.lend.scaledDebtOf(alice)), 0);
        _uncollateral(alice, MAX);
        assertEq(_bnb(alice), 5e6);
    }
    function test_neededCollateralCannotLeave() public {
        _borrow(alice, 350e6); // needs $500 = 1 BNB
        _uncollateral(alice, MAX);
        assertApproxEqAbs(_coll(alice), 1e6, 1); assertGe(_coll(alice), 1e6); // rounds up, never down
        assertEq(_bnb(alice) + _coll(alice), 5e6);
    }
    function test_staleOrBadPriceStopsBorrowing() public {
        vm.warp(block.timestamp + 7 hours);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(s.lend), alice);
        vm.prank(alice); vm.expectPartialRevert(CipherPriceOracle.StalePrice.selector); s.lend.borrow(a, p);
        _uncollateral(alice, MAX); // never borrowed: not blocked by the oracle
        assertEq(_bnb(alice), 5e6);
        feed.set(-1);
        vm.expectPartialRevert(CipherPriceOracle.BadPrice.selector); s.oracle.price(address(s.cBNB));
        vm.expectPartialRevert(CipherPriceOracle.UnknownAsset.selector); s.oracle.price(address(1));
    }

    // -------------------------------------------------------- liquidation
    function test_healthyCannotBeLiquidated() public {
        _borrow(alice, 600e6);
        _liquidate(carol, alice, 600e6);
        assertEq(_usd(carol), 5_000e6); assertEq(_bnb(carol), 5e6);
        assertEq(_debt(alice), 600e6); assertEq(_coll(alice), 2e6);
    }
    function test_liquidationMovesFairValue() public {
        _borrow(alice, 600e6);
        feed.set(360e8); // $720 collateral, debt/collateral 83%
        _liquidate(carol, alice, 300e6);
        assertEq(_debt(alice), 300e6);
        assertEq(5_000e6 - _usd(carol), 300e6);
        uint64 got = _bnb(carol) - 5e6;
        assertApproxEqAbs(got, 875_000, 2); // 300 * 1.05 / 360
        assertEq(_coll(alice), 2e6 - got);
    }
    function test_liquidationNeverChargesPastCollateral() public {
        _borrow(alice, 690e6);
        feed.set(100e8); // deep under water: $200 of collateral
        _liquidate(carol, alice, MAX);
        uint64 paid = 5_000e6 - _usd(carol);
        assertApproxEqAbs(paid, 190_476_190, 100);
        assertLe(_coll(alice), 1);
        assertEq(_debt(alice), 690e6 - paid); // the shortfall is not hidden
    }
    function test_liquidatorWithoutMoneyGetsNothing() public {
        _borrow(alice, 600e6); feed.set(360e8);
        _supply(carol, 5_000e6);
        _liquidate(carol, alice, 300e6);
        assertEq(_bnb(carol), 5e6); assertEq(_debt(alice), 600e6);
    }

    // -------------------------------------------------------- interest
    function test_onlyTheBandBecomesPublicAndInterestIsReal() public {
        _borrow(alice, 700e6 - 1); // 17% of 4,000 -> band 0
        _band(); assertEq(s.lend.band(), 0);
        _withdraw(bob, 2_500e6); // 700/1500 = 46% -> band 2
        vm.expectRevert(CipherLend.TooSoon.selector); s.lend.requestBand();
        vm.warp(block.timestamp + 10 minutes);
        _band(); assertEq(s.lend.band(), 2);
        (uint256 sup, uint256 bor, bool fresh) = s.lend.rates();
        assertEq(bor, 600); assertEq(sup, 216); assertTrue(fresh);
        uint64 s0 = _supplied(bob); uint64 d0 = _debt(alice);
        vm.warp(block.timestamp + 1 days);
        assertGt(_supplied(bob), s0);
        assertGe(_debt(alice) - d0, _supplied(bob) - s0); // suppliers never earn more than borrowers pay
        uint64 s1 = _supplied(bob);
        vm.warp(block.timestamp + 10 days); // no fresh proof: supplier interest pauses
        assertEq(_supplied(bob), s1);
    }
    function test_bandProofCannotBeForgedOrReplayed() public {
        _borrow(alice, 600e6);
        s.lend.requestBand();
        (uint8 b, bytes memory proof) = decryptPublicWithSignatures(s.lend.pendingBand());
        vm.expectRevert(); s.lend.settleBand(b + 3, proof);
        s.lend.settleBand(b, proof);
        vm.expectRevert(CipherLend.NothingPending.selector); s.lend.settleBand(b, proof);
        vm.warp(block.timestamp + 10 minutes);
        s.lend.requestBand();
        vm.expectRevert(); s.lend.settleBand(b, proof);
    }

    // -------------------------------------------------------- permissions
    function test_moduleDoorsAreShut() public {
        bytes4 no = CipherBase.NotAuthorized.selector;
        euint64 h = s.margin.collateralOf(alice);
        vm.startPrank(carol);
        vm.expectRevert(no); s.margin.collateralFor(alice);
        vm.expectRevert(no); s.margin.availableFor(alice);
        vm.expectRevert(no); s.margin.seize(alice, carol, h);
        vm.expectRevert(no); s.lend.debtFor(alice);
        vm.expectRevert(no); s.lend.requiredCollateral(alice);
        vm.expectRevert(no); s.lend.assetsOf(h); // someone else's handle
        vm.expectRevert(no); s.lend.supply(h);
        vm.expectRevert(no); s.vault.savingsFor(alice);
        vm.stopPrank();
        vm.expectRevert(no); s.margin.addModule(carol, 7); // locked, even for the deployer
        address[] memory r = new address[](1); r[0] = carol;
        vm.expectRevert(no); s.lend.lockReaders(r);
        vm.expectRevert(no); s.vault.lockReaders(r);
    }
    function test_sameEventsWhetherBorrowSucceedsOrNot() public {
        _borrow(alice, 1e6); // first use creates fresh slots, so compare from a warm state
        uint256 a = _countLogs(500e6); uint256 b = _countLogs(5_000e6);
        assertEq(a, b);
    }
    function _countLogs(uint64 v) internal returns (uint256) {
        vm.recordLogs(); _borrow(alice, v); return vm.getRecordedLogs().length;
    }

    // -------------------------------------------------------- fuzz
    function testFuzz_neverUndercollateralised(uint64 c, uint64 b1, uint64 b2, uint64 w) public {
        c = uint64(bound(c, 0, 3e6)); b1 = uint64(bound(b1, 0, 3_000e6));
        _deposit(alice, c); _borrow(alice, b1); _borrow(alice, b2); _uncollateral(alice, w);
        uint256 worth = uint256(_coll(alice)) * 500;
        assertLe(uint256(_debt(alice)) * 10_000, worth * 7_000);
        assertEq(_bnb(alice) + _coll(alice), 5e6);
        assertEq(_usd(alice), 5_000e6 + _debt(alice));
    }
}
