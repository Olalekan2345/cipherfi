// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// Rates from a coarse public utilisation band. Exact utilisation stays encrypted.
library CipherInterestModel {
    uint256 internal constant BANDS = 5;
    uint256 internal constant RESERVE_BPS = 1000; // 10% of interest stays in the pool

    /// Lower edge of each band, in tenths: band 1 means "more than 20% borrowed", band 5 "more than 90%".
    function floorTenths(uint256 band) internal pure returns (uint256) {
        return [uint256(0), 2, 4, 6, 8, 9][band];
    }

    function borrowBps(uint256 band) internal pure returns (uint256) {
        return [uint256(200), 400, 600, 900, 1400, 2500][band];
    }

    /// Paid as if utilisation sat at the band's lower edge, so rounding always favours the pool.
    function supplyBps(uint256 band) internal pure returns (uint256) {
        return borrowBps(band) * floorTenths(band) * (10_000 - RESERVE_BPS) / 100_000;
    }
}
