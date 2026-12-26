// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {ebool} from "@fhevm/solidity/lib/FHE.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherPay} from "../src/payments/CipherPay.sol";
import {CipherPilot} from "../src/automation/CipherPilot.sol";
import {CipherVault} from "../src/vaults/CipherVault.sol";
import {CipherSwap} from "../src/trading/CipherSwap.sol";

contract PayTest is Base {
    function _invoice(uint64 v) internal returns (uint256 id) {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.pay), bob);
        vm.prank(bob); id = s.pay.createInvoice(alice, address(s.cUSDC), 0, keccak256("memo"), a, p);
    }
    function test_invoicePaidOnceOnly() public {
        uint256 id = _invoice(250e6);
        assertEq(decrypt(s.pay.invoice(id).amount, address(s.pay), aliceKey), 250e6);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pay.payInvoice(id);
        vm.prank(alice); s.pay.payInvoice(id);
        vm.prank(alice); s.pay.payInvoice(id);
        assertEq(_usd(bob), 5_250e6); assertEq(_usd(alice), 4_750e6);
        assertTrue(decrypt(s.pay.invoice(id).settled, address(s.pay), bobKey));
    }
    function test_unaffordableInvoiceStaysOpen() public {
        uint256 id = _invoice(6_000e6);
        vm.prank(alice); s.pay.payInvoice(id);
        assertFalse(plaintextOf(s.pay.invoice(id).settled));
        assertEq(_usd(bob), 5_000e6);
    }
    function test_proofOfPayment() public {
        uint256 id = _invoice(250e6);
        vm.prank(alice); vm.expectRevert(CipherPay.WrongState.selector); s.pay.grantProof(id, carol, 0);
        vm.startPrank(alice);
        s.pay.payInvoice(id);
        ebool full = s.pay.grantProof(id, carol, 0);
        ebool more = s.pay.grantProof(id, carol, 300e6);
        vm.stopPrank();
        assertTrue(decrypt(full, address(s.pay), carolKey));
        assertFalse(decrypt(more, address(s.pay), carolKey));
        euint64 amt = s.pay.invoice(id).amount;
        vm.expectRevert(); this.read(amt);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pay.grantProof(id, carol, 1);
    }
    function read(euint64 h) external returns (uint64) { return decrypt(h, address(s.pay), carolKey); }
    function test_cancelledInvoice() public {
        uint256 id = _invoice(1e6);
        vm.prank(bob); s.pay.cancelInvoice(id);
        vm.prank(alice); vm.expectRevert(CipherPay.WrongState.selector); s.pay.payInvoice(id);
    }
    function _escrow(address arb) internal returns (uint256 id) {
        (externalEuint64 a, bytes memory p) = encryptUint64(400e6, address(s.pay), alice);
        vm.prank(alice); id = s.pay.createEscrow(bob, arb, address(s.cUSDC), uint48(block.timestamp + 1 days), a, p);
    }
    function test_escrowRelease() public {
        uint256 id = _escrow(address(0));
        assertEq(_usd(alice), 4_600e6);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pay.release(id);
        vm.prank(alice); s.pay.release(id);
        assertEq(_usd(bob), 5_400e6);
        vm.prank(alice); vm.expectRevert(CipherPay.WrongState.selector); s.pay.release(id);
        vm.prank(bob); vm.expectRevert(CipherPay.WrongState.selector); s.pay.refund(id);
    }
    function test_escrowRefundRules() public {
        uint256 id = _escrow(carol);
        vm.prank(alice); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pay.refund(id);
        vm.prank(makeAddr("x")); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pay.refund(id);
        vm.warp(block.timestamp + 1 days);
        vm.prank(alice); s.pay.refund(id);
        assertEq(_usd(alice), 5_000e6);
        uint256 id2 = _escrow(carol);
        vm.prank(carol); s.pay.release(id2);
        assertEq(_usd(bob), 5_400e6);
    }
    function test_batch() public {
        address[] memory to = new address[](2); (to[0], to[1]) = (bob, carol);
        externalEuint64[] memory a = new externalEuint64[](2); bytes memory p;
        (a[0], a[1], p) = _two(100e6, 200e6, address(s.pay), alice);
        vm.prank(alice); s.pay.batchPay(address(s.cUSDC), to, a, p);
        assertEq(_usd(bob), 5_100e6); assertEq(_usd(carol), 5_200e6); assertEq(_usd(alice), 4_700e6);
    }
}

contract VaultPilotTest is Base {
    function _goal(address u, uint64 target, uint48 unlock) internal returns (uint256 id) {
        (externalEuint64 a, bytes memory p) = encryptUint64(target, address(s.vault), u);
        vm.prank(u); id = s.vault.createGoal(1, unlock, a, p);
    }
    function _save(address u, uint256 id, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.vault), u);
        vm.prank(u); s.vault.deposit(id, a, p);
    }
    function _take(address u, uint256 id, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.vault), u);
        vm.prank(u); s.vault.withdraw(id, a, p);
    }
    function _check(uint256 id, address u) internal returns (bool) {
        vm.prank(u); s.vault.checkGoal(id);
        return plaintextOf(s.vault.goal(id).reached);
    }
    function test_goalLifecycle() public {
        uint256 id = _goal(alice, 1_000e6, 0);
        _save(alice, id, 999e6); assertFalse(_check(id, alice));
        _save(alice, id, 1e6); assertTrue(_check(id, alice));
        ebool r = s.vault.goal(id).reached;
        vm.expectRevert(); this.read(r, bobKey);
        vm.prank(alice); s.vault.shareGoal(id, bob);
        assertTrue(this.read(r, bobKey));
        _take(alice, id, 400e6);
        assertApproxEqAbs(_usd(alice), 4_400e6, 1);
        _take(alice, id, MAX);
        assertApproxEqAbs(_usd(alice), 5_000e6, 1);
        assertEq(_val(s.vault.goal(id).shares), 0);
    }
    function read(ebool h, uint256 k) external returns (bool) { return decrypt(h, address(s.vault), k); }
    function test_lockAndOwnership() public {
        uint256 id = _goal(alice, 1e6, uint48(block.timestamp + 1 days));
        _save(alice, id, 100e6);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(s.vault), alice);
        vm.prank(alice); vm.expectPartialRevert(CipherVault.Locked.selector); s.vault.withdraw(id, a, p);
        (a, p) = encryptUint64(1e6, address(s.vault), bob);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); s.vault.withdraw(id, a, p);
    }
    function test_savingsEarnBorrowersInterest() public {
        uint256 id = _goal(alice, 1_500e6, 0); _save(alice, id, 1_500e6);
        _deposit(bob, 5e6); _borrow(bob, 1_400e6); // 93% used -> band 5
        _band(); assertEq(s.lend.band(), 5);
        vm.warp(block.timestamp + 1 days); feed.set(500e8);
        _repay(bob, MAX);
        _take(alice, id, MAX);
        assertGt(_usd(alice), 5_000e6);
    }
    function test_vaultWithdrawWhenPoolIsLentOutKeepsShares() public {
        uint256 id = _goal(alice, 1e6, 0); _save(alice, id, 1_500e6);
        _deposit(bob, 5e6); _borrow(bob, 1_400e6);
        uint64 before = _val(s.vault.goal(id).shares);
        _take(alice, id, 1_000e6);
        assertEq(_val(s.vault.goal(id).shares), before); assertEq(_usd(alice), 3_500e6);
    }

    function _mandate(CipherPilot.Action k, uint64 per, uint64 budget, uint256 g, address to) internal returns (uint256) {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(per, budget, address(s.pilot), alice);
        vm.prank(alice);
        return s.pilot.create(k, 1 hours, uint48(block.timestamp + 30 days), g, to, a, b, p);
    }
    function test_payMandateRespectsBudgetAndSchedule() public {
        uint256 id = _mandate(CipherPilot.Action.Pay, 100e6, 250e6, 0, bob);
        for (uint256 i; i < 4; ++i) {
            vm.prank(carol); s.pilot.run(id); // any keeper
            vm.expectRevert(CipherPilot.NotDue.selector); s.pilot.run(id);
            vm.warp(block.timestamp + 1 hours);
        }
        assertEq(_usd(bob), 5_250e6); assertEq(_val(s.pilot.mandate(id).budgetLeft), 0);
        euint64 h = s.pilot.mandate(id).perRun;
        assertEq(decrypt(h, address(s.pilot), aliceKey), 100e6);
        vm.expectRevert(); this.read64(h, carolKey);
    }
    function read64(euint64 h, uint256 k) external returns (uint64) { return decrypt(h, address(s.pilot), k); }
    function test_repayMandateStopsAtZeroDebt() public {
        _supply(bob, 4_000e6); _deposit(alice, 2e6); _borrow(alice, 150e6);
        uint256 id = _mandate(CipherPilot.Action.Repay, 100e6, 1_000e6, 0, address(0));
        s.pilot.run(id); assertEq(_debt(alice), 50e6);
        vm.warp(block.timestamp + 1 hours); s.pilot.run(id);
        assertEq(_debt(alice), 0);
        assertApproxEqAbs(_val(s.pilot.mandate(id).budgetLeft), 850e6, 1_000);
        assertEq(_usd(address(s.pilot)), 0);
    }
    function test_saveMandateStopsAtGoal() public {
        uint256 g = _goal(alice, 150e6, 0);
        uint256 id = _mandate(CipherPilot.Action.Save, 100e6, 1_000e6, g, address(0));
        for (uint256 i; i < 3; ++i) { s.pilot.run(id); vm.warp(block.timestamp + 1 hours); }
        assertEq(_usd(alice), 4_800e6); assertEq(_usd(address(s.pilot)), 0); assertEq(_usd(address(s.vault)), 0);
    }
    function test_revokeStopExpiry() public {
        uint256 id = _mandate(CipherPilot.Action.Pay, 1e6, 10e6, 0, bob);
        vm.prank(alice); s.pilot.setStopped(true);
        vm.expectRevert(CipherPilot.NotDue.selector); s.pilot.run(id);
        vm.prank(alice); s.pilot.setStopped(false);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); s.pilot.revoke(id);
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert(CipherPilot.NotDue.selector); s.pilot.run(id);
        id = _mandate(CipherPilot.Action.Pay, 1e6, 10e6, 0, bob);
        vm.prank(alice); s.pilot.revoke(id);
        vm.expectRevert(CipherPilot.NotDue.selector); s.pilot.run(id);
        uint256 g = _goal(bob, 1e6, 0);
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(1, 1, address(s.pilot), alice);
        vm.prank(alice); vm.expectRevert(CipherPilot.BadMandate.selector); // someone else's goal
        s.pilot.create(CipherPilot.Action.Save, 1 hours, uint48(block.timestamp + 1 days), g, address(0), a, b, p);
    }
}

contract SwapTest is Base {
    IERC7984 bnb;
    function setUp() public override {
        super.setUp();
        bnb = IERC7984(address(s.cBNB));
        s.faucet.seed(address(this), 20e18, 20_000e6);
        s.faucet.tBNB().approve(address(s.cBNB), 20e18);
        s.cBNB.wrap(address(s.swap), 20e18);
        usdc.mint(address(this), 10_000e6); usdc.approve(address(wUSDC), 10_000e6);
        wUSDC.wrap(address(s.swap), 10_000e6);
    }
    function _swap(address u, IERC7984 i, IERC7984 o, uint64 amt, uint64 minOut, uint256 att) internal {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(amt, minOut, address(s.swap), u);
        vm.prank(u); s.swap.swap(i, o, a, b, p, block.timestamp, att);
    }
    function test_fillAtOraclePriceMinusFee() public {
        _swap(alice, s.cUSDC, bnb, 1_000e6, 1.99e6, 0);
        assertApproxEqAbs(_bnb(alice), 5e6 + 1.994e6, 1); assertEq(_usd(alice), 4_000e6);
        _swap(alice, bnb, s.cUSDC, 1e6, 0, 0);
        assertApproxEqAbs(_usd(alice), 4_000e6 + 498.5e6, 1);
        CipherSwap.Receipt memory r = s.swap.receipt(1);
        assertEq(decrypt(r.paid, address(s.swap), aliceKey), 1_000e6);
    }
    function test_missedMinimumMovesNothing() public {
        _swap(alice, s.cUSDC, bnb, 1_000e6, 2e6, 0);
        assertEq(_bnb(alice), 5e6); assertEq(_usd(alice), 5_000e6);
    }
    function test_noMoneyNoOutput() public {
        _swap(alice, s.cUSDC, bnb, 6_000e6, 0, 0);
        assertEq(_bnb(alice), 5e6); assertEq(_usd(alice), 5_000e6);
        _swap(alice, bnb, s.cUSDC, MAX, 0, 0);
        assertEq(_bnb(alice), 5e6); assertEq(_usd(alice), 5_000e6);
    }
    function test_deskCannotOverpay() public {
        euint64 all = wUSDC.confidentialBalanceOf(alice);
        vm.prank(alice); wUSDC.confidentialTransfer(bob, all);
        feed.set(5_000e8);
        _swap(bob, bnb, s.cUSDC, 4e6, 0, 0); // worth 20,000, desk has 10,000
        assertEq(_bnb(bob), 5e6); assertEq(_usd(bob), 10_000e6);
    }
    function test_passportPrimeWaivesFee_privately() public {
        _deposit(alice, 3e6); // $1,500, no debt -> prime
        vm.prank(alice); uint256 id = s.passport.issue(address(s.swap), PRIME, 1 days);
        _swap(alice, s.cUSDC, bnb, 1_000e6, 0, id);
        assertApproxEqAbs(_bnb(alice), 2e6 + 2e6, 1);
        _deposit(bob, 1e6); // $500 -> not prime, same call still works but pays the fee
        vm.prank(bob); uint256 idb = s.passport.issue(address(s.swap), PRIME, 1 days);
        _swap(bob, s.cUSDC, bnb, 1_000e6, 0, idb);
        assertApproxEqAbs(_bnb(bob), 4e6 + 1.994e6, 1);
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(1e6, 0, address(s.swap), bob);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); // someone else's passport
        s.swap.swap(s.cUSDC, bnb, a, b, p, block.timestamp, id);
    }
    function test_deadlineAndDesk() public {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(1e6, 0, address(s.swap), alice);
        vm.prank(alice); vm.expectRevert(CipherSwap.Expired.selector);
        s.swap.swap(s.cUSDC, bnb, a, b, p, block.timestamp - 1, 0);
        vm.prank(alice); vm.expectRevert(CipherBase.NotAuthorized.selector); s.swap.defund(bnb, a, p);
    }
}
