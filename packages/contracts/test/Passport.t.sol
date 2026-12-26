// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {ebool} from "@fhevm/solidity/lib/FHE.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherPassport as P} from "../src/passport/CipherPassport.sol";

contract PassportTest is Base {
    function setUp() public override {
        super.setUp();
        _supply(bob, 4_000e6);
        _deposit(alice, 4e6); // $2,000
        _borrow(alice, 800e6);
    }
    function _answer(uint256 policy) internal returns (bool) {
        vm.warp(block.timestamp + 10 minutes);
        vm.prank(alice); uint256 id = s.passport.issue(bob, policy, 1 hours);
        return plaintextOf(s.passport.attestation(id).result);
    }
    function test_everyPolicyUsesRealState() public {
        assertTrue(_answer(0));   // collateral >= 500
        assertTrue(_answer(1));   // >= 2,000 exactly
        assertFalse(_answer(2));  // >= 10,000
        assertTrue(_answer(3));   // net 1,200 >= 1,000
        assertFalse(_answer(4));  // debt 800 <= 500
        assertFalse(_answer(5));  // no savings
        assertTrue(_answer(6));   // prime: net 1,200 and 2,000 >= 1,600
        _borrow(alice, 250e6);
        assertFalse(_answer(3)); assertFalse(_answer(6));
        _repay(alice, 700e6);
        assertTrue(_answer(4));
    }
    function test_requestApproveOpen() public {
        vm.prank(bob); uint256 id = s.passport.request(alice, 3);
        assertFalse(s.passport.isValid(id));
        vm.prank(bob); vm.expectRevert(P.NotValid.selector); s.passport.open(id);
        vm.prank(carol); vm.expectRevert(P.BadRequest.selector); s.passport.approve(id, 1 hours);
        vm.prank(alice); s.passport.approve(id, 1 hours);
        ebool r = s.passport.attestation(id).result;
        vm.expectRevert(); this.read(r, bobKey); // issued but not opened: verifier still cannot read
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); s.passport.open(id);
        vm.prank(bob); s.passport.open(id);
        assertTrue(decrypt(r, address(s.passport), bobKey));
        assertTrue(decrypt(r, address(s.passport), aliceKey));
        vm.expectRevert(); this.read(r, carolKey);
        // and the verifier learns nothing else
        euint64 c = s.margin.collateralOf(alice); euint64 d = s.lend.scaledDebtOf(alice);
        vm.expectRevert(); this.read64(c, address(s.margin), bobKey);
        vm.expectRevert(); this.read64(d, address(s.lend), bobKey);
    }
    function read(ebool h, uint256 k) external returns (bool) { return decrypt(h, address(s.passport), k); }
    function read64(euint64 h, address c, uint256 k) external returns (uint64) { return decrypt(h, c, k); }

    function test_revokeBeforeOpenReallyBlocks() public {
        vm.prank(alice); uint256 id = s.passport.issue(bob, 3, 1 hours);
        vm.prank(bob); vm.expectRevert(P.BadRequest.selector); s.passport.revoke(id);
        vm.prank(alice); s.passport.revoke(id);
        vm.prank(bob); vm.expectRevert(P.NotValid.selector); s.passport.open(id);
        ebool r = s.passport.attestation(id).result;
        vm.expectRevert(); this.read(r, bobKey);
        vm.prank(alice); vm.expectRevert(P.BadRequest.selector); s.passport.approve(id, 1 hours);
    }
    function test_expiry() public {
        vm.prank(alice); uint256 id = s.passport.issue(bob, 3, 5 minutes);
        vm.warp(block.timestamp + 5 minutes);
        assertFalse(s.passport.isValid(id));
        vm.prank(bob); vm.expectRevert(P.NotValid.selector); s.passport.open(id);
    }
    function test_probingIsLimited() public {
        vm.startPrank(alice);
        s.passport.issue(bob, 0, 1 hours);
        vm.expectPartialRevert(P.CoolingDown.selector); s.passport.issue(bob, 1, 1 hours);
        vm.expectRevert(P.BadPolicy.selector); s.passport.issue(bob, 99, 1 hours);
        vm.expectRevert(CipherBase.NotAuthorized.selector); s.passport.addPolicy(P.Kind.MinCollateral, 1, "probe");
        vm.expectRevert(P.BadRequest.selector); s.passport.issue(carol, 0, 1 minutes);
        vm.stopPrank();
        vm.startPrank(bob);
        s.passport.request(alice, 0);
        vm.expectRevert(P.BadRequest.selector); s.passport.request(alice, 1); // one open question at a time
        vm.stopPrank();
    }
    function test_declineAndRetiredPolicy() public {
        vm.prank(bob); uint256 id = s.passport.request(alice, 0);
        s.passport.retirePolicy(0);
        vm.prank(alice); vm.expectRevert(P.BadPolicy.selector); s.passport.approve(id, 1 hours);
        vm.prank(alice); s.passport.decline(id);
        vm.prank(bob); s.passport.request(alice, 1);
    }
    function testFuzz_thresholdIsExact(uint64 c, uint64 b) public {
        _uncollateral(alice, 0);
        c = uint64(bound(c, 0, 5e6)); b = uint64(bound(b, 0, 2_000e6));
        _deposit(carol, c); _borrow(carol, b);
        uint256 worth = uint256(c) * 500; uint256 debt = _debt(carol);
        vm.prank(carol); uint256 id = s.passport.issue(bob, 6, 1 hours);
        bool want = worth >= debt + 1_000e6 && worth >= debt * 2;
        assertEq(plaintextOf(s.passport.attestation(id).result), want);
    }
}
