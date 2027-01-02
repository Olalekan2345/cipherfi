// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CipherDeployer} from "./CipherDeployer.sol";
import {CipherPassport} from "../src/passport/CipherPassport.sol";
import {CipherPay} from "../src/payments/CipherPay.sol";
import {CipherLaunch} from "../src/launch/CipherLaunch.sol";

/// Adds what a deployment that already exists doesn't have yet: loans, team treasury and sealed sales, payroll, the
/// launchpad and the game. It only creates contracts: nothing that is already deployed is called or changed.
contract DeployExtras is Script, CipherDeployer {
    string private have;
    string private json;
    uint256 private added;

    function run() external {
        require(block.chainid == 97, "BNB testnet only");
        have = vm.readFile(vm.envOr("BASE", string("deployments/97.json")));
        json = vm.serializeJson("m", have);
        address[] memory tokens = new address[](3);
        tokens[0] = vm.parseJsonAddress(have, ".cUSDC");
        tokens[1] = vm.parseJsonAddress(have, ".cUSDT");
        tokens[2] = vm.parseJsonAddress(have, ".cBNB");
        CipherPassport passport = CipherPassport(vm.parseJsonAddress(have, ".passport"));
        CipherPay pay = CipherPay(vm.parseJsonAddress(have, ".pay"));
        require(address(passport).code.length > 0 && address(pay).code.length > 0, "nothing deployed there");

        // Read from the environment so the key never appears in a command line.
        vm.startBroadcast(vm.envUint("BNB_TESTNET_DEPLOYER_PRIVATE_KEY"));
        if (_lacks("loans")) {
            Extras memory x = _deployExtras(tokens, passport, pay);
            _add("loans", address(x.loans)); _add("treasury", address(x.treasury)); _add("sale", address(x.sale));
        }
        if (_lacks("payroll")) _add("payroll", address(_deployPayroll(tokens, passport, pay)));
        if (_lacks("launch")) {
            CipherLaunch launch = _deployLaunch(tokens, passport, pay);
            _add("launch", address(launch)); _add("launchMint", address(launch.mint()));
        }
        if (_lacks("duel")) _add("duel", address(_deployDuel(tokens, passport, pay)));
        vm.stopBroadcast();

        require(added > 0, "nothing to add");
        vm.writeJson(json, vm.envString("MANIFEST"));
    }

    function _lacks(string memory key) private view returns (bool) { return !vm.keyExistsJson(have, string.concat(".", key)); }

    function _add(string memory key, address at) private {
        ++added;
        json = vm.serializeAddress("m", key, at);
        console2.log("Added", key, at);
    }
}
