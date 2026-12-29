// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CipherBase} from "./CipherBase.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Shared by the modules added after launch: loans, team treasury and sealed sales.
///
/// One Zama read signature covers ten contracts and the app already uses all ten. Values here are therefore also
/// allowed to Cipher Pay (`anchor`), so the same signature reads them. Cipher Pay only accepts freshly encrypted
/// inputs, never an existing handle, so it has no way to use or pass on what it is allowed to see.
abstract contract CipherShared is CipherBase {
    /// How old a Passport answer may be. A yes from last month says little about today.
    uint48 public constant FRESH = 1 hours;

    CipherPassport public immutable passport;
    address public immutable anchor;
    mapping(address => bool) public supported;

    error BadInput();
    error WrongState();
    error BadProof();
    error StaleProof();

    constructor(address[] memory tokens, CipherPassport p, address pay) {
        for (uint256 i; i < tokens.length; ++i) supported[tokens[i]] = true;
        (passport, anchor) = (p, pay);
    }

    /// Keeps a value for this contract and lets `who` read it.
    function _show(euint64 v, address who) internal returns (euint64) {
        FHE.allow(v, anchor);
        return _keep(v, who);
    }

    function _show(euint64 v, address a, address b) internal returns (euint64) {
        FHE.allow(v, b);
        return _show(v, a);
    }

    /// The caller's own fresh answer to one Passport question, made out to this contract. Still encrypted:
    /// a "no" can only turn amounts into zero, never revert.
    function _answer(uint256 attestationId, uint256 policyId) internal returns (ebool yes) {
        if (block.timestamp > uint256(passport.attestation(attestationId).issuedAt) + FRESH) revert StaleProof();
        address subject;
        uint256 asked;
        (subject, asked, yes) = passport.consume(attestationId);
        if (subject != msg.sender || asked != policyId) revert BadProof();
    }
}
