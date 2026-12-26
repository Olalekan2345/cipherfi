// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

/// Shared plumbing. ZamaBscConfig refuses to deploy anywhere but BNB Chain and the local test chain.
abstract contract CipherBase is ZamaBscConfig, ReentrancyGuardTransient {
    error NotAuthorized();

    /// Pulls from `from`. ERC-7984 moves either all of `amount` or an encrypted zero; use the return value.
    function _pull(IERC7984 t, address from, address to, euint64 amount) internal returns (euint64) {
        FHE.allowTransient(amount, address(t));
        return t.confidentialTransferFrom(from, to, amount);
    }

    function _push(IERC7984 t, address to, euint64 amount) internal returns (euint64) {
        FHE.allowTransient(amount, address(t));
        return t.confidentialTransfer(to, amount);
    }

    /// Keep a value for this contract and let `reader` decrypt it.
    function _keep(euint64 v, address reader) internal returns (euint64) {
        FHE.allowThis(v);
        FHE.allow(v, reader);
        return v;
    }

    function _keep(ebool v, address reader) internal returns (ebool) {
        FHE.allowThis(v);
        FHE.allow(v, reader);
        return v;
    }

    /// Without this check a caller could pass someone else's handle and learn about it through results.
    function _own(euint64 v) internal view returns (euint64) {
        if (!FHE.isSenderAllowed(v)) revert NotAuthorized();
        return v;
    }
}
