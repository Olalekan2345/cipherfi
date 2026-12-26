// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";

interface ICipherOracle {
    /// USD price with 8 decimals of one whole unit of a confidential token. Reverts if stale or unknown.
    function price(address token) external view returns (uint256);
}

/// A module that can place claims on shared collateral.
interface ICipherObligor {
    /// Collateral units this module needs `user` to keep. Handle is transiently allowed to the caller.
    function requiredCollateral(address user) external returns (euint64);
}

interface ICipherMargin {
    /// Raw encrypted collateral, for modules with the READER role.
    function collateralFor(address user) external returns (euint64);
    /// Collateral not claimed by OTHER obligor modules, so one deposit can never back two debts.
    function availableFor(address user) external returns (euint64);
    /// Moves up to `amount` of `user`'s collateral to `to`. SEIZER role only.
    function seize(address user, address to, euint64 amount) external returns (euint64);
}

interface ICipherLend {
    function supply(euint64 amount) external returns (euint64 shares);
    function redeem(euint64 shares, address to) external returns (euint64 paid, euint64 burned);
    function repayFor(address user, euint64 amount) external returns (euint64 paid);
    function debtFor(address user) external returns (euint64);
    function assetsOf(euint64 shares) external returns (euint64);
    function sharesFor(euint64 assets) external returns (euint64);
}

interface ICipherVault {
    function savingsFor(address user) external returns (euint64);
    function reachedFor(uint256 goalId) external returns (ebool);
    function depositFrom(uint256 goalId, euint64 amount) external returns (euint64);
    function ownerOfGoal(uint256 goalId) external view returns (address);
}

interface ICipherPassport {
    /// Lets the verifier contract named in an attestation use its encrypted result.
    function consume(uint256 id) external returns (address subject, uint256 policyId, ebool result);
}
