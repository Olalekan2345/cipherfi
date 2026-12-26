// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {Vm} from "forge-std/Vm.sol";
import {CipherFaucet} from "../src/tokens/CipherFaucet.sol";
import {TestnetAsset} from "../src/tokens/TestnetAsset.sol";

contract ShieldTest is Base {
    function _send(address from, address to, uint64 v) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.cBNB), from);
        vm.prank(from); s.cBNB.confidentialTransfer(to, a, p);
    }

    function test_shieldTransferDecrypt_strangerCannotRead() public {
        _send(alice, bob, 1.25e6);
        euint64 h = s.cBNB.confidentialBalanceOf(bob);
        assertEq(decrypt(h, address(s.cBNB), bobKey), 6.25e6);
        assertEq(decrypt(s.cBNB.confidentialBalanceOf(alice), address(s.cBNB), aliceKey), 3.75e6);
        vm.expectRevert();
        this.readAs(h, carolKey);
    }
    function readAs(euint64 h, uint256 key) external returns (uint64) { return decrypt(h, address(s.cBNB), key); }

    function test_transferAmountNotInCalldataOrEvents() public {
        uint64 v = 1_234_567;
        (externalEuint64 a, bytes memory p) = encryptUint64(v, address(s.cBNB), alice);
        bytes memory data = abi.encodeWithSignature("confidentialTransfer(address,bytes32,bytes)", bob, a, p);
        vm.recordLogs();
        vm.prank(alice); (bool ok,) = address(s.cBNB).call(data);
        assertTrue(ok);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != address(s.cBNB)) continue; // the local cleartext coprocessor logs plaintext; the real one does not
            for (uint256 j; j < logs[i].topics.length; ++j) assertTrue(uint256(logs[i].topics[j]) != v);
            if (logs[i].data.length == 32) assertTrue(abi.decode(logs[i].data, (uint256)) != v);
        }
    }

    function test_proofBoundToUserAndContract() public {
        (externalEuint64 a, bytes memory p) = encryptUint64(1e6, address(s.cBNB), alice);
        vm.prank(bob); vm.expectRevert(); s.cBNB.confidentialTransfer(carol, a, p);
        vm.prank(alice); vm.expectRevert(); s.cUSDT.confidentialTransfer(carol, a, p);
    }

    function test_overspendMovesZero() public {
        _send(alice, bob, 6e6);
        assertEq(_bnb(alice), 5e6); assertEq(_bnb(bob), 5e6);
    }

    function test_unshieldReturnsUnderlying() public {
        (externalEuint64 a, bytes memory p) = encryptUint64(2e6, address(s.cBNB), alice);
        vm.prank(alice); bytes32 id = s.cBNB.unwrap(alice, alice, a, p);
        (uint64 v, bytes memory proof) = decryptPublicWithSignatures(euint64.wrap(id));
        s.cBNB.finalizeUnwrap(id, v, proof);
        assertEq(s.faucet.tBNB().balanceOf(alice), 2e18);
        vm.expectRevert(); s.cBNB.finalizeUnwrap(id, v, proof); // no double settlement
    }

    function test_unshieldRejectsWrongAmount() public {
        (externalEuint64 a, bytes memory p) = encryptUint64(2e6, address(s.cBNB), alice);
        vm.prank(alice); bytes32 id = s.cBNB.unwrap(alice, alice, a, p);
        (, bytes memory proof) = decryptPublicWithSignatures(euint64.wrap(id));
        vm.expectRevert(); s.cBNB.finalizeUnwrap(id, 4e6, proof);
    }

    function test_faucetLimitsAndMintAuthority() public {
        vm.prank(alice); vm.expectRevert(abi.encodeWithSelector(CipherFaucet.TooSoon.selector, block.timestamp + 1 days)); s.faucet.claim();
        vm.warp(block.timestamp + 1 days);
        vm.prank(alice); s.faucet.claim();
        TestnetAsset t = s.faucet.tBNB();
        vm.expectRevert(TestnetAsset.OnlyFaucet.selector); t.mint(alice, 1);
        s.faucet.seed(address(this), 1e18, 1e6);
        vm.expectRevert(CipherFaucet.AlreadySeeded.selector); s.faucet.seed(address(this), 1e18, 1e6);
    }
}
