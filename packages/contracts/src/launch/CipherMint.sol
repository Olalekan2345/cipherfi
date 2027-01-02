// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CipherToken} from "./CipherToken.sol";

/// Creates the tokens for the launchpad. On its own only because both together would exceed the contract size limit.
/// Whoever calls it receives the whole supply and is that token's `launchpad`.
contract CipherMint {
    uint256 public constant MAX_PICTURE = 8_192;

    error BadName();
    error BadPicture();

    function make(string calldata n, string calldata s, bytes calldata picture, uint64 supply, address anchor) external returns (CipherToken) {
        _checkName(bytes(n));
        _checkSymbol(bytes(s));
        return new CipherToken(n, s, _store(picture), supply, msg.sender, anchor);
    }

    /// 1 to 32 bytes without control characters, quotes or backslashes, so it can't break out of the JSON it ends up in.
    function _checkName(bytes calldata n) private pure {
        if (n.length == 0 || n.length > 32 || n[0] == " " || n[n.length - 1] == " ") revert BadName();
        for (uint256 i; i < n.length; ++i) if (n[i] < 0x20 || n[i] == 0x7f || n[i] == '"' || n[i] == "\\") revert BadName();
    }

    /// 2 to 10 characters, A to Z and 0 to 9.
    function _checkSymbol(bytes calldata s) private pure {
        if (s.length < 2 || s.length > 10) revert BadName();
        for (uint256 i; i < s.length; ++i) if (!((s[i] >= "A" && s[i] <= "Z") || (s[i] >= "0" && s[i] <= "9"))) revert BadName();
    }

    function _store(bytes calldata picture) private returns (address at) {
        if (picture.length == 0) return address(0);
        if (picture.length > MAX_PICTURE) revert BadPicture();
        // Init code that returns everything after it: a zero byte (STOP), then the picture.
        bytes memory code = abi.encodePacked(hex"61", uint16(picture.length + 1), hex"80600a3d393df300", picture);
        assembly ("memory-safe") { at := create(0, add(code, 32), mload(code)) }
        if (at == address(0)) revert BadPicture();
    }
}
