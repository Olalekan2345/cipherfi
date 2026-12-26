// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, euint128, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";
import {ICipherOracle, ICipherPassport} from "../interfaces/ICipher.sol";

/// TESTNET DESK. Prefunded inventory that settles at the public oracle price minus a fee. Not an AMM.
/// Encrypted: size, minimum output, whether it filled, and whether the Passport fee waiver applied.
/// Public: who traded, when, and which pair.
contract CipherSwap is CipherBase {
    uint256 public constant FEE_BPS = 30;

    ICipherOracle public immutable oracle;
    ICipherPassport public immutable passport;
    uint256 public immutable feePolicyId;
    address public immutable desk;

    struct Receipt { address user; address tokenIn; address tokenOut; uint48 at; euint64 paid; euint64 received; }
    uint256 public count;
    mapping(uint256 => Receipt) private _receipts;
    mapping(address => uint256[]) private _byUser;

    event Swapped(uint256 indexed id, address indexed user, address indexed tokenIn, address tokenOut);
    event Funded(address indexed token, address indexed from);
    event Defunded(address indexed token);

    error Expired();
    error BadPair();

    constructor(ICipherOracle o, ICipherPassport p, uint256 feePolicy) {
        (oracle, passport, feePolicyId, desk) = (o, p, feePolicy, msg.sender);
    }

    /// `attestationId` 0 means no fee waiver. All-or-nothing: fills completely or moves encrypted zeros.
    function swap(
        IERC7984 tokenIn, IERC7984 tokenOut,
        externalEuint64 amountIn, externalEuint64 minOut, bytes calldata proof,
        uint256 deadline, uint256 attestationId
    ) external nonReentrant returns (uint256 id) {
        if (block.timestamp > deadline) revert Expired();
        if (tokenIn == tokenOut) revert BadPair();
        euint64 want = FHE.fromExternal(amountIn, proof);
        euint64 floor_ = FHE.fromExternal(minOut, proof);
        id = _settle(tokenIn, tokenOut, want, floor_, attestationId);
    }

    function _settle(IERC7984 tokenIn, IERC7984 tokenOut, euint64 want, euint64 floor_, uint256 attestationId) private returns (uint256 id) {
        euint128 out = _quote(tokenIn, tokenOut, want, attestationId);
        ebool ok = FHE.and(
            FHE.ge(out, FHE.asEuint128(floor_)),
            FHE.le(out, FHE.asEuint128(CipherMath.orZero(tokenOut.confidentialBalanceOf(address(this)))))
        );
        euint64 zero = FHE.asEuint64(0);
        want = FHE.select(ok, want, zero);
        euint64 paid = _pull(tokenIn, msg.sender, address(this), want);
        // ok but unpaid (balance too low) must not release the output.
        ok = FHE.and(ok, FHE.eq(paid, want));
        euint64 got = _push(tokenOut, msg.sender, FHE.select(ok, FHE.asEuint64(out), zero));
        id = ++count;
        Receipt storage r = _receipts[id];
        r.user = msg.sender;
        r.tokenIn = address(tokenIn);
        r.tokenOut = address(tokenOut);
        r.at = uint48(block.timestamp);
        r.paid = _keep(paid, msg.sender);
        r.received = _keep(got, msg.sender);
        _byUser[msg.sender].push(id);
        emit Swapped(id, msg.sender, address(tokenIn), address(tokenOut));
    }

    function _quote(IERC7984 i, IERC7984 o, euint64 amount, uint256 att) private returns (euint128 out) {
        uint256 pi = oracle.price(address(i));
        uint256 po = oracle.price(address(o));
        out = CipherMath.mulDown128(amount, CipherMath.ratio(pi * (10_000 - FEE_BPS), po * 10_000, false));
        if (att != 0) {
            (address subject, uint256 policyId, ebool prime) = passport.consume(att);
            if (subject != msg.sender || policyId != feePolicyId) revert NotAuthorized();
            out = FHE.select(prime, CipherMath.mulDown128(amount, CipherMath.ratio(pi, po, false)), out);
        }
    }

    function receipt(uint256 id) external view returns (Receipt memory) { return _receipts[id]; }
    function receiptsOf(address user) external view returns (uint256[] memory) { return _byUser[user]; }

    /// Anyone can add test inventory. Only the desk can remove it.
    function fund(IERC7984 token, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        oracle.price(address(token));
        _pull(token, msg.sender, address(this), FHE.fromExternal(amount, proof));
        emit Funded(address(token), msg.sender);
    }

    function defund(IERC7984 token, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        if (msg.sender != desk) revert NotAuthorized();
        _push(token, desk, FHE.fromExternal(amount, proof));
        emit Defunded(address(token));
    }
}
