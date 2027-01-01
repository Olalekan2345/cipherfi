// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherShared} from "../src/core/CipherShared.sol";
import {CipherPayroll} from "../src/payroll/CipherPayroll.sol";
import {CipherDates} from "../src/libraries/CipherDates.sol";

contract PayrollTest is Base {
    CipherPayroll r;
    address dave; uint256 daveKey;
    uint256 id;
    uint48 constant DAY1 = 1_798_761_600; // 1 January 2027, 00:00 UTC
    CipherPayroll.Every constant MANUAL = CipherPayroll.Every.Manual;
    CipherPayroll.Every constant WEEK = CipherPayroll.Every.Week;
    CipherPayroll.Every constant MONTH = CipherPayroll.Every.Month;

    function setUp() public override {
        super.setUp();
        (dave, daveKey) = makeAddrAndKey("dave");
        address[] memory t = new address[](3);
        (t[0], t[1], t[2]) = (address(s.cUSDC), address(s.cUSDT), address(s.cBNB));
        r = _deployPayroll(t, s.passport, s.pay);
        vm.prank(alice); s.cUSDC.setOperator(address(r), FOREVER);
        id = _create(MONTH, DAY1 + 24 days, false, _a(bob, carol), _v(1_000e6, 700e6)); // payday on the 25th
    }

    // ------------------------------------------------------------ helpers
    function _a(address x) internal pure returns (address[] memory a) { a = new address[](1); a[0] = x; }
    function _a(address x, address y) internal pure returns (address[] memory a) { a = new address[](2); (a[0], a[1]) = (x, y); }
    function _v(uint64 x) internal pure returns (uint64[] memory a) { a = new uint64[](1); a[0] = x; }
    function _v(uint64 x, uint64 y) internal pure returns (uint64[] memory a) { a = new uint64[](2); (a[0], a[1]) = (x, y); }
    function _enc(uint64[] memory v, address by) internal returns (externalEuint64[] memory a, bytes memory p) {
        TypedValue[] memory t = new TypedValue[](v.length);
        for (uint256 i; i < v.length; ++i) t[i] = TypedValue(5, v[i]);
        EncryptedInput memory e = encryptValues(t, address(r), by);
        a = new externalEuint64[](v.length);
        for (uint256 i; i < v.length; ++i) a[i] = externalEuint64.wrap(e._h[i]);
        p = e._ip;
    }
    function _create(CipherPayroll.Every every, uint48 at, bool open, address[] memory who, uint64[] memory v) internal returns (uint256) {
        (externalEuint64[] memory a, bytes memory p) = _enc(v, alice);
        vm.prank(alice); return r.create(address(s.cUSDC), every, at, open, who, a, p);
    }
    function _set(address[] memory who, uint64[] memory v) internal {
        (externalEuint64[] memory a, bytes memory p) = _enc(v, alice);
        vm.prank(alice); r.setPeople(id, who, a, p);
    }
    function _exact(uint32 run, bool payday, address[] memory who, uint64[] memory v) internal {
        (externalEuint64[] memory a, bytes memory p) = _enc(v, alice);
        vm.prank(alice); r.payExact(id, run, payday, who, a, p);
    }
    function _pay(address by, uint32 run, bool payday, address[] memory who) internal { vm.prank(by); r.pay(id, run, payday, who); }
    function _last(address who) internal view returns (CipherPayroll.Payment memory) { CipherPayroll.Payment[] memory h = r.paymentsOf(id, who); return h[h.length - 1]; }
    function read(euint64 h, address c, uint256 k) external returns (uint64) { return decrypt(h, c, k); }
    /// Readable by `k` under the payroll itself and under Cipher Pay, which the app's one signature already covers.
    function _reads(euint64 h, uint256 k, uint64 want) internal { assertEq(decrypt(h, address(r), k), want); assertEq(decrypt(h, address(s.pay), k), want); }
    function _refuses(euint64 h, uint256 k) internal {
        vm.expectRevert(); this.read(h, address(r), k);
        vm.expectRevert(); this.read(h, address(s.pay), k);
    }

    // ------------------------------------------------------------ paying
    function test_paysEveryoneTheirUsualAmount() public {
        _pay(alice, 1, true, _a(bob, carol));
        assertEq(_usd(bob), 6_000e6); assertEq(_usd(carol), 5_700e6); assertEq(_usd(alice), 3_300e6);
        assertEq(r.payroll(id).run, 1); assertEq(r.payroll(id).nextAt, DAY1 + 55 days); // 25 February
        assertEq(_bal(s.cUSDC, address(r)), 0); // it never holds money
    }
    function test_neverTwiceInOneRun() public {
        _pay(alice, 1, true, _a(bob, bob));
        _pay(alice, 1, true, _a(bob));
        assertEq(_usd(bob), 6_000e6); assertEq(r.paymentsOf(id, bob).length, 1);
        (externalEuint64[] memory a, bytes memory p) = _enc(_v(5e6), alice);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); r.payExact(id, 1, true, _a(bob), a, p);
        _pay(alice, 2, false, _a(bob)); // a new run pays again
        assertEq(_usd(bob), 7_000e6); assertEq(r.paymentsOf(id, bob).length, 2);
    }
    function test_notCoveredMovesNothingAndCanBeRetried() public {
        _set(_a(carol), _v(4_500e6));
        _pay(alice, 1, true, _a(bob, carol)); // 5,000 covers Bob, then not Carol
        assertEq(_usd(bob), 6_000e6); assertEq(_usd(carol), 5_000e6);
        assertEq(_val(_last(carol).due), 4_500e6); assertEq(_val(_last(carol).paid), 0);
        vm.prank(bob); s.cUSDC.setOperator(address(s.pay), FOREVER);
        (externalEuint64 x, bytes memory p) = encryptUint64(1_000e6, address(s.cUSDC), bob);
        vm.prank(bob); s.cUSDC.confidentialTransfer(alice, x, p);
        _pay(alice, 1, true, _a(bob, carol));
        assertEq(_usd(carol), 9_500e6); assertEq(_usd(bob), 5_000e6); assertEq(_usd(alice), 500e6);
        assertEq(_val(_last(carol).paid), 4_500e6);
    }
    function test_exactAmountForOneRunOnly() public {
        _exact(1, true, _a(bob), _v(1_250e6));
        _pay(alice, 1, true, _a(carol));
        assertEq(_usd(bob), 6_250e6); assertEq(_usd(carol), 5_700e6);
        _pay(alice, 2, true, _a(bob));
        assertEq(_usd(bob), 7_250e6); // back to the usual 1,000
    }
    function test_changeAndRemove() public {
        _pay(alice, 1, true, _a(bob));
        _set(_a(bob, dave), _v(1_100e6, 10e6));
        assertEq(r.listOf(id).length, 3); assertEq(r.jobsOf(bob).length, 1); assertEq(r.jobsOf(dave)[0], id);
        assertEq(_val(_last(bob).due), 1_000e6); // what was paid keeps its amount
        vm.prank(alice); r.remove(id, _a(carol));
        vm.prank(alice); vm.expectRevert(CipherShared.BadInput.selector); r.pay(id, 2, true, _a(bob, carol));
        vm.prank(alice); vm.expectRevert(CipherShared.BadInput.selector); r.remove(id, _a(carol));
        _pay(alice, 2, true, _a(bob, dave));
        assertEq(_usd(bob), 7_100e6); assertEq(_usd(dave), 10e6);
        _set(_a(carol), _v(1e6)); // back again, still one place on the list
        assertEq(r.listOf(id).length, 3); assertEq(r.jobsOf(carol).length, 1);
    }

    // ------------------------------------------------------------ who can read
    function test_onlyAdminAndThePersonRead() public {
        _exact(1, true, _a(bob), _v(1_250e6));
        euint64 usual = r.person(id, bob).usual;
        _reads(usual, aliceKey, 1_000e6); _reads(usual, bobKey, 1_000e6);
        _refuses(usual, carolKey); _refuses(usual, daveKey);
        _reads(_last(bob).due, aliceKey, 1_250e6); _reads(_last(bob).due, bobKey, 1_250e6);
        _reads(_last(bob).paid, aliceKey, 1_250e6); _reads(_last(bob).paid, bobKey, 1_250e6);
        _refuses(_last(bob).due, carolKey); _refuses(_last(bob).paid, carolKey);
    }
    function test_toppedUpPaymentStaysReadable() public {
        _set(_a(bob), _v(6_000e6)); _pay(alice, 1, true, _a(bob)); // not covered
        vm.startPrank(alice); usdc.mint(alice, 1_000e6); wUSDC.wrap(alice, 1_000e6); vm.stopPrank();
        _pay(alice, 1, true, _a(bob));
        _reads(_last(bob).paid, aliceKey, 6_000e6); _reads(_last(bob).paid, bobKey, 6_000e6); _refuses(_last(bob).paid, carolKey);
    }

    // ------------------------------------------------------------ who can act
    function test_strangersCannotChangeOrPay() public {
        vm.startPrank(bob);
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.pay(id, 1, true, _a(bob));
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.remove(id, _a(carol));
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.setPlan(id, WEEK, DAY1 + 30 days, true);
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.pay(99, 1, true, _a(bob));
        vm.stopPrank();
        (externalEuint64[] memory a, bytes memory p) = _enc(_v(9_000e6), bob);
        vm.startPrank(bob);
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.setPeople(id, _a(bob), a, p);
        vm.expectRevert(CipherBase.NotAuthorized.selector); r.payExact(id, 1, true, _a(bob), a, p);
        vm.stopPrank();
    }
    function test_openPaydayOnlyOnceItIsDue() public {
        vm.prank(alice); r.setPlan(id, WEEK, DAY1 + 7 days, true);
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 1, true, _a(bob));
        vm.warp(DAY1 + 7 days);
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 1, false, _a(bob)); // can't call it an extra run
        _pay(bob, 1, true, _a(bob)); _pay(carol, 1, true, _a(carol));
        assertEq(_usd(bob), 6_000e6); assertEq(_usd(carol), 5_700e6);
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 2, true, _a(bob)); // next week
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); r.pay(id, 3, true, _a(bob));
        vm.prank(alice); r.setPlan(id, WEEK, DAY1 + 14 days, false);
        vm.warp(DAY1 + 20 days);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); r.pay(id, 2, true, _a(bob));
    }
    /// A bonus run is for the people the admin picked. Nobody may add themselves to it.
    function test_nobodyJoinsAnExtraRun() public {
        vm.prank(alice); r.setPlan(id, WEEK, DAY1 + 7 days, true);
        _exact(1, false, _a(carol), _v(50e6));
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 1, true, _a(bob));
        vm.warp(DAY1 + 8 days);
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 1, true, _a(bob));
        _pay(bob, 2, true, _a(bob)); // the scheduled one
        assertEq(_usd(bob), 6_000e6); assertEq(_usd(carol), 5_050e6);
    }
    /// The admin may pay early. Others still have to wait for the day itself.
    function test_earlyRunStaysClosedUntilItsDay() public {
        vm.prank(alice); r.setPlan(id, WEEK, DAY1 + 7 days, true);
        _pay(alice, 1, true, _a(carol));
        vm.prank(bob); vm.expectRevert(CipherPayroll.TooSoon.selector); r.pay(id, 1, true, _a(bob));
        vm.warp(DAY1 + 7 days); _pay(bob, 1, true, _a(bob));
        assertEq(_usd(bob), 6_000e6); assertEq(r.payroll(id).nextAt, DAY1 + 14 days);
    }

    // ------------------------------------------------------------ schedule
    function test_newcomersCannotCollectEarlierPaydays() public {
        vm.prank(alice); r.setPlan(id, MONTH, DAY1 + 24 days, true);
        vm.warp(DAY1 + 24 days);
        _pay(bob, 1, true, _a(bob, carol));
        _set(_a(dave), _v(500e6));
        vm.expectRevert(CipherPayroll.TooSoon.selector); _pay(dave, 1, false, _a(dave));
        // Leaving and coming back doesn't open it either.
        vm.prank(alice); r.remove(id, _a(carol));
        _set(_a(carol), _v(700e6));
        vm.expectRevert(CipherPayroll.TooSoon.selector); _pay(carol, 1, false, _a(carol));
        // The admin may still include them, and the next payday is theirs as usual.
        _pay(alice, 1, false, _a(dave));
        vm.warp(r.payroll(id).nextAt);
        _pay(dave, 2, true, _a(dave));
        assertEq(decrypt(_last(dave).paid, address(r), daveKey), 500e6); assertEq(r.paymentsOf(id, dave).length, 2);
    }
    function test_openingUpNeverReachesBack() public {
        vm.warp(DAY1 + 24 days);
        _pay(alice, 1, true, _a(bob)); // carol is left out on purpose
        vm.prank(alice); r.setPlan(id, MONTH, DAY1 + 55 days, true);
        vm.expectRevert(CipherPayroll.TooSoon.selector); _pay(carol, 1, false, _a(carol));
    }
    function test_monthlyKeepsItsDay() public {
        assertEq(r.payroll(id).nextAt, DAY1 + 24 days);
        uint256[5] memory want = [uint256(31), 28, 31, 30, 31]; // January to May 2027
        uint256 at = DAY1 + 24 days;
        for (uint32 i; i < 5; ++i) { _pay(alice, i + 1, true, _a(carol)); at += want[i] * 1 days; assertEq(r.payroll(id).nextAt, at); }
        assertEq(CipherDates.dayOfMonth(r.payroll(id).nextAt), 25);
    }
    function test_missedPaydaysAreSkipped() public {
        vm.warp(DAY1 + 100 days); // 11 April
        _pay(alice, 1, true, _a(bob));
        assertEq(r.payroll(id).nextAt, DAY1 + 114 days); // 25 April
        _pay(alice, 2, false, _a(bob)); // an extra run leaves the schedule alone
        assertEq(r.payroll(id).nextAt, DAY1 + 114 days);
    }
    function test_dates() public pure {
        (uint256 y, uint256 m, uint256 d) = CipherDates.civil(DAY1); assertEq(y * 10_000 + m * 100 + d, 20270101);
        (y, m, d) = CipherDates.civil(1_709_164_800); assertEq(y * 10_000 + m * 100 + d, 20240229);
        assertEq(CipherDates.daysInMonth(1_709_164_800), 29);
        assertEq(CipherDates.daysInMonth(4_105_123_200), 28); // February 2100 has no leap day
    }
    /// Walking on by the month's length always lands on the same day of the next month.
    function testFuzz_monthStep(uint256 t) public pure {
        t = bound(t, 1_700_000_000, 7_000_000_000);
        (uint256 y, uint256 m, uint256 d) = CipherDates.civil(t);
        if (d > 28) return;
        (uint256 y2, uint256 m2, uint256 d2) = CipherDates.civil(t + CipherDates.daysInMonth(t) * 1 days);
        assertEq(d2, d); assertEq(y2 * 12 + m2, y * 12 + m + 1);
    }

    // ------------------------------------------------------------ input
    function test_badInput() public {
        address[] memory none = new address[](0); externalEuint64[] memory no = new externalEuint64[](0);
        vm.startPrank(alice);
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(usdc), MANUAL, 0, false, none, no, "");
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(s.cUSDC), MANUAL, DAY1 + 30 days, false, none, no, "");
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(s.cUSDC), MANUAL, 0, true, none, no, "");
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(s.cUSDC), WEEK, 0, false, none, no, "");
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(s.cUSDC), WEEK, DAY1 + 400 days, false, none, no, "");
        vm.expectRevert(CipherShared.BadInput.selector); r.create(address(s.cUSDC), MONTH, DAY1 + 28 days, false, none, no, ""); // the 29th
        assertEq(r.create(address(s.cUSDC), MANUAL, 0, false, none, no, ""), id + 1); // an empty one is fine
        vm.expectRevert(CipherShared.BadInput.selector); r.pay(id, 1, true, none);
        vm.expectRevert(CipherShared.BadInput.selector); r.pay(id, 1, true, _a(dave));
        vm.expectRevert(CipherShared.BadInput.selector); r.pay(id, 1, true, new address[](17));
        vm.expectRevert(CipherShared.BadInput.selector); r.setPeople(id, none, no, "");
        vm.stopPrank();
        (externalEuint64[] memory a, bytes memory p) = _enc(_v(1e6), alice);
        vm.startPrank(alice);
        vm.expectRevert(CipherShared.BadInput.selector); r.setPeople(id, _a(alice), a, p);
        vm.expectRevert(CipherShared.BadInput.selector); r.setPeople(id, _a(address(0)), a, p);
        vm.expectRevert(CipherShared.BadInput.selector); r.setPeople(id, _a(bob, carol), a, p);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ limits
    function _m(string memory name, uint256 g) internal {
        FhevmHCUMeter memory h = lastHCU();
        console2.log(name, h.transaction, h.maxHandle, g);
        assertLt(h.transaction, 20_000_000, name); assertLt(h.maxHandle, 5_000_000, name); assertLt(g, 12_000_000, name);
    }
    function test_hcu() public {
        address[] memory who = new address[](16); uint64[] memory v = new uint64[](16);
        for (uint256 i; i < 16; ++i) (who[i], v[i]) = (address(uint160(0xB0B0 + i)), 1e6);
        (externalEuint64[] memory a, bytes memory p) = _enc(v, alice);
        resetHCU(); uint256 g = gasleft();
        vm.prank(alice); id = r.create(address(s.cUSDC), MONTH, DAY1 + 24 days, false, who, a, p); _m("payroll.create(16)", g - gasleft());
        resetHCU(); g = gasleft(); _pay(alice, 1, true, who); _m("payroll.pay(16)", g - gasleft());
        resetHCU(); g = gasleft(); _pay(alice, 1, true, who); _m("payroll.pay(16, again)", g - gasleft());
        for (uint256 i; i < 16; ++i) v[i] = 2e6;
        (a, p) = _enc(v, alice);
        resetHCU(); g = gasleft(); vm.prank(alice); r.payExact(id, 2, true, who, a, p); _m("payroll.payExact(16)", g - gasleft());
        assertEq(_usd(who[15]), 3e6);
    }
}
