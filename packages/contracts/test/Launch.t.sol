// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherShared} from "../src/core/CipherShared.sol";
import {CipherLaunch} from "../src/launch/CipherLaunch.sol";
import {CipherMint} from "../src/launch/CipherMint.sol";
import {CipherToken} from "../src/launch/CipherToken.sol";

contract LaunchTest is Base {
    CipherLaunch l;
    CipherToken t;
    address dave; uint256 daveKey;
    uint256 id;
    uint64 constant SUPPLY = 1_000_000e6;

    function setUp() public override {
        super.setUp();
        (dave, daveKey) = makeAddrAndKey("dave");
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (address(s.cUSDC), address(s.cUSDT), address(s.cBNB));
        l = _deployLaunch(m, s.passport, s.pay);
        address[3] memory us = [alice, bob, carol];
        for (uint256 i; i < 3; ++i) { vm.prank(us[i]); s.cUSDC.setOperator(address(l), FOREVER); }
        id = _launch(0, 3);
        t = CipherToken(l.coin(id).token);
    }

    // ------------------------------------------------------------ helpers
    function _launch(uint16 share, uint16 least) internal returns (uint256) {
        vm.prank(dave); return l.launch(CipherLaunch.Plan("Sleepy Cat", "NAP", hex"89504e47", address(s.cUSDC), SUPPLY, share, least, 10 minutes));
    }
    function _order(address who, uint64 money, uint64 tokens, bool hasty) internal {
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(money, tokens, address(l), who);
        vm.prank(who); l.order(id, a, b, p, hasty);
    }
    function _buy(address who, uint64 v) internal { _order(who, v, 0, false); }
    function _sell(address who, uint64 v) internal { _order(who, 0, v, false); }
    function _a() internal pure returns (address[] memory a) { a = new address[](0); }
    function _a(address x) internal pure returns (address[] memory a) { a = new address[](1); a[0] = x; }
    function _all() internal view returns (address[] memory a) { a = new address[](3); (a[0], a[1], a[2]) = (alice, bob, carol); }
    function _opened(uint32 n) internal returns (uint64 m, uint64 k, bytes memory p) {
        CipherLaunch.Round memory r = l.round(id, n);
        if (n == 0) { (m, p) = decryptPublicWithSignatures(r.moneyIn); return (m, 0, p); }
        Plaintexts memory v;
        (v, p) = decryptPublicWithSignatures(euint64.unwrap(r.moneyIn), euint64.unwrap(r.tokensIn));
        (m, k) = (v.plaintext(r.moneyIn), v.plaintext(r.tokensIn));
    }
    function _finish(address[] memory who) internal {
        uint32 n = l.coin(id).round;
        vm.warp(l.round(id, n).endsAt);
        l.close(id);
        (uint64 m, uint64 k, bytes memory p) = _opened(n);
        l.settle(id, m, k, p, who);
    }
    /// 300 raised by three people, so half a million tokens at 0.0006 and a pool of 300 against the other half.
    function _live() internal { _buy(alice, 100e6); _buy(bob, 50e6); _buy(carol, 150e6); _finish(_all()); }
    function _coins(address who) internal returns (uint64) { return _bal(t, who); }
    function read(euint64 h, address c, uint256 k) external returns (uint64) { return decrypt(h, c, k); }

    function open(euint64 h) external returns (uint64) { return decryptPublic(h); }

    // ------------------------------------------------------------ token
    function test_tokenIsFixedAndDescribesItself() public {
        assertEq(t.name(), "Sleepy Cat"); assertEq(t.symbol(), "NAP"); assertEq(t.decimals(), 6); assertEq(t.supply(), SUPPLY);
        assertEq(t.picture(), hex"89504e47");
        assertEq(t.contractURI(), "data:application/json;base64,eyJuYW1lIjoiU2xlZXB5IENhdCIsInN5bWJvbCI6Ik5BUCIsImltYWdlIjoiZGF0YTppbWFnZS9wbmc7YmFzZTY0LGlWQk9Sdz09In0=");
        assertEq(_coins(address(l)), SUPPLY);
        assertEq(decryptPublic(t.confidentialTotalSupply()), SUPPLY);
    }
    function test_pictureIsOptionalAndCapped() public {
        CipherMint m = l.mint();
        CipherToken plain = m.make("x", "AB", "", 5e6, address(s.pay));
        assertEq(plain.picture().length, 0); assertEq(plain.contractURI(), "data:application/json;base64,eyJuYW1lIjoieCIsInN5bWJvbCI6IkFCIn0=");
        bytes memory big = new bytes(8_192); big[8_191] = 0x07;
        assertEq(m.make("x", "AB", big, 5e6, address(s.pay)).picture(), big);
        vm.expectRevert(CipherMint.BadPicture.selector); m.make("x", "AB", new bytes(8_193), 5e6, address(s.pay));
    }
    function test_namesCannotBreakOut() public {
        CipherMint m = l.mint();
        string[6] memory bad = ["", " x", 'a"b', "a\\b", "a\nb", "123456789012345678901234567890123"];
        for (uint256 i; i < bad.length; ++i) { vm.expectRevert(CipherMint.BadName.selector); m.make(bad[i], "AB", "", 5e6, address(s.pay)); }
        string[4] memory sym = ["A", "ab", "A B", "ABCDEFGHIJK"];
        for (uint256 i; i < sym.length; ++i) { vm.expectRevert(CipherMint.BadName.selector); m.make("ok", sym[i], "", 5e6, address(s.pay)); }
        m.make(unicode"Mèmé 猫", "M3", "", 5e6, address(s.pay));
    }
    function test_onlyTheHolderCanSpend() public {
        _live();
        assertTrue(t.isOperator(alice, address(l))); assertFalse(t.isOperator(alice, bob));
        (externalEuint64 a, bytes memory p) = encryptUint64(5e6, address(t), bob);
        vm.prank(bob); vm.expectRevert(); t.confidentialTransferFrom(alice, bob, a, p);
        uint64 had = _coins(alice);
        (a, p) = encryptUint64(5e6, address(t), alice);
        vm.prank(alice); t.confidentialTransfer(dave, a, p);
        assertEq(_coins(alice), had - 5e6); assertEq(_coins(dave), 5e6);
        // Readable with the signature the app already has, by its owner only.
        euint64 h = t.confidentialBalanceOf(dave);
        assertEq(decrypt(h, address(s.pay), daveKey), 5e6);
        vm.expectRevert(); this.read(h, address(s.pay), aliceKey);
    }

    // ------------------------------------------------------------ launch
    function test_everyoneGetsTheSamePrice() public {
        uint64 before = _usd(alice);
        _live();
        assertEq(before - _usd(alice), 100e6);
        assertApproxEqAbs(_coins(alice), 166_666_666_666, 1); // a third of half the supply
        assertApproxEqAbs(_coins(bob), 83_333_333_333, 1);
        assertApproxEqAbs(_coins(carol), 250_000e6, 1);
        CipherLaunch.Coin memory c = l.coin(id);
        assertEq(c.poolMoney, 300e6); assertEq(c.poolTokens, SUPPLY / 2); assertTrue(c.live);
        CipherLaunch.Round memory r = l.round(id, 0);
        assertEq(r.money, 300e6); assertEq(r.tokensOut, SUPPLY / 2); assertEq(r.traders, 3);
    }
    function test_amountsStayPrivate() public {
        _buy(alice, 100e6); _buy(bob, 50e6);
        euint64 mine = l.orderOf(id, 0, alice).money;
        assertEq(decrypt(mine, address(l), aliceKey), 100e6); assertEq(decrypt(mine, address(s.pay), aliceKey), 100e6);
        vm.expectRevert(); this.read(mine, address(l), bobKey);
        vm.expectRevert(); this.read(mine, address(l), daveKey); // not even the creator
        euint64 total = l.round(id, 0).moneyIn;
        vm.expectRevert(); this.read(total, address(l), aliceKey);
        vm.expectRevert(); this.open(total);
    }
    function test_evenALoneBuyerCannotReadTheTotalEarly() public {
        _buy(alice, 100e6);
        assertNotEq(euint64.unwrap(l.round(id, 0).moneyIn), euint64.unwrap(l.orderOf(id, 0, alice).money));
        euint64 total = l.round(id, 0).moneyIn;
        vm.expectRevert(); this.read(total, address(l), aliceKey);
    }
    function test_creatorGetsOnlyTheShownShare() public {
        id = _launch(1_000, 3); t = CipherToken(l.coin(id).token);
        _live();
        assertEq(_coins(dave), SUPPLY / 10);
        assertEq(l.coin(id).poolTokens, SUPPLY * 45 / 100);
        assertEq(l.round(id, 0).tokensOut, SUPPLY * 45 / 100);
    }
    function test_tooFewBuyersGetTheirMoneyBack() public {
        uint64 a = _usd(alice); uint64 b = _usd(bob);
        _buy(alice, 100e6); _buy(bob, 50e6);
        vm.warp(block.timestamp + 10 minutes);
        l.close(id);
        assertTrue(l.coin(id).failed);
        euint64 total = l.round(id, 0).moneyIn; vm.expectRevert(); this.open(total); // the total was never opened
        vm.prank(carol); l.payOut(id, 0, _all());
        assertEq(_usd(alice), a); assertEq(_usd(bob), b);
        l.payOut(id, 0, _all()); assertEq(_usd(alice), a); // once only
        (externalEuint64 x, externalEuint64 y, bytes memory p) = _two(1e6, 0, address(l), alice);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); l.order(id, x, y, p, false);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id);
    }
    function test_aLaunchThatRaisedNothingFails() public {
        uint64 a = _usd(alice);
        _buy(alice, 999); _buy(bob, 0); _buy(carol, 0);
        _finish(_all());
        assertTrue(l.coin(id).failed); assertEq(_usd(alice), a); assertEq(_coins(alice), 0);
    }
    function test_moneyYouDontHaveCountsAsNothing() public {
        _buy(alice, 100e6); _buy(bob, 50e6); _buy(carol, 900_000e6);
        _finish(_all());
        assertEq(l.round(id, 0).money, 150e6); assertEq(_coins(carol), 0);
        assertApproxEqAbs(_coins(alice), uint256(SUPPLY) / 3, 1);
    }
    function test_changeYourMindBeforeTheEnd() public {
        uint64 a = _usd(alice);
        _buy(alice, 100e6); _buy(alice, 20e6); _buy(bob, 50e6); _buy(carol, 50e6);
        assertEq(_val(l.orderOf(id, 0, alice).money), 120e6);
        vm.prank(alice); l.takeBack(id);
        assertEq(_usd(alice), a); assertEq(l.round(id, 0).traders, 2);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); l.takeBack(id);
        _buy(alice, 100e6); // and back again
        assertEq(l.tradersOf(id, 0).length, 3); assertEq(l.roundsOf(id, alice).length, 1);
        vm.warp(l.round(id, 0).endsAt);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); l.takeBack(id); // over is over
        _finish(_all());
        assertEq(_coins(alice), SUPPLY / 4);
    }
    function test_launchRules() public {
        vm.startPrank(dave);
        address m = address(s.cUSDC);
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", address(t), SUPPLY, 0, 3, 10 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, 999e6, 0, 3, 10 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, 1_000_000_000_001e6, 0, 3, 10 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, SUPPLY, 1_001, 3, 10 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, SUPPLY, 0, 0, 10 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, SUPPLY, 0, 3, 4 minutes));
        vm.expectRevert(CipherShared.BadInput.selector); l.launch(CipherLaunch.Plan("x", "AB", "", m, SUPPLY, 0, 3, 8 days));
        vm.stopPrank();
    }

    // ------------------------------------------------------------ trading
    function test_aRoundHasOnePriceForBothDirections() public {
        _live();
        uint64 fees = _usd(dave); uint64 cash = _usd(bob); uint64 tokensA = _coins(alice);
        _buy(alice, 100e6); _sell(bob, 50_000e6); _buy(carol, 50e6);
        _finish(_all());
        // Pot: 300 + 150 - 1% against 500,000 + 50,000 tokens.
        uint256 money = 300e6 + 148.5e6; uint256 tokens = 550_000e6;
        uint256 sold = 50_000e6 * money / tokens;
        assertApproxEqAbs(_usd(bob) - cash, sold - sold / 100, 2);
        uint256 bought = 148.5e6 * tokens / money;
        assertApproxEqAbs(_coins(alice) - tokensA, bought * 2 / 3, 2);
        assertEq(_usd(dave) - fees, 1.5e6 + sold / 100); // 1% of both sides, to the creator
        CipherLaunch.Coin memory c = l.coin(id);
        assertEq(c.poolMoney, money - sold); assertEq(c.poolTokens, tokens - bought);
        assertGe(uint256(c.poolMoney) * c.poolTokens, uint256(300e6) * 500_000e6); // the pool never loses
    }
    function test_nobodyCanTellBuyersFromSellers() public {
        _live();
        _buy(alice, 10e6); _sell(bob, 10e6);
        CipherLaunch.Order memory a = l.orderOf(id, 1, alice); CipherLaunch.Order memory b = l.orderOf(id, 1, bob);
        for (uint256 i; i < 4; ++i) {
            euint64 h = i == 0 ? a.money : i == 1 ? a.tokens : i == 2 ? b.money : b.tokens;
            assertNotEq(euint64.unwrap(h), 0); // all four exist, whatever the direction
            vm.expectRevert(); this.read(h, address(l), carolKey);
        }
    }
    function test_newcomersCanTradeEitherWay() public {
        _live();
        // Never held the token, and never held any money.
        vm.startPrank(dave); s.cUSDC.setOperator(address(l), FOREVER); vm.stopPrank();
        address erin = makeAddr("erin"); vm.prank(erin); s.cUSDC.setOperator(address(l), FOREVER);
        (externalEuint64 a, bytes memory p) = encryptUint64(9_000e6, address(t), alice);
        vm.prank(alice); t.confidentialTransfer(erin, a, p);
        (a, p) = encryptUint64(10e6, address(s.cUSDC), alice);
        vm.prank(alice); s.cUSDC.confidentialTransfer(dave, a, p);
        _buy(dave, 10e6); _sell(erin, 9_000e6);
        address[] memory two = new address[](2); (two[0], two[1]) = (dave, erin);
        vm.warp(block.timestamp + 2 minutes);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id);
        _buy(bob, 0);
        _finish(two);
        assertGt(_coins(dave), 0); assertEq(_coins(erin), 0); assertGt(_usd(erin), 0);
    }
    function test_aSmallRoundWaitsForACrowd() public {
        _live();
        _order(alice, 10e6, 0, true); _buy(bob, 10e6);
        vm.warp(block.timestamp + 2 minutes);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id); // bob didn't agree
        _order(bob, 0, 0, true);
        _finish(_all());
        assertEq(l.round(id, 1).money, 20e6);
        // The order of agreement doesn't matter: taking the consent back counts too.
        _order(alice, 1e6, 0, true); _order(alice, 0, 0, false);
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id);
        vm.prank(alice); l.takeBack(id);
        assertEq(l.round(id, 2).traders, 0); assertEq(l.round(id, 2).hasty, 0); assertEq(l.round(id, 2).endsAt, 0);
    }
    function test_theNextRoundCollectsWhileOneIsOpened() public {
        _live();
        _buy(alice, 10e6); _buy(bob, 10e6); _buy(carol, 10e6);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id); // still collecting
        vm.warp(block.timestamp + 2 minutes); l.close(id);
        assertEq(l.coin(id).round, 2);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); l.takeBack(id);
        _order(bob, 5e6, 0, true);
        vm.warp(block.timestamp + 2 minutes);
        vm.expectRevert(CipherShared.WrongState.selector); l.close(id); // one at a time, the price builds on the last
        (uint64 m, uint64 k, bytes memory p) = _opened(1);
        l.settle(id, m, k, p, _a(alice));
        l.close(id);
        (m, k, p) = _opened(2); l.settle(id, m, k, p, _a(bob));
        assertEq(l.round(id, 2).money, 5e6);
        assertEq(l.roundsFrom(id, 0, 10).length, 4); assertEq(l.roundsFrom(id, 2, 1).length, 1); assertEq(l.roundsFrom(id, 9, 1).length, 0);
    }
    function test_totalsNeedZamasProof() public {
        _buy(alice, 100e6); _buy(bob, 50e6); _buy(carol, 150e6);
        vm.warp(l.round(id, 0).endsAt);
        vm.expectRevert(CipherShared.WrongState.selector); l.settle(id, 300e6, 0, "", _a()); // not closed yet
        l.close(id);
        (, , bytes memory p) = _opened(0);
        vm.expectRevert(); l.settle(id, 301e6, 0, p, _a());
        l.settle(id, 300e6, 0, p, _a());
        vm.expectRevert(CipherShared.WrongState.selector); l.settle(id, 300e6, 0, p, _a());
    }
    function test_aProofIsForOneRoundOnly() public {
        _live();
        _order(alice, 300e6, 0, true);
        vm.warp(l.round(id, 1).endsAt);
        l.close(id);
        (, , bytes memory old) = _opened(0);
        vm.expectRevert(); l.settle(id, 300e6, 0, old, _a());
        (, , bytes memory p) = _opened(1);
        l.settle(id, 300e6, 0, p, _a());
    }
    function test_anyoneCanPayAnyoneButOnlyOnce() public {
        _live();
        uint64 had = _coins(alice); uint64 cash = _usd(alice);
        _buy(alice, 10e6); _buy(bob, 10e6); _buy(carol, 10e6);
        _finish(_a());
        assertEq(_coins(alice), had);
        vm.prank(dave); l.payOut(id, 1, _a(alice));
        uint64 now_ = _coins(alice); assertGt(now_, had); assertEq(_usd(alice), cash - 10e6);
        address[] memory twice = new address[](3); (twice[0], twice[1], twice[2]) = (alice, alice, dave);
        l.payOut(id, 1, twice); assertEq(_coins(alice), now_); assertEq(_coins(dave), 0);
        vm.expectRevert(CipherShared.WrongState.selector); l.payOut(id, 2, _a(alice)); // round still open
    }
    function test_ifZamaNeverAnswersEverythingGoesBack() public {
        _live();
        uint64 cash = _usd(alice); uint64 coins = _coins(bob); CipherLaunch.Coin memory c = l.coin(id);
        _buy(alice, 10e6); _sell(bob, 7e6); _buy(carol, 10e6);
        vm.warp(block.timestamp + 2 minutes); l.close(id);
        vm.expectRevert(CipherShared.WrongState.selector); l.undo(id);
        vm.warp(block.timestamp + 1 days); l.undo(id);
        l.payOut(id, 1, _all());
        assertEq(_usd(alice), cash); assertEq(_coins(bob), coins);
        assertEq(l.coin(id).poolMoney, c.poolMoney); assertFalse(l.coin(id).failed);
        _buy(alice, 10e6); // trading goes on
        // The same way out exists for a launch.
        id = _launch(0, 1); cash = _usd(alice); _buy(alice, 10e6);
        vm.warp(block.timestamp + 10 minutes); l.close(id); vm.warp(block.timestamp + 1 days); l.undo(id); l.payOut(id, 0, _a(alice));
        assertEq(_usd(alice), cash); assertTrue(l.coin(id).failed);
    }
    function test_coinsDontShareMoney() public {
        _live();
        uint256 first = id; id = _launch(0, 1);
        _buy(alice, 1_000e6); _finish(_a(alice));
        assertEq(l.coin(first).poolMoney, 300e6); assertEq(l.coin(id).poolMoney, 1_000e6);
        assertEq(l.coinsOf(alice).length, 2); assertEq(l.coinsOf(dave).length, 2);
    }

    /// Whatever people do, the launchpad holds at least what the pool needs after everyone was paid, and the
    /// pool's product never falls.
    function testFuzz_alwaysSolvent(uint256 seed) public {
        _live();
        address[3] memory us = [alice, bob, carol];
        for (uint32 n = 1; n <= 3; ++n) {
            CipherLaunch.Coin memory c = l.coin(id);
            for (uint256 i; i < 3; ++i) {
                seed = uint256(keccak256(abi.encode(seed)));
                uint64 m = seed % 3 == 0 ? 0 : uint64((seed >> 8) % 600e6); uint64 k = seed % 3 == 1 ? 0 : uint64((seed >> 72) % 300_000e6);
                _order(us[i], m, k, true);
            }
            _finish(_all());
            CipherLaunch.Coin memory d = l.coin(id);
            assertGe(uint256(d.poolMoney) * d.poolTokens, uint256(c.poolMoney) * c.poolTokens);
            assertGe(_usd(address(l)), d.poolMoney); assertLe(_usd(address(l)) - d.poolMoney, 30);
            assertGe(_coins(address(l)), d.poolTokens); assertLe(_coins(address(l)) - d.poolTokens, 30);
        }
    }

    // ------------------------------------------------------------ limits
    function _m(string memory what, uint256 g) internal {
        FhevmHCUMeter memory h = lastHCU();
        console2.log(what, h.transaction, h.maxHandle, g);
        assertLt(h.transaction, 20_000_000, what); assertLt(h.maxHandle, 5_000_000, what); assertLt(g, 12_000_000, what);
    }
    function test_hcu() public {
        bytes memory big = new bytes(8_192); address money = address(s.cUSDC);
        resetHCU(); uint256 g = gasleft(); vm.prank(dave); id = l.launch(CipherLaunch.Plan("x", "AB", big, money, SUPPLY, 500, 3, 10 minutes)); _m("launch.launch", g - gasleft());
        _buy(alice, 100e6); _buy(bob, 50e6); _buy(carol, 150e6);
        vm.warp(l.round(id, 0).endsAt); l.close(id); (uint64 m, uint64 k, bytes memory p) = _opened(0);
        address[] memory who = _all();
        resetHCU(); g = gasleft(); l.settle(id, m, k, p, who); _m("launch.settle(round 0, 3 paid)", g - gasleft());
        (externalEuint64 a, externalEuint64 b, bytes memory q) = _two(5e6, 5e6, address(l), alice);
        resetHCU(); g = gasleft(); vm.prank(alice); l.order(id, a, b, q, false); _m("launch.order", g - gasleft());
        resetHCU(); g = gasleft(); vm.prank(alice); l.order(id, a, b, q, false); _m("launch.order(again)", g - gasleft());
        _buy(bob, 5e6); _sell(carol, 5e6);
        resetHCU(); g = gasleft(); vm.prank(alice); l.takeBack(id); _m("launch.takeBack", g - gasleft());
        _buy(alice, 5e6);
        vm.warp(block.timestamp + 2 minutes);
        resetHCU(); g = gasleft(); l.close(id); _m("launch.close", g - gasleft());
        (m, k, p) = _opened(1);
        resetHCU(); g = gasleft(); l.settle(id, m, k, p, _a()); _m("launch.settle(nobody paid)", g - gasleft());
        resetHCU(); g = gasleft(); l.payOut(id, 1, _a(alice)); _m("launch.payOut(1)", g - gasleft());
        address[] memory two = new address[](2); (two[0], two[1]) = (bob, carol);
        resetHCU(); g = gasleft(); l.payOut(id, 1, two); _m("launch.payOut(2)", g - gasleft());
    }
    function test_contractsFit() public {
        if (address(l).code.length > 24_576) vm.skip(keccak256(bytes(vm.envOr("FOUNDRY_PROFILE", string("")))) == keccak256("quick")); // that build isn't optimised
        console2.log("launch", address(l).code.length, "mint", address(l.mint()).code.length);
        assertLt(address(l).code.length, 24_576); assertLt(address(l.mint()).code.length, 24_576);
    }
}
