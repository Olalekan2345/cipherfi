// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ICipherOracle} from "../interfaces/ICipher.sol";

interface IAggregatorV3 {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// Public USD prices. Assets are fixed at deployment: there is no admin who can change a price source.
/// TESTNET: stablecoins without a feed are pinned to $1.00. That is a test assumption, not a market price.
contract CipherPriceOracle is ICipherOracle {
    struct Source { IAggregatorV3 feed; uint256 pinned; bool set; }

    uint256 public immutable maxAge;
    mapping(address token => Source) public sources;

    error UnknownAsset(address token);
    error StalePrice(address token, uint256 updatedAt);
    error BadPrice(address token);

    constructor(address[] memory tokens, IAggregatorV3[] memory feeds, uint256 maxAge_) {
        maxAge = maxAge_;
        for (uint256 i; i < tokens.length; ++i) {
            bool isPinned = address(feeds[i]) == address(0);
            if (!isPinned) require(feeds[i].decimals() == 8, "feed decimals");
            sources[tokens[i]] = Source(feeds[i], isPinned ? 1e8 : 0, true);
        }
    }

    function price(address token) public view returns (uint256) {
        Source memory s = sources[token];
        if (!s.set) revert UnknownAsset(token);
        if (s.pinned != 0) return s.pinned;
        (, int256 answer,, uint256 updatedAt,) = s.feed.latestRoundData();
        if (updatedAt == 0 || updatedAt > block.timestamp || block.timestamp - updatedAt > maxAge) {
            revert StalePrice(token, updatedAt);
        }
        // Bounds keep every Q40 multiplier inside the range CipherMath assumes.
        if (answer < 1e6 || answer > 1e15) revert BadPrice(token);
        return uint256(answer);
    }
}
