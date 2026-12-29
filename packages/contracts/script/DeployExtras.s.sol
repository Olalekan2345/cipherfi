// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CipherDeployer} from "./CipherDeployer.sol";
import {CipherPassport} from "../src/passport/CipherPassport.sol";
import {CipherPay} from "../src/payments/CipherPay.sol";

/// Adds loans, team treasury and sealed sales to a deployment that already exists. It only creates contracts:
/// nothing that is already deployed is called or changed.
contract DeployExtras is Script, CipherDeployer {
    function run() external {
        require(block.chainid == 97, "BNB testnet only");
        string memory have = vm.readFile(vm.envOr("BASE", string("deployments/97.json")));
        address[] memory tokens = new address[](3);
        tokens[0] = vm.parseJsonAddress(have, ".cUSDC");
        tokens[1] = vm.parseJsonAddress(have, ".cUSDT");
        tokens[2] = vm.parseJsonAddress(have, ".cBNB");
        CipherPassport passport = CipherPassport(vm.parseJsonAddress(have, ".passport"));
        CipherPay pay = CipherPay(vm.parseJsonAddress(have, ".pay"));
        require(address(passport).code.length > 0 && address(pay).code.length > 0, "nothing deployed there");

        // Read from the environment so the key never appears in a command line.
        vm.startBroadcast(vm.envUint("BNB_TESTNET_DEPLOYER_PRIVATE_KEY"));
        Extras memory x = _deployExtras(tokens, passport, pay);
        vm.stopBroadcast();

        string memory o = "m";
        vm.serializeJson(o, have);
        vm.serializeAddress(o, "loans", address(x.loans));
        vm.serializeAddress(o, "treasury", address(x.treasury));
        vm.writeJson(vm.serializeAddress(o, "sale", address(x.sale)), vm.envString("MANIFEST"));
        console2.log("Added loans, treasury and sale:", address(x.loans), address(x.treasury), address(x.sale));
    }
}
