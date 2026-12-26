// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// Fixed-point maths on encrypted 64-bit amounts with PUBLIC multipliers.
/// A multiplier is Q40: real value * 2^40. FHE cannot divide by an encrypted number, so every ratio
/// used by the protocol is computed in plaintext from public data and applied as one multiply + shift.
library CipherMath {
    uint8 internal constant Q = 40;
    uint256 internal constant ONE = 1 << 40;

    /// num/den as a Q40 multiplier, rounded down or up.
    function ratio(uint256 num, uint256 den, bool up) internal pure returns (uint128) {
        uint256 r = Math.mulDiv(num, ONE, den, up ? Math.Rounding.Ceil : Math.Rounding.Floor);
        require(r < 1 << 63, "ratio");
        return uint128(r);
    }

    /// floor(a * m) as 128 bits. a < 2^64 and m < 2^63, so this cannot overflow.
    function mulDown128(euint64 a, uint128 m) internal returns (euint128) {
        return FHE.shr(FHE.mul(FHE.asEuint128(a), m), Q);
    }

    /// ceil(a * m) as 128 bits. ceil(0) stays 0.
    function mulUp128(euint128 a, uint128 m) internal returns (euint128) {
        return FHE.shr(FHE.add(FHE.mul(a, m), uint128(ONE - 1)), Q);
    }

    /// Narrowing versions. Callers must know the result fits in 64 bits (see SECURITY_REVIEW.md).
    function mulDown(euint64 a, uint128 m) internal returns (euint64) {
        return FHE.asEuint64(mulDown128(a, m));
    }

    function mulUp(euint64 a, uint128 m) internal returns (euint64) {
        return FHE.asEuint64(mulUp128(FHE.asEuint128(a), m));
    }

    /// Turns a never-written slot into a real encrypted zero that can be shared.
    function orZero(euint64 a) internal returns (euint64) {
        return FHE.isInitialized(a) ? a : FHE.asEuint64(0);
    }
}
