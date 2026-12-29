// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherShared} from "../src/core/CipherShared.sol";
import {CipherPassport} from "../src/passport/CipherPassport.sol";
import {CipherLoans} from "../src/lending/CipherLoans.sol";
import {CipherTreasury} from "../src/treasury/CipherTreasury.sol";
import {CipherSale} from "../src/trading/CipherSale.sol";

abstract contract ExtrasBase is Base {
    Extras x;
    address dave; uint256 daveKey;

    function setUp() public virtual override {
        super.setUp();
        (dave, daveKey) = makeAddrAndKey("dave");
        _onboard(dave);
        address[] memory t = new address[](3);
        (t[0], t[1], t[2]) = (address(s.cUSDC), address(s.cUSDT), address(s.cBNB));
        x = _deployExtras(t, s.passport, s.pay);
        address[4] memory us = [alice, bob, carol, dave];
        address[3] memory ops = [address(x.loans), address(x.treasury), address(x.sale)];
        for (uint256 i; i < 4; ++i) for (uint256 j; j < 3; ++j) {
            vm.startPrank(us[i]);
            s.cUSDC.setOperator(ops[j], FOREVER);
            s.cBNB.setOperator(ops[j], FOREVER);
            vm.stopPrank();
        }
    }
    function _bnbToken() internal view returns (address) { return address(s.cBNB); }
    function _prove(address u, uint256 policy, address to) internal returns (uint256 id) {
        vm.prank(u); id = s.passport.issue(to, policy, 1 days);
    }
    function _m(string memory name) internal {
        FhevmHCUMeter memory h = lastHCU();
        console2.log(name, h.transaction, h.maxHandle);
        assertLt(h.transaction, 20_000_000, name);
        assertLt(h.maxHandle, 5_000_000, name);
    }
    function read(euint64 h, address c, uint256 k) external returns (uint64) { return decrypt(h, c, k); }
    /// Readable by `k` under the contract itself and under Cipher Pay, which the app's one signature already covers.
    function _reads(euint64 h, address c, uint256 k, uint64 want) internal {
        assertEq(decrypt(h, c, k), want);
        assertEq(decrypt(h, address(s.pay), k), want);
    }
    function _refuses(euint64 h, address c, uint256 k) internal {
        vm.expectRevert(); this.read(h, c, k);
        vm.expectRevert(); this.read(h, address(s.pay), k);
    }
}

contract LoansTest is ExtrasBase {
    uint32 constant POLICY = 0; // collateral of at least $500

    function _offer(uint64 give, uint64 back) internal returns (uint256 id) {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(give, back, address(x.loans), bob);
        vm.prank(bob); id = x.loans.offer(alice, address(s.cUSDC), POLICY, 30 days, a, b, p);
    }
    function _accept(uint256 id) internal { uint256 att = _prove(alice, POLICY, address(x.loans)); vm.prank(alice); x.loans.accept(id, att); }
    function _back(uint256 id, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(x.loans), alice);
        vm.prank(alice); x.loans.repay(id, a, p);
    }

    function test_yesPaysOut() public {
        _deposit(alice, 2e6); // $1,000
        uint256 id = _offer(1_000e6, 1_050e6);
        assertEq(_usd(bob), 4_000e6); assertEq(_usd(address(x.loans)), 1_000e6);
        CipherLoans.Loan memory l = x.loans.loan(id);
        _reads(l.principal, address(x.loans), aliceKey, 1_000e6);
        _reads(l.owed, address(x.loans), bobKey, 1_050e6);
        _accept(id);
        assertEq(_usd(alice), 6_000e6); assertEq(_usd(bob), 4_000e6); assertEq(_usd(address(x.loans)), 0);
        l = x.loans.loan(id);
        assertEq(l.dueAt, block.timestamp + 30 days);
        _reads(l.principal, address(x.loans), bobKey, 1_000e6);
        _reads(l.owed, address(x.loans), aliceKey, 1_050e6);
        _refuses(l.principal, address(x.loans), carolKey);
        _refuses(l.owed, address(x.loans), carolKey);
        _refuses(l.paid, address(x.loans), carolKey);
    }
    function test_noReturnsTheMoneyAndLooksTheSame() public { // alice has no collateral
        uint256 id = _offer(1_000e6, 1_050e6);
        _accept(id);
        assertEq(_usd(alice), 5_000e6); assertEq(_usd(bob), 5_000e6);
        CipherLoans.Loan memory l = x.loans.loan(id);
        assertEq(uint8(l.state), uint8(CipherLoans.State.Answered));
        assertEq(_val(l.principal), 0); assertEq(_val(l.owed), 0);
        _back(id, 100e6);
        assertEq(_usd(alice), 5_000e6); // nothing owed, nothing taken
    }
    function test_repayInPartsNeverMoreThanOwed() public {
        _deposit(alice, 2e6);
        uint256 id = _offer(1_000e6, 1_050e6);
        _accept(id);
        _back(id, 400e6);
        assertEq(_usd(bob), 4_400e6);
        _reads(x.loans.loan(id).paid, address(x.loans), bobKey, 400e6);
        _back(id, MAX);
        assertEq(_usd(bob), 5_050e6); assertEq(_usd(alice), 4_950e6);
        _back(id, MAX);
        assertEq(_usd(bob), 5_050e6);
    }
    function test_repayWithoutEnoughMoneyMovesZero() public {
        _deposit(alice, 2e6);
        uint256 id = _offer(1_000e6, 9_000e6);
        _accept(id);
        _back(id, MAX); // owes 9,000 and has 6,000
        assertEq(_usd(alice), 6_000e6); assertEq(_val(x.loans.loan(id).paid), 0);
    }
    function test_emptyOfferOwesNothing() public {
        _deposit(alice, 2e6);
        uint256 id = _offer(6_000e6, 6_500e6); // bob only has 5,000
        assertEq(_val(x.loans.loan(id).principal), 0); assertEq(_val(x.loans.loan(id).owed), 0);
        _accept(id);
        _back(id, MAX);
        assertEq(_usd(alice), 5_000e6);
        id = _offer(0, 500e6);
        assertEq(_val(x.loans.loan(id).owed), 0);
    }
    function test_closeBeforeAnswer() public {
        uint256 id = _offer(1_000e6, 1_050e6);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.loans.close(id);
        vm.prank(alice); x.loans.close(id);
        assertEq(_usd(bob), 5_000e6);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.loans.close(id);
        uint256 att = _prove(alice, POLICY, address(x.loans));
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.loans.accept(id, att);
        id = _offer(1_000e6, 1_050e6);
        vm.prank(bob); x.loans.close(id);
        assertEq(_usd(bob), 5_000e6);
    }
    function test_cannotCloseOrAcceptTwice() public {
        _deposit(alice, 2e6);
        uint256 id = _offer(1_000e6, 1_050e6);
        uint256 att = _prove(alice, POLICY, address(x.loans));
        vm.startPrank(alice);
        x.loans.accept(id, att);
        vm.expectRevert(CipherShared.WrongState.selector); x.loans.accept(id, att);
        vm.expectRevert(CipherShared.WrongState.selector); x.loans.close(id);
        vm.stopPrank();
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.loans.close(id);
        assertEq(_usd(alice), 6_000e6);
    }
    function test_proofMustBeYoursFreshAndTheRightQuestion() public {
        _deposit(alice, 2e6); _deposit(carol, 4e6);
        uint256 id = _offer(1_000e6, 1_050e6);
        uint256 hers = _prove(carol, POLICY, address(x.loans));
        vm.prank(alice); vm.expectRevert(CipherShared.BadProof.selector); x.loans.accept(id, hers);
        uint256 other = _prove(alice, 4, address(x.loans));
        vm.prank(alice); vm.expectRevert(CipherShared.BadProof.selector); x.loans.accept(id, other);
        uint256 toBob = _prove(alice, POLICY, bob);
        vm.prank(alice); vm.expectRevert(CipherBase.NotAuthorized.selector); x.loans.accept(id, toBob);
        vm.warp(block.timestamp + 11 minutes);
        feed.set(500e8);
        uint256 mine = _prove(alice, POLICY, address(x.loans));
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(alice); vm.expectRevert(CipherShared.StaleProof.selector); x.loans.accept(id, mine);
        feed.set(500e8);
        mine = _prove(alice, POLICY, address(x.loans));
        vm.prank(alice); s.passport.revoke(mine);
        vm.prank(alice); vm.expectRevert(CipherPassport.NotValid.selector); x.loans.accept(id, mine);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.loans.accept(id, hers);
    }
    function test_onlyTheBorrowerRepaysAndBadInputs() public {
        _deposit(alice, 2e6);
        uint256 id = _offer(1_000e6, 1_050e6);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(x.loans), alice);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.loans.repay(id, a, p);
        _accept(id);
        (a, p) = encryptUint64(1e6, address(x.loans), carol);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.loans.repay(id, a, p);
        externalEuint64 b;
        (a, b, p) = _two(1, 1, address(x.loans), bob);
        vm.startPrank(bob);
        vm.expectRevert(CipherShared.BadInput.selector); x.loans.offer(bob, address(s.cUSDC), 0, 30 days, a, b, p);
        vm.expectRevert(CipherShared.BadInput.selector); x.loans.offer(address(0), address(s.cUSDC), 0, 30 days, a, b, p);
        vm.expectRevert(CipherShared.BadInput.selector); x.loans.offer(alice, address(usdc), 0, 30 days, a, b, p);
        vm.expectRevert(CipherShared.BadInput.selector); x.loans.offer(alice, address(s.cUSDC), 0, 1, a, b, p);
        vm.stopPrank();
    }
    function test_hcu() public {
        _deposit(alice, 2e6);
        resetHCU(); uint256 id = _offer(1_000e6, 1_050e6); _m("loans.offer");
        uint256 att = _prove(alice, POLICY, address(x.loans));
        resetHCU(); vm.prank(alice); x.loans.accept(id, att); _m("loans.accept");
        resetHCU(); _back(id, 1e6); _m("loans.repay");
    }
}

contract SaleTest is ExtrasBase {
    function _open(uint64 lot, uint64 min, uint32 gate) internal returns (uint256 id) {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(lot, min, address(x.sale), alice);
        vm.prank(alice); id = x.sale.open(_bnbToken(), address(s.cUSDC), 1 days, gate, a, b, p);
    }
    function _bid(address u, uint256 id, uint64 v, uint256 att) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(x.sale), u);
        vm.prank(u); x.sale.bid(id, att, a, p);
    }
    function _end() internal { vm.warp(block.timestamp + 1 days); }

    function test_highestWinsOthersGetTheirMoneyBack() public {
        uint256 id = _open(2e6, 600e6, 0);
        assertEq(_bnb(alice), 3e6);
        assertEq(plaintextOf(x.sale.sale(id).lot), 2e6);
        _bid(bob, id, 700e6, 0); _bid(carol, id, 900e6, 0); _bid(dave, id, 800e6, 0);
        assertEq(_usd(address(x.sale)), 2_400e6);
        _end();
        vm.prank(dave); x.sale.claim(id);
        vm.prank(carol); x.sale.claim(id);
        vm.prank(alice); x.sale.collect(id);
        vm.prank(bob); x.sale.claim(id);
        assertEq(_bnb(carol), 7e6); assertEq(_usd(carol), 4_100e6);
        assertEq(_bnb(bob), 5e6); assertEq(_usd(bob), 5_000e6);
        assertEq(_bnb(dave), 5e6); assertEq(_usd(dave), 5_000e6);
        assertEq(_bnb(alice), 3e6); assertEq(_usd(alice), 5_900e6);
        assertEq(_usd(address(x.sale)), 0); assertEq(_bnb(address(x.sale)), 0);
        _reads(x.sale.bidOf(id, carol).won, address(x.sale), carolKey, 2e6);
        _reads(x.sale.bidOf(id, bob).won, address(x.sale), bobKey, 0);
        _reads(x.sale.sale(id).proceeds, address(x.sale), aliceKey, 900e6);
    }
    function test_nobodyReadsWhatTheyShouldNot() public {
        uint256 id = _open(2e6, 600e6, 0);
        _bid(bob, id, 700e6, 0); _bid(carol, id, 900e6, 0);
        CipherSale.Sale memory v = x.sale.sale(id);
        _reads(v.reserve, address(x.sale), aliceKey, 600e6);
        _reads(x.sale.bidOf(id, bob).amount, address(x.sale), bobKey, 700e6);
        _refuses(v.reserve, address(x.sale), bobKey);
        _refuses(x.sale.bidOf(id, bob).amount, address(x.sale), aliceKey);
        _refuses(x.sale.bidOf(id, bob).amount, address(x.sale), carolKey);
        uint256[3] memory ks = [aliceKey, bobKey, carolKey];
        for (uint256 i; i < 3; ++i) _refuses(v.best, address(x.sale), ks[i]); // not even the seller, during the sale
        _end();
        vm.prank(alice); x.sale.collect(id);
        _refuses(x.sale.sale(id).proceeds, address(x.sale), carolKey); // the price stays with the seller
        vm.prank(carol); x.sale.claim(id);
        _refuses(x.sale.bidOf(id, carol).won, address(x.sale), aliceKey); // the seller isn't told who won
    }
    function test_belowMinimumReturnsEverything() public {
        uint256 id = _open(2e6, 1_000e6, 0);
        _bid(bob, id, 999_999_999, 0);
        _end();
        vm.prank(bob); x.sale.claim(id);
        vm.prank(alice); x.sale.collect(id);
        assertEq(_usd(bob), 5_000e6); assertEq(_bnb(bob), 5e6);
        assertEq(_bnb(alice), 5e6); assertEq(_usd(alice), 5_000e6);
    }
    function test_exactMinimumWins() public {
        uint256 id = _open(2e6, 1_000e6, 0);
        _bid(bob, id, 1_000e6, 0);
        _end();
        vm.prank(bob); x.sale.claim(id);
        assertEq(_bnb(bob), 7e6);
    }
    function test_noMinimum_zeroBidNeverWins_tieGoesToFirst() public {
        uint256 id = _open(2e6, 0, 0);
        _bid(dave, id, 0, 0);
        _bid(bob, id, 1, 0); _bid(carol, id, 1, 0);
        _end();
        vm.prank(dave); x.sale.claim(id); vm.prank(bob); x.sale.claim(id); vm.prank(carol); x.sale.claim(id);
        assertEq(_bnb(dave), 5e6); assertEq(_bnb(bob), 7e6); assertEq(_bnb(carol), 5e6);
    }
    function test_raisingAdds() public {
        uint256 id = _open(2e6, 0, 0);
        _bid(bob, id, 500e6, 0); _bid(carol, id, 600e6, 0); _bid(bob, id, 200e6, 0);
        assertEq(x.sale.sale(id).bidders, 2);
        _reads(x.sale.bidOf(id, bob).amount, address(x.sale), bobKey, 700e6);
        _bid(bob, id, 6_000e6, 0); // can't afford it: adds nothing
        assertEq(_val(x.sale.bidOf(id, bob).amount), 700e6);
        _end();
        vm.prank(bob); x.sale.claim(id); vm.prank(alice); x.sale.collect(id); vm.prank(carol); x.sale.claim(id);
        assertEq(_bnb(bob), 7e6); assertEq(_usd(bob), 4_300e6); assertEq(_usd(alice), 5_700e6); assertEq(_usd(carol), 5_000e6);
        assertEq(_usd(address(x.sale)), 0);
    }
    function test_unaffordableBidCountsAsZero() public {
        uint256 id = _open(2e6, 0, 0);
        _bid(bob, id, 50_000e6, 0); _bid(carol, id, 10e6, 0);
        _end();
        vm.prank(carol); x.sale.claim(id); vm.prank(bob); x.sale.claim(id);
        assertEq(_bnb(carol), 7e6); assertEq(_usd(bob), 5_000e6);
    }
    function test_passportGate() public {
        _deposit(bob, 2e6); // $1,000 of collateral; carol has none
        uint256 id = _open(2e6, 0, 1); // question 0: collateral of at least $500
        uint256 yes = _prove(bob, 0, address(x.sale)); uint256 no = _prove(carol, 0, address(x.sale));
        _bid(bob, id, 100e6, yes); _bid(carol, id, 900e6, no);
        assertEq(_usd(carol), 5_000e6); // a "no" takes nothing, and nobody else can tell
        _reads(x.sale.bidOf(id, carol).amount, address(x.sale), carolKey, 0);
        _refuses(x.sale.bidOf(id, carol).amount, address(x.sale), aliceKey);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(x.sale), dave);
        vm.prank(dave); vm.expectRevert(CipherShared.BadProof.selector); x.sale.bid(id, yes, a, p);
        _end();
        vm.prank(bob); x.sale.claim(id); vm.prank(carol); x.sale.claim(id);
        assertEq(_bnb(bob), 5e6); assertEq(_bnb(carol), 5e6); // bob: 5 - 2 collateral + 2 won
    }
    function test_rulesAndTimes() public {
        uint256 id = _open(2e6, 0, 0);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(x.sale), alice);
        vm.prank(alice); vm.expectRevert(CipherBase.NotAuthorized.selector); x.sale.bid(id, 0, a, p);
        _bid(bob, id, 5e6, 0);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.sale.claim(id);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.collect(id);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.cancel(id);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); x.sale.cancel(id);
        _end();
        (a, p) = encryptUint64(1e6, address(x.sale), carol);
        vm.prank(carol); vm.expectRevert(CipherShared.WrongState.selector); x.sale.bid(id, 0, a, p);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.sale.claim(id);
        vm.prank(bob); x.sale.claim(id);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.sale.claim(id);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); x.sale.collect(id);
        vm.prank(alice); x.sale.collect(id);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.collect(id);
        (a, p) = encryptUint64(1e6, address(x.sale), carol);
        vm.prank(carol); vm.expectRevert(CipherShared.WrongState.selector); x.sale.bid(99, 0, a, p);
    }
    function test_cancelReturnsTheLotOnce() public {
        uint256 id = _open(2e6, 0, 0);
        vm.prank(alice); x.sale.cancel(id);
        assertEq(_bnb(alice), 5e6);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.cancel(id);
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(x.sale), bob);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.sale.bid(id, 0, a, p);
        _end();
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.collect(id);
        uint256 two = _open(2e6, 0, 0); // nobody bids: collecting returns the lot, and then cancelling can't return it again
        _end();
        vm.prank(alice); x.sale.collect(two);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.sale.cancel(two);
        assertEq(_bnb(alice), 5e6);
    }
    /// Whatever people bid, everything paid in is paid out and exactly one bidder (or nobody) gets the lot.
    function testFuzz_moneyAddsUp(uint64 b, uint64 c, uint64 d, uint64 min) public {
        (b, c, d, min) = (b % 6_000e6, c % 6_000e6, d % 6_000e6, min % 6_000e6);
        uint256 id = _open(2e6, min, 0);
        _bid(bob, id, b, 0); _bid(carol, id, c, 0); _bid(dave, id, d, 0);
        _end();
        address[3] memory us = [bob, carol, dave];
        for (uint256 i; i < 3; ++i) { vm.prank(us[i]); x.sale.claim(id); }
        vm.prank(alice); x.sale.collect(id);
        assertEq(_usd(address(x.sale)), 0); assertEq(_bnb(address(x.sale)), 0);
        uint64 top; address who;
        uint64[3] memory v = [b, c, d];
        for (uint256 i; i < 3; ++i) if (v[i] <= 5_000e6 && v[i] > top && v[i] >= min) (top, who) = (v[i], us[i]);
        for (uint256 i; i < 3; ++i) {
            assertEq(_bnb(us[i]), us[i] == who ? 7e6 : 5e6);
            assertEq(_usd(us[i]), us[i] == who ? 5_000e6 - top : 5_000e6);
        }
        assertEq(_usd(alice), 5_000e6 + top); assertEq(_bnb(alice), who == address(0) ? 5e6 : 3e6);
    }
    function test_hcu() public {
        _deposit(bob, 2e6);
        resetHCU(); uint256 id = _open(2e6, 1, 1); _m("sale.open");
        uint256 att = _prove(bob, 0, address(x.sale));
        resetHCU(); _bid(bob, id, 10e6, att); _m("sale.bid(first, gated)");
        resetHCU(); _bid(bob, id, 10e6, att); _m("sale.bid(raise, gated)");
        _end();
        resetHCU(); vm.prank(bob); x.sale.claim(id); _m("sale.claim");
        resetHCU(); vm.prank(alice); x.sale.collect(id); _m("sale.collect");
    }
}

contract TreasuryTest is ExtrasBase {
    uint256 team;
    function setUp() public override {
        super.setUp();
        address[] memory m = new address[](3); (m[0], m[1], m[2]) = (alice, bob, carol);
        vm.prank(alice); team = x.treasury.create("Ops", m, 2);
        _fund(alice, 1_000e6);
    }
    function _fund(address u, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(x.treasury), u);
        vm.prank(u); x.treasury.fund(team, address(s.cUSDC), a, p);
    }
    function _propose(address u, address to, uint64 v) internal returns (uint256 id) {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(x.treasury), u);
        vm.prank(u); id = x.treasury.proposePayment(team, address(s.cUSDC), to, keccak256("memo"), a, p);
    }
    function _budget(uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(x.treasury), alice);
        vm.prank(alice); uint256 id = x.treasury.proposeBudget(team, address(s.cUSDC), a, p);
        vm.prank(bob); x.treasury.approve(id);
    }
    function _pot() internal view returns (CipherTreasury.Pot memory) { return x.treasury.pot(team, address(s.cUSDC)); }

    function test_needsTwoApprovals() public {
        uint256 id = _propose(alice, dave, 300e6);
        assertEq(_usd(dave), 5_000e6);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.approve(id); // proposing already counted
        vm.prank(dave); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.approve(id);
        vm.prank(bob); x.treasury.approve(id);
        assertEq(_usd(dave), 5_300e6);
        assertEq(_val(_pot().balance), 700e6);
        vm.prank(carol); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.approve(id);
        vm.prank(carol); x.treasury.retry(id); // already paid: moves zero
        assertEq(_usd(dave), 5_300e6); assertEq(_val(_pot().balance), 700e6);
    }
    function test_membersReadStrangersDoNot() public {
        uint256 id = _propose(alice, dave, 300e6);
        _budget(500e6);
        uint256[3] memory ks = [aliceKey, bobKey, carolKey];
        for (uint256 i; i < 3; ++i) {
            _reads(_pot().balance, address(x.treasury), ks[i], 1_000e6);
            _reads(_pot().limit, address(x.treasury), ks[i], 500e6);
            _reads(x.treasury.proposal(id).amount, address(x.treasury), ks[i], 300e6);
        }
        _refuses(_pot().balance, address(x.treasury), daveKey);
        _refuses(_pot().limit, address(x.treasury), daveKey);
        _refuses(_pot().spent, address(x.treasury), daveKey);
        _refuses(x.treasury.proposal(id).amount, address(x.treasury), daveKey);
    }
    function test_tooLargeMovesNothingAndCanBeRetried() public {
        uint256 id = _propose(alice, dave, 1_500e6);
        vm.prank(bob); x.treasury.approve(id);
        assertEq(_usd(dave), 5_000e6); assertEq(_val(x.treasury.proposal(id).paid), 0);
        vm.prank(dave); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.retry(id);
        _fund(dave, 600e6); // anyone may add money
        vm.prank(carol); x.treasury.retry(id);
        assertEq(_usd(dave), 5_900e6); assertEq(_val(_pot().balance), 100e6);
        assertEq(_val(x.treasury.proposal(id).paid), 1_500e6);
    }
    function test_budgetHoldsAndRenews() public {
        _budget(500e6);
        uint256 a = _propose(alice, dave, 400e6); vm.prank(bob); x.treasury.approve(a);
        uint256 b = _propose(alice, dave, 200e6); vm.prank(bob); x.treasury.approve(b);
        assertEq(_usd(dave), 5_400e6); assertEq(_val(_pot().spent), 400e6); // 600 would break the budget
        uint256 c = _propose(alice, dave, 100e6); vm.prank(bob); x.treasury.approve(c);
        assertEq(_usd(dave), 5_500e6);
        vm.warp(block.timestamp + 30 days);
        vm.prank(bob); x.treasury.retry(b);
        assertEq(_usd(dave), 5_700e6); assertEq(_val(_pot().spent), 200e6);
        assertEq(_pot().since, block.timestamp);
    }
    function test_loweredBudgetStopsPayments() public {
        _budget(500e6);
        uint256 a = _propose(alice, dave, 400e6); vm.prank(bob); x.treasury.approve(a);
        _budget(100e6); // below what was spent already
        uint256 b = _propose(alice, dave, 1); vm.prank(bob); x.treasury.approve(b);
        assertEq(_usd(dave), 5_400e6);
        assertEq(_val(_pot().spent), 400e6);
        _budget(MAX);
        vm.prank(bob); x.treasury.retry(b);
        assertEq(_usd(dave), 5_400e6 + 1);
    }
    function test_hugeAmountsCannotWrapAround() public {
        _budget(500e6);
        uint256 a = _propose(alice, dave, 100e6); vm.prank(bob); x.treasury.approve(a);
        uint256 b = _propose(alice, dave, MAX); vm.prank(bob); x.treasury.approve(b);
        uint256 c = _propose(alice, dave, MAX - 50e6); vm.prank(bob); x.treasury.approve(c);
        assertEq(_usd(dave), 5_100e6); assertEq(_val(_pot().balance), 900e6);
    }
    function test_swapMember() public {
        uint256 waiting = _propose(carol, dave, 50e6); // carol then leaves, and her approval with her
        vm.prank(alice); uint256 id = x.treasury.proposeMember(team, carol, dave);
        vm.prank(bob); x.treasury.approve(id);
        assertFalse(x.treasury.isMember(team, carol)); assertTrue(x.treasury.isMember(team, dave));
        assertEq(x.treasury.teamsOf(carol).length, 0); assertEq(x.treasury.teamsOf(dave)[0], team);
        _reads(_pot().balance, address(x.treasury), daveKey, 1_000e6);
        _reads(x.treasury.proposal(waiting).amount, address(x.treasury), daveKey, 50e6);
        assertEq(x.treasury.approvals(waiting), 0);
        vm.prank(alice); x.treasury.approve(waiting);
        assertEq(_usd(dave), 5_000e6);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.cancel(waiting);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.proposeMember(team, bob, carol);
        vm.prank(dave); x.treasury.approve(waiting);
        assertEq(_usd(dave), 5_050e6);
        _fund(alice, 1e6);
        _refuses(_pot().balance, address(x.treasury), carolKey);
    }
    function test_staleSwapFails() public {
        address eve = makeAddr("eve");
        vm.prank(alice); uint256 a = x.treasury.proposeMember(team, carol, dave);
        vm.prank(alice); uint256 b = x.treasury.proposeMember(team, carol, eve);
        vm.prank(bob); x.treasury.approve(a);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.approve(b);
    }
    function test_cancelAndExpiry() public {
        uint256 id = _propose(alice, dave, 1e6);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.cancel(id);
        vm.prank(alice); x.treasury.cancel(id);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.approve(id);
        uint256 old = _propose(alice, dave, 5_000e6);
        uint256 late = _propose(alice, dave, 2_000e6);
        vm.prank(bob); x.treasury.approve(late); // approved, balance too low
        vm.warp(block.timestamp + 30 days + 1);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.approve(old);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); x.treasury.retry(late);
    }
    function test_teamsAreSeparate() public {
        address[] memory m = new address[](2); (m[0], m[1]) = (dave, carol);
        vm.prank(dave); uint256 other = x.treasury.create("Other", m, 2);
        (externalEuint64 a, bytes memory p) = encryptUint64(500e6, address(x.treasury), dave);
        vm.prank(dave); uint256 id = x.treasury.proposePayment(other, address(s.cUSDC), dave, 0, a, p);
        vm.prank(carol); x.treasury.approve(id); // the other team has no money of its own
        assertEq(_usd(dave), 5_000e6); assertEq(_val(_pot().balance), 1_000e6);
        vm.prank(dave); vm.expectRevert(CipherBase.NotAuthorized.selector); x.treasury.proposePayment(team, address(s.cUSDC), dave, 0, a, p);
    }
    function test_badTeams() public {
        address[] memory m = new address[](2); (m[0], m[1]) = (alice, bob);
        vm.startPrank(alice);
        vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("", m, 2);
        vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("x", m, 1);
        vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("x", m, 3);
        m[1] = alice; vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("x", m, 2);
        m[1] = address(0); vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("x", m, 2);
        (m[0], m[1]) = (bob, carol); vm.expectRevert(CipherShared.BadInput.selector); x.treasury.create("x", m, 2);
        vm.stopPrank();
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(x.treasury), alice);
        vm.prank(alice); vm.expectRevert(CipherShared.BadInput.selector); x.treasury.fund(99, address(s.cUSDC), a, p);
    }
    function test_hcu_eightMembers() public {
        address[] memory m = new address[](8);
        for (uint256 i; i < 8; ++i) m[i] = i == 0 ? alice : i == 1 ? bob : address(uint160(0xBEEF + i));
        vm.prank(alice); team = x.treasury.create("Big", m, 2);
        resetHCU(); _fund(alice, 1_000e6); _m("treasury.fund");
        _budget(900e6);
        uint256 id = _propose(alice, dave, 1e6);
        uint256 g = gasleft();
        resetHCU(); vm.prank(bob); x.treasury.approve(id); _m("treasury.approve(pays, budget, 8 members)");
        console2.log("gas", g - gasleft());
        assertEq(_usd(dave), 5_001e6);
    }
}
