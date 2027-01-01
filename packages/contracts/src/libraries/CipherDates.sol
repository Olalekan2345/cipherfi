// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// Just enough calendar for a monthly payday. UTC, Gregorian, using the well-known days-from-civil method.
library CipherDates {
    /// Year, month (1 to 12) and day (1 to 31) of a timestamp.
    function civil(uint256 t) internal pure returns (uint256 y, uint256 m, uint256 d) {
        uint256 z = t / 1 days + 719_468; // days since 1 March of year 0
        uint256 era = z / 146_097;
        uint256 doe = z - era * 146_097;
        uint256 yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        uint256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        uint256 mp = (5 * doy + 2) / 153;
        d = doy - (153 * mp + 2) / 5 + 1;
        m = mp < 10 ? mp + 3 : mp - 9;
        y = yoe + era * 400 + (m <= 2 ? 1 : 0);
    }

    function dayOfMonth(uint256 t) internal pure returns (uint256 d) { (,, d) = civil(t); }

    function daysInMonth(uint256 t) internal pure returns (uint256) {
        (uint256 y, uint256 m,) = civil(t);
        if (m == 2) return y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) ? 29 : 28;
        return m == 4 || m == 6 || m == 9 || m == 11 ? 30 : 31;
    }
}
