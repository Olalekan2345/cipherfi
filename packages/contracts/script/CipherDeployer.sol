// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherFaucet, IMintable} from "../src/tokens/CipherFaucet.sol";
import {CipherWrapper} from "../src/tokens/CipherWrapper.sol";
import {CipherPriceOracle, IAggregatorV3} from "../src/oracle/CipherPriceOracle.sol";
import {CipherMargin} from "../src/core/CipherMargin.sol";
import {CipherLend} from "../src/lending/CipherLend.sol";
import {CipherVault} from "../src/vaults/CipherVault.sol";
import {CipherPassport} from "../src/passport/CipherPassport.sol";
import {CipherSwap} from "../src/trading/CipherSwap.sol";
import {CipherPay} from "../src/payments/CipherPay.sol";
import {CipherPilot} from "../src/automation/CipherPilot.sol";
import {CipherLoans} from "../src/lending/CipherLoans.sol";
import {CipherTreasury} from "../src/treasury/CipherTreasury.sol";
import {CipherSale} from "../src/trading/CipherSale.sol";
import {CipherPayroll} from "../src/payroll/CipherPayroll.sol";
import {CipherLaunch} from "../src/launch/CipherLaunch.sol";
import {CipherMint} from "../src/launch/CipherMint.sol";
import {CipherDuel} from "../src/games/CipherDuel.sol";

/// The one place that wires the protocol. Tests and the live script both use it.
abstract contract CipherDeployer {
    struct Suite {
        IERC7984 cUSDC;
        CipherFaucet faucet;
        CipherWrapper cBNB;
        CipherWrapper cUSDT;
        CipherPriceOracle oracle;
        CipherMargin margin;
        CipherLend lend;
        CipherVault vault;
        CipherPassport passport;
        CipherSwap swap;
        CipherPay pay;
        CipherPilot pilot;
    }

    /// Added after launch. They stand alone: nothing in the suite above knows about them or changes for them.
    struct Extras { CipherLoans loans; CipherTreasury treasury; CipherSale sale; }

    uint256 internal constant PRIME = 6;

    /// Added on 1 January 2027, on its own for the same reason.
    function _deployPayroll(address[] memory tokens, CipherPassport passport, CipherPay pay) internal returns (CipherPayroll) {
        return new CipherPayroll(tokens, passport, address(pay));
    }

    /// The launchpad and the contract that creates its tokens.
    function _deployLaunch(address[] memory tokens, CipherPassport passport, CipherPay pay) internal returns (CipherLaunch) {
        return new CipherLaunch(tokens, passport, address(pay), new CipherMint());
    }

    function _deployDuel(address[] memory tokens, CipherPassport passport, CipherPay pay) internal returns (CipherDuel) {
        return new CipherDuel(tokens, passport, address(pay));
    }

    function _deployExtras(address[] memory tokens, CipherPassport passport, CipherPay pay) internal returns (Extras memory x) {
        x.loans = new CipherLoans(tokens, passport, address(pay));
        x.treasury = new CipherTreasury(tokens, passport, address(pay));
        x.sale = new CipherSale(tokens, passport, address(pay));
    }

    function _deployAll(address usdc, IERC7984 cUSDC, IAggregatorV3 bnbFeed, uint256 maxAge) internal returns (Suite memory s) {
        s.cUSDC = cUSDC;
        s.faucet = new CipherFaucet(IMintable(usdc));
        s.cBNB = new CipherWrapper(IERC20(address(s.faucet.tBNB())), "Confidential Test BNB", "ctBNB");
        s.cUSDT = new CipherWrapper(IERC20(address(s.faucet.tUSDT())), "Confidential Test USDT", "ctUSDT");

        address[] memory tokens = new address[](3);
        IAggregatorV3[] memory feeds = new IAggregatorV3[](3);
        (tokens[0], tokens[1], tokens[2]) = (address(cUSDC), address(s.cUSDT), address(s.cBNB));
        feeds[2] = bnbFeed;
        s.oracle = new CipherPriceOracle(tokens, feeds, maxAge);

        s.margin = new CipherMargin(IERC7984(address(s.cBNB)));
        s.lend = new CipherLend(cUSDC, IERC7984(address(s.cBNB)), s.margin, s.oracle);
        s.vault = new CipherVault(cUSDC, s.lend);
        s.passport = new CipherPassport(s.margin, s.lend, s.vault, s.oracle, address(s.cBNB));
        s.pilot = new CipherPilot(cUSDC, s.lend, s.vault);
        s.pay = new CipherPay(tokens);

        s.margin.addModule(address(s.lend), 1 | 2 | 4); // reader, obligor, seizer
        s.margin.addModule(address(s.passport), 1); // reader
        s.margin.lockModules();
        address[] memory r = new address[](2);
        (r[0], r[1]) = (address(s.passport), address(s.pilot));
        s.lend.lockReaders(r);
        s.vault.lockReaders(r);

        s.passport.addPolicy(CipherPassport.Kind.MinCollateral, 500e6, "Collateral of at least $500");
        s.passport.addPolicy(CipherPassport.Kind.MinCollateral, 2_000e6, "Collateral of at least $2,000");
        s.passport.addPolicy(CipherPassport.Kind.MinCollateral, 10_000e6, "Collateral of at least $10,000");
        s.passport.addPolicy(CipherPassport.Kind.MinNetWorth, 1_000e6, "Net collateral of at least $1,000 after debt");
        s.passport.addPolicy(CipherPassport.Kind.MaxDebt, 500e6, "Outstanding debt of at most $500");
        s.passport.addPolicy(CipherPassport.Kind.MinSavings, 1_000e6, "Savings of at least $1,000");
        uint256 id = s.passport.addPolicy(CipherPassport.Kind.Prime, 1_000e6, "Prime: $1,000 net collateral and debt under half of it");
        require(id == PRIME, "prime id");
        s.swap = new CipherSwap(s.oracle, s.passport, PRIME);
    }
}
