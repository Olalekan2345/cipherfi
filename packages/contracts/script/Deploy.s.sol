// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherDeployer} from "./CipherDeployer.sol";
import {CipherLaunch} from "../src/launch/CipherLaunch.sol";
import {IAggregatorV3} from "../src/oracle/CipherPriceOracle.sol";
import {IMintable} from "../src/tokens/CipherFaucet.sol";

interface IRegistry { function getConfidentialTokenAddress(address) external view returns (bool, address); }
interface IWrap { function wrap(address to, uint256 amount) external returns (bytes32); }

/// Deploys CipherFi to BNB testnet and seeds test inventory. Refuses every other chain.
contract Deploy is Script, CipherDeployer {
    address constant REGISTRY = 0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43;
    address constant USDC = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    address constant CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address constant BNB_USD = 0x2514895c72f50D8bd4B4F9b1110F0D6bD2c97526; // Chainlink

    function run() external {
        require(block.chainid == 97, "BNB testnet only");
        (bool ok, address c) = IRegistry(REGISTRY).getConfidentialTokenAddress(USDC);
        require(ok && c == CUSDC, "registry mismatch");

        // Read from the environment so the key never appears in a command line.
        uint256 key = vm.envUint("BNB_TESTNET_DEPLOYER_PRIVATE_KEY");
        address me = vm.addr(key);
        vm.startBroadcast(key);
        Suite memory s = _deployAll(USDC, IERC7984(CUSDC), IAggregatorV3(BNB_USD), 6 hours);
        s.oracle.price(address(s.cBNB)); // fail now if the feed is stale
        address[] memory tokens = new address[](3);
        (tokens[0], tokens[1], tokens[2]) = (CUSDC, address(s.cUSDT), address(s.cBNB));
        Extras memory x = _deployExtras(tokens, s.passport, s.pay);
        address payroll = address(_deployPayroll(tokens, s.passport, s.pay));
        CipherLaunch launch = _deployLaunch(tokens, s.passport, s.pay);
        address duel = address(_deployDuel(tokens, s.passport, s.pay));

        // Swap desk inventory and a small lending reserve. Test tokens only.
        s.faucet.seed(me, 200e18, 100_000e6);
        IERC20 b = IERC20(address(s.faucet.tBNB()));
        IERC20 t = IERC20(address(s.faucet.tUSDT()));
        b.approve(address(s.cBNB), 200e18);
        t.approve(address(s.cUSDT), 100_000e6);
        s.cBNB.wrap(address(s.swap), 200e18);
        s.cUSDT.wrap(address(s.swap), 100_000e6);
        IMintable(USDC).mint(me, 110_000e6);
        IERC20(USDC).approve(CUSDC, 110_000e6);
        IWrap(CUSDC).wrap(address(s.swap), 100_000e6);
        IWrap(CUSDC).wrap(address(s.lend), 10_000e6);
        vm.stopBroadcast();

        string memory o = "m";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeUint(o, "startBlock", block.number);
        vm.serializeAddress(o, "deployer", me);
        vm.serializeAddress(o, "USDC", USDC);
        vm.serializeAddress(o, "cUSDC", CUSDC);
        vm.serializeAddress(o, "faucet", address(s.faucet));
        vm.serializeAddress(o, "tBNB", address(b));
        vm.serializeAddress(o, "tUSDT", address(t));
        vm.serializeAddress(o, "cBNB", address(s.cBNB));
        vm.serializeAddress(o, "cUSDT", address(s.cUSDT));
        vm.serializeAddress(o, "oracle", address(s.oracle));
        vm.serializeAddress(o, "margin", address(s.margin));
        vm.serializeAddress(o, "lend", address(s.lend));
        vm.serializeAddress(o, "vault", address(s.vault));
        vm.serializeAddress(o, "passport", address(s.passport));
        vm.serializeAddress(o, "swap", address(s.swap));
        vm.serializeAddress(o, "pay", address(s.pay));
        vm.serializeAddress(o, "loans", address(x.loans));
        vm.serializeAddress(o, "treasury", address(x.treasury));
        vm.serializeAddress(o, "sale", address(x.sale));
        vm.serializeAddress(o, "payroll", payroll);
        vm.serializeAddress(o, "launch", address(launch));
        vm.serializeAddress(o, "launchMint", address(launch.mint()));
        vm.serializeAddress(o, "duel", duel);
        string memory json = vm.serializeAddress(o, "pilot", address(s.pilot));
        vm.writeJson(json, vm.envOr("MANIFEST", string("deployments/97.json")));
        console2.log("CipherFi deployed. Passport:", address(s.passport));
    }
}
