// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

/// A confidential token that someone launched. OpenZeppelin's ERC-7984 with a fixed supply and a picture.
///
/// Nobody can mint more, pause it, block a wallet or change it. Balances and transfers are encrypted. The supply is
/// public. Two things differ from a plain ERC-7984:
/// - The launchpad may move a holder's tokens without a separate approval. It only ever does so for the holder
///   who is calling it.
/// - Balances and what each transfer moved are also allowed to Cipher Pay (`anchor`), so the app's one read signature covers them. See CipherShared.
contract CipherToken is ZamaBscConfig, ERC7984 {
    uint64 public immutable supply; // 6 decimals
    address public immutable launchpad;
    address public immutable anchor;
    address private immutable _picture; // the image is stored as the code of this address, which is cheapest

    constructor(string memory n, string memory s, address picture_, uint64 supply_, address launchpad_, address anchor_) ERC7984(n, s, "") {
        (_picture, supply, launchpad, anchor) = (picture_, supply_, launchpad_, anchor_);
        _mint(launchpad_, FHE.asEuint64(supply_));
        FHE.makePubliclyDecryptable(confidentialTotalSupply());
    }

    /// A small WebP, PNG or JPEG, or nothing.
    function picture() public view returns (bytes memory) {
        return _picture == address(0) ? bytes("") : _slice(_picture.code);
    }

    /// Name and picture as one self-contained link, so no server is needed to show them.
    function contractURI() public view override returns (string memory) {
        bytes memory p = picture();
        string memory image = "";
        if (p.length > 0) {
            string memory kind = p[0] == 0x89 ? "png" : p[0] == 0xff ? "jpeg" : "webp";
            image = string.concat(',"image":"data:image/', kind, ";base64,", Base64.encode(p), '"');
        }
        return string.concat("data:application/json;base64,", Base64.encode(bytes(string.concat('{"name":"', name(), '","symbol":"', symbol(), '"', image, "}"))));
    }

    function isOperator(address holder, address spender) public view override returns (bool) {
        return spender == launchpad || super.isOperator(holder, spender);
    }

    function _update(address from, address to, euint64 amount) internal override returns (euint64 moved) {
        moved = super._update(from, to, amount);
        if (from != address(0)) FHE.allow(confidentialBalanceOf(from), anchor);
        if (to != address(0)) FHE.allow(confidentialBalanceOf(to), anchor);
        FHE.allow(moved, anchor);
    }

    /// Drops the leading zero byte that keeps the picture from ever running as code.
    function _slice(bytes memory code) private pure returns (bytes memory out) {
        out = new bytes(code.length - 1);
        assembly ("memory-safe") { mcopy(add(out, 32), add(code, 33), mload(out)) }
    }
}
