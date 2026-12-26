// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";
import {console2} from "forge-std/console2.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {CipherPilot} from "../src/automation/CipherPilot.sol";

/// Every user action must fit BNB testnet's live limits: 20M HCU per transaction, 5M depth.
contract HcuTest is Base {
    function _m(string memory name) internal {
        FhevmHCUMeter memory h = lastHCU();
        console2.log(name, h.transaction, h.maxHandle);
        assertLt(h.transaction, 20_000_000, name);
        assertLt(h.maxHandle, 5_000_000, name);
    }
    function _warm() internal {
        _supply(bob, 4_000e6); _deposit(alice, 4e6); _borrow(alice, 500e6);
    }
    function test_core() public {
        _warm();
        resetHCU(); _supply(bob, 1e6); _m("lend.supply");
        resetHCU(); _withdraw(bob, 1e6); _m("lend.withdraw");
        resetHCU(); _deposit(alice, 1e5); _m("margin.deposit");
        resetHCU(); _borrow(alice, 1e6); _m("lend.borrow");
        resetHCU(); _uncollateral(alice, 1e5); _m("margin.withdraw");
        resetHCU(); _repay(alice, 1e6); _m("lend.repay");
        resetHCU(); s.lend.requestBand(); _m("lend.requestBand");
        feed.set(150e8);
        resetHCU(); _liquidate(carol, alice, 100e6); _m("lend.liquidate");
    }
    function test_passportAndSwap() public {
        _warm();
        vm.prank(alice);
        resetHCU(); 
        vm.prank(alice); uint256 id = s.passport.issue(address(s.swap), PRIME, 1 days); _m("passport.issue(prime)");
        (externalEuint64 a, externalEuint64 b, bytes memory p) = _two(100e6, 0, address(s.swap), alice);
        resetHCU();
        vm.prank(alice); s.swap.swap(s.cUSDC, IERC7984(address(s.cBNB)), a, b, p, block.timestamp, id); _m("swap(with passport)");
    }
    function test_vaultPilot() public {
        _warm();
        (externalEuint64 a, bytes memory p) = encryptUint64(1_000e6, address(s.vault), alice);
        vm.prank(alice); uint256 g = s.vault.createGoal(1, 0, a, p);
        (a, p) = encryptUint64(100e6, address(s.vault), alice);
        resetHCU(); vm.prank(alice); s.vault.deposit(g, a, p); _m("vault.deposit");
        (a, p) = encryptUint64(10e6, address(s.vault), alice);
        resetHCU(); vm.prank(alice); s.vault.withdraw(g, a, p); _m("vault.withdraw");
        for (uint256 k; k < 3; ++k) {
            externalEuint64 b;
            (a, b, p) = _two(10e6, 100e6, address(s.pilot), alice);
            vm.prank(alice);
            uint256 id = s.pilot.create(CipherPilot.Action(k), 1 hours, uint48(block.timestamp + 1 days), g, bob, a, b, p);
            resetHCU(); s.pilot.run(id); _m("pilot.run");
        }
    }
    function test_batchOfEight() public {
        address[] memory to = new address[](8);
        TypedValue[] memory v = new TypedValue[](8);
        for (uint256 i; i < 8; ++i) { to[i] = address(uint160(0xB0B0 + i)); v[i] = TypedValue(5, 1e6); }
        EncryptedInput memory e = encryptValues(v, address(s.pay), alice);
        externalEuint64[] memory a = new externalEuint64[](8);
        for (uint256 i; i < 8; ++i) a[i] = externalEuint64.wrap(e._h[i]);
        resetHCU(); vm.prank(alice); s.pay.batchPay(address(s.cUSDC), to, a, e._ip); _m("batchPay(8)");
        assertEq(_usd(to[7]), 1e6);
    }
}
