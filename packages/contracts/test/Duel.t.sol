// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {CipherBase} from "../src/core/CipherBase.sol";
import {CipherShared} from "../src/core/CipherShared.sol";
import {CipherDuel} from "../src/games/CipherDuel.sol";

contract DuelTest is Base {
    CipherDuel d;
    uint64 constant FIVE = 5e6;

    function setUp() public override {
        super.setUp();
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (address(s.cUSDC), address(s.cUSDT), address(s.cBNB));
        d = _deployDuel(m, s.passport, s.pay);
        address[3] memory us = [alice, bob, carol];
        for (uint256 i; i < 3; ++i) { vm.prank(us[i]); s.cUSDC.setOperator(address(d), FOREVER); }
    }

    // ------------------------------------------------------------ helpers
    function _start(address who, uint64 stake, address rival, uint8 move) internal returns (uint256 id) {
        address c = address(s.cUSDC);
        (externalEuint8 m, bytes memory p) = encryptUint8(move, address(d), who);
        vm.prank(who); return d.start(c, stake, rival, m, p);
    }
    function _play(address who, uint256 id, uint8 move) internal {
        (externalEuint8 m, bytes memory p) = encryptUint8(move, address(d), who);
        vm.prank(who); d.play(id, m, p);
    }
    function _house(address who, uint64 stake, uint8 move) internal returns (uint256 id) {
        address c = address(s.cUSDC);
        (externalEuint8 m, bytes memory p) = encryptUint8(move, address(d), who);
        vm.prank(who); return d.playHouse(c, stake, m, p);
    }
    function _fund(address who, uint64 v) internal {
        address c = address(s.cUSDC);
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(d), who);
        vm.prank(who); d.fund(c, a, p);
    }
    function _v(euint8 h) internal returns (uint8) { return uint8(plaintextOf(h)); }
    function read(euint8 h, address c, uint256 k) external returns (uint8) { return decrypt(h, c, k); }

    // ------------------------------------------------------------ two players
    function test_everyPairOfMovesPaysTheRightPlayer() public {
        for (uint8 a; a < 3; ++a) for (uint8 b; b < 3; ++b) {
            uint64 ua = _usd(alice); uint64 ub = _usd(bob);
            uint256 id = _start(alice, FIVE, address(0), a);
            assertEq(_usd(alice), ua - FIVE);
            _play(bob, id, b);
            uint8 want = a == b ? 0 : (a == 1 && b == 0) || (a == 2 && b == 1) || (a == 0 && b == 2) ? 1 : 2; // paper beats rock, scissors beat paper, rock beats scissors
            assertEq(_v(d.game(id).outcome), want);
            assertEq(_usd(alice), want == 1 ? ua + FIVE : want == 2 ? ua - FIVE : ua);
            assertEq(_usd(bob), want == 2 ? ub + FIVE : want == 1 ? ub - FIVE : ub);
        }
        assertEq(_usd(address(d)), 0);
    }
    function test_nobodyCanPeekBeforeTheEnd() public {
        uint256 id = _start(alice, FIVE, bob, 1);
        euint8 h = d.game(id).first;
        assertEq(decrypt(h, address(s.pay), aliceKey), 1);
        vm.expectRevert(); this.read(h, address(d), bobKey);
        vm.expectRevert(); this.read(h, address(s.pay), bobKey);
        _play(bob, id, 0);
        // Now both see both moves and the result, and nobody else does.
        CipherDuel.Game memory g = d.game(id);
        assertEq(decrypt(g.first, address(s.pay), bobKey), 1); assertEq(decrypt(g.second, address(s.pay), aliceKey), 0);
        assertEq(decrypt(g.outcome, address(s.pay), aliceKey), 1); assertEq(decrypt(g.outcome, address(s.pay), bobKey), 1);
        vm.expectRevert(); this.read(g.outcome, address(d), carolKey);
        vm.expectRevert(); this.read(g.first, address(d), carolKey);
    }
    function test_anyNumberIsOneOfTheThreeMoves() public {
        uint64 ua = _usd(alice);
        _play(bob, _start(alice, FIVE, address(0), 255), 254); // rock (0) against scissors (2)
        assertEq(_usd(alice), ua + FIVE);
    }
    function test_aStakeSomeoneCannotCoverGivesEverythingBack() public {
        address poor = makeAddr("poor"); vm.prank(poor); s.cUSDC.setOperator(address(d), FOREVER);
        uint64 ua = _usd(alice);
        uint256 id = _start(alice, FIVE, address(0), 0); // rock would lose to paper
        _play(poor, id, 1);
        assertEq(_v(d.game(id).outcome), 3); assertEq(_usd(alice), ua); assertEq(_usd(poor), 0);
        id = _start(poor, FIVE, address(0), 1);
        _play(alice, id, 0);
        assertEq(_v(d.game(id).outcome), 3); assertEq(_usd(alice), ua); assertEq(_usd(poor), 0);
    }
    function test_onlyTheInvitedWalletCanJoinAndOnlyOnce() public {
        uint256 id = _start(alice, FIVE, bob, 0);
        (externalEuint8 m, bytes memory p) = encryptUint8(1, address(d), carol);
        vm.prank(carol); vm.expectRevert(CipherBase.NotAuthorized.selector); d.play(id, m, p);
        (m, p) = encryptUint8(1, address(d), alice);
        vm.prank(alice); vm.expectRevert(CipherBase.NotAuthorized.selector); d.play(id, m, p);
        _play(bob, id, 1);
        (m, p) = encryptUint8(1, address(d), bob);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); d.play(id, m, p);
        assertEq(d.gamesOf(alice).length, 1); assertEq(d.gamesOf(bob).length, 1);
    }
    function test_callOffBeforeAnyoneJoins() public {
        uint64 ua = _usd(alice);
        uint256 id = _start(alice, FIVE, address(0), 0);
        vm.prank(bob); vm.expectRevert(CipherBase.NotAuthorized.selector); d.callOff(id);
        vm.prank(alice); d.callOff(id);
        assertEq(_usd(alice), ua);
        vm.prank(alice); vm.expectRevert(CipherShared.WrongState.selector); d.callOff(id);
        (externalEuint8 m, bytes memory p) = encryptUint8(1, address(d), bob);
        vm.prank(bob); vm.expectRevert(CipherShared.WrongState.selector); d.play(id, m, p);
    }
    function test_rules() public {
        address c = address(s.cUSDC); address odd = address(s.pay);
        (externalEuint8 m, bytes memory p) = encryptUint8(1, address(d), alice);
        vm.startPrank(alice);
        vm.expectRevert(CipherShared.BadInput.selector); d.start(odd, FIVE, address(0), m, p);
        vm.expectRevert(CipherShared.BadInput.selector); d.start(c, 0, address(0), m, p);
        vm.expectRevert(CipherShared.BadInput.selector); d.start(c, 100e6 + 1, address(0), m, p);
        vm.expectRevert(CipherShared.BadInput.selector); d.start(c, FIVE, alice, m, p);
        vm.expectRevert(CipherShared.BadInput.selector); d.start(c, FIVE, address(d), m, p);
        vm.expectRevert(CipherShared.BadInput.selector); d.playHouse(c, 10e6 + 1, m, p);
        vm.stopPrank();
        (externalEuint8 bm, bytes memory bp) = encryptUint8(1, address(d), bob); // someone else's ciphertext
        vm.prank(alice); vm.expectRevert(); d.start(c, FIVE, address(0), bm, bp);
    }
    function test_listsNewestFirst() public {
        for (uint8 i; i < 3; ++i) _start(alice, FIVE + i, address(0), 0);
        CipherDuel.Game[] memory g = d.gamesFrom(3, 2);
        assertEq(g.length, 2); assertEq(g[0].stake, FIVE + 2); assertEq(g[1].stake, FIVE + 1);
        assertEq(d.gamesFrom(1, 9).length, 1); assertEq(d.gamesFrom(4, 1).length, 0);
    }

    // ------------------------------------------------------------ the house
    function test_theHousePaysAndCollects() public {
        _fund(carol, 50e6);
        uint64 start = _usd(alice); uint64 pot = 50e6; uint256 seen;
        for (uint256 i; i < 12; ++i) {
            uint64 had = _usd(alice);
            CipherDuel.Game memory g = d.game(_house(alice, FIVE, uint8(i % 3)));
            uint8 o = _v(g.outcome); seen |= 1 << o;
            assertLt(o, 3); assertEq(_v(g.second) < 3, true);
            assertEq(uint256(o), (3 + uint256(_v(g.first)) - _v(g.second)) % 3);
            assertEq(_usd(alice), o == 1 ? had + FIVE : o == 2 ? had - FIVE : had);
        }
        assertEq(_usd(address(d)) + _usd(alice), pot + start); // nothing appears or disappears
        assertGt(seen, 1); // the house doesn't always play the same
        assertEq(decrypt(d.game(1).second, address(s.pay), aliceKey), _v(d.game(1).second));
    }
    function test_anEmptyHouseGivesTheStakeBack() public {
        uint64 had = _usd(alice);
        uint256 id = _house(alice, FIVE, 1);
        assertEq(_v(d.game(id).outcome), 3); assertEq(_usd(alice), had);
        _fund(carol, 4e6);
        assertEq(_v(d.game(_house(alice, FIVE, 1)).outcome), 3); assertEq(_usd(alice), had);
        // Stakes of open games are not the house's to lose.
        _start(bob, 90e6, address(0), 0);
        assertEq(_v(d.game(_house(alice, FIVE, 1)).outcome), 3);
    }

    // ------------------------------------------------------------ limits
    function _m(string memory what, uint256 g) internal {
        FhevmHCUMeter memory h = lastHCU();
        console2.log(what, h.transaction, h.maxHandle, g);
        assertLt(h.transaction, 20_000_000, what); assertLt(h.maxHandle, 5_000_000, what); assertLt(g, 12_000_000, what);
    }
    function test_hcu() public {
        _fund(carol, 50e6); address c = address(s.cUSDC);
        (externalEuint8 m, bytes memory p) = encryptUint8(1, address(d), alice);
        resetHCU(); uint256 g = gasleft(); vm.prank(alice); uint256 id = d.start(c, FIVE, address(0), m, p); _m("duel.start", g - gasleft());
        (externalEuint8 bm, bytes memory bp) = encryptUint8(1, address(d), bob);
        resetHCU(); g = gasleft(); vm.prank(bob); d.play(id, bm, bp); _m("duel.play", g - gasleft());
        resetHCU(); g = gasleft(); vm.prank(alice); d.playHouse(c, FIVE, m, p); _m("duel.playHouse", g - gasleft());
        console2.log("size", address(d).code.length);
    }
}
