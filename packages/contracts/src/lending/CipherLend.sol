// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, euint128, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";
import {CipherInterestModel as Model} from "./CipherInterestModel.sol";
import {ICipherLend, ICipherMargin, ICipherObligor, ICipherOracle} from "../interfaces/ICipher.sol";

/// Overcollateralised lending over encrypted positions: supply and borrow cUSDC against CipherMargin.
/// A failed private check never reverts. It moves an encrypted zero, so observers cannot tell.
contract CipherLend is CipherBase, ICipherLend, ICipherObligor {
    using CipherMath for euint64;

    uint256 public constant LTV_BPS = 7000;
    uint256 public constant LIQUIDATION_BPS = 8000;
    uint256 public constant BONUS_BPS = 500;
    uint256 public constant RATE_TTL = 1 days;
    uint256 public constant POKE_INTERVAL = 10 minutes;
    uint256 private constant RAY = 1e27;

    IERC7984 public immutable asset;
    IERC7984 public immutable collateralToken;
    ICipherMargin public immutable margin;
    ICipherOracle public immutable oracle;
    address private immutable _deployer;

    mapping(address => bool) public readers;
    bool public readersLocked;

    mapping(address => euint64) private _shares; // supply, divided by supplyIndex
    mapping(address => euint64) private _scaledDebt; // debt, divided by borrowIndex
    euint64 private _totalShares;
    euint64 private _totalScaledDebt;

    uint256 public supplyIndexStored = RAY;
    uint256 public borrowIndexStored = RAY;
    uint256 public accruedAt;
    uint256 public band; // last proven utilisation band
    uint256 public bandAt; // when it was proven
    euint8 private _pendingBand;
    uint256 public pokedAt;

    event Supplied(address indexed user);
    event Withdrawn(address indexed user);
    event BorrowProcessed(address indexed user);
    event Repaid(address indexed user, address indexed payer);
    event LiquidationProcessed(address indexed user, address indexed liquidator);
    event BandRequested(euint8 handle);
    event BandSet(uint256 band);

    error TooSoon();
    error NothingPending();

    constructor(IERC7984 asset_, IERC7984 collateral_, ICipherMargin margin_, ICipherOracle oracle_) {
        asset = asset_;
        collateralToken = collateral_;
        margin = margin_;
        oracle = oracle_;
        _deployer = msg.sender;
        accruedAt = block.timestamp;
        bandAt = block.timestamp;
    }

    /// One-time setup of the contracts that may compute on (never decrypt) a user's debt.
    function lockReaders(address[] calldata list) external {
        if (msg.sender != _deployer || readersLocked) revert NotAuthorized();
        readersLocked = true;
        for (uint256 i; i < list.length; ++i) readers[list[i]] = true;
    }

    // ---------------------------------------------------------------- interest

    function indexes() public view returns (uint256 supplyIndex, uint256 borrowIndex) {
        uint256 dt = block.timestamp - accruedAt;
        borrowIndex = borrowIndexStored + borrowIndexStored * Model.borrowBps(band) * dt / (10_000 * 365 days);
        // Suppliers stop earning when the band proof is too old: an unproven rate could overpay them.
        uint256 end = bandAt + RATE_TTL;
        uint256 paid = end <= accruedAt ? 0 : (end < block.timestamp ? end : block.timestamp) - accruedAt;
        supplyIndex = supplyIndexStored + supplyIndexStored * Model.supplyBps(band) * paid / (10_000 * 365 days);
    }

    function rates() external view returns (uint256 supplyBps, uint256 borrowBps, bool fresh) {
        fresh = block.timestamp < bandAt + RATE_TTL;
        supplyBps = fresh ? Model.supplyBps(band) : 0;
        borrowBps = Model.borrowBps(band);
    }

    function _accrue() private {
        (supplyIndexStored, borrowIndexStored) = indexes();
        accruedAt = block.timestamp;
    }

    /// Anyone: compute the utilisation band over the encrypted totals and make ONLY the band public.
    function requestBand() external nonReentrant {
        if (block.timestamp < pokedAt + POKE_INTERVAL) revert TooSoon();
        pokedAt = block.timestamp;
        (uint256 si, uint256 bi) = indexes();
        euint128 debt10 = FHE.mul(_totalScaledDebt.orZero().mulDown128(CipherMath.ratio(bi, RAY, false)), uint128(10));
        euint128 supplied = _totalShares.orZero().mulDown128(CipherMath.ratio(si, RAY, true));
        euint8 b = FHE.asEuint8(0);
        for (uint256 i = 1; i <= Model.BANDS; ++i) {
            ebool above = FHE.gt(debt10, FHE.mul(supplied, uint128(Model.floorTenths(i))));
            b = FHE.add(b, FHE.asEuint8(above));
        }
        FHE.allowThis(b);
        FHE.makePubliclyDecryptable(b);
        _pendingBand = b;
        emit BandRequested(b);
    }

    function pendingBand() external view returns (euint8) { return _pendingBand; }

    /// Anyone, with the KMS signature for the pending band.
    function settleBand(uint8 value, bytes calldata proof) external nonReentrant {
        if (!FHE.isInitialized(_pendingBand)) revert NothingPending();
        bytes32[] memory h = new bytes32[](1);
        h[0] = euint8.unwrap(_pendingBand);
        _pendingBand = euint8.wrap(0);
        FHE.checkSignatures(h, abi.encode(value), proof);
        _accrue();
        band = value;
        bandAt = pokedAt; // the proof is as old as the snapshot, not as old as this call
        emit BandSet(value);
    }

    // ---------------------------------------------------------------- supply side

    function sharesOf(address user) external view returns (euint64) { return _shares[user]; }
    function scaledDebtOf(address user) external view returns (euint64) { return _scaledDebt[user]; }

    function supply(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        _supply(FHE.fromExternal(amount, proof));
    }

    /// For contracts that already hold an encrypted amount (CipherVault).
    function supply(euint64 amount) external nonReentrant returns (euint64 shares) {
        shares = _supply(_own(amount));
        FHE.allowTransient(shares, msg.sender);
    }

    function _supply(euint64 amount) private returns (euint64 shares) {
        _accrue();
        euint64 got = _pull(asset, msg.sender, address(this), amount);
        shares = got.mulDown(CipherMath.ratio(RAY, supplyIndexStored, false));
        _shares[msg.sender] = _keep(FHE.add(_shares[msg.sender], shares), msg.sender);
        _totalShares = FHE.add(_totalShares, shares);
        FHE.allowThis(_totalShares);
        emit Supplied(msg.sender);
    }

    /// Withdraws min(amount, balance). Pays an encrypted zero if the pool's cash is lent out.
    function withdraw(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        _accrue();
        euint64 owned = _shares[msg.sender].orZero();
        euint64 balance = owned.mulDown(CipherMath.ratio(supplyIndexStored, RAY, false));
        euint64 want = FHE.min(FHE.fromExternal(amount, proof), balance);
        euint64 sent = _push(asset, msg.sender, want);
        euint64 part = FHE.min(sent.mulUp(CipherMath.ratio(RAY, supplyIndexStored, true)), owned);
        _burn(FHE.select(FHE.eq(sent, balance), owned, part));
        emit Withdrawn(msg.sender);
    }

    /// Burns up to `shares` of the caller's shares and pays `to`. Returns what was really paid and burned.
    function redeem(euint64 shares, address to) external nonReentrant returns (euint64 paid, euint64 burned) {
        _accrue();
        euint64 use = FHE.min(_own(shares), _shares[msg.sender].orZero());
        euint64 due = use.mulDown(CipherMath.ratio(supplyIndexStored, RAY, false));
        paid = _push(asset, to, due);
        burned = FHE.select(FHE.eq(paid, due), use, FHE.asEuint64(0));
        _burn(burned);
        FHE.allowTransient(paid, msg.sender);
        FHE.allowTransient(burned, msg.sender);
        emit Withdrawn(msg.sender);
    }

    function _burn(euint64 shares) private {
        _shares[msg.sender] = _keep(FHE.sub(_shares[msg.sender], shares), msg.sender);
        _totalShares = FHE.sub(_totalShares, shares);
        FHE.allowThis(_totalShares);
    }

    function assetsOf(euint64 shares) external returns (euint64 a) {
        (uint256 si,) = indexes();
        a = _own(shares).mulDown(CipherMath.ratio(si, RAY, false));
        FHE.allowTransient(a, msg.sender);
    }

    /// Shares worth at most `assets`, rounded up by less than one unit.
    function sharesFor(euint64 assets) external returns (euint64 s) {
        (uint256 si,) = indexes();
        euint128 wide = CipherMath.mulUp128(FHE.asEuint128(_own(assets)), CipherMath.ratio(RAY, si, true));
        s = FHE.asEuint64(FHE.min(wide, uint128(type(uint64).max)));
        FHE.allowTransient(s, msg.sender);
    }

    // ---------------------------------------------------------------- borrow side

    /// Lends `amount` if collateral covers old + new debt at LTV and the pool has the cash. Else zero.
    function borrow(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        _accrue();
        euint64 want = FHE.fromExternal(amount, proof);
        // 128 bits: a huge `want` must not wrap around and look like a small debt.
        euint128 newDebt = FHE.add(FHE.asEuint128(_debt(msg.sender)), FHE.asEuint128(want));
        euint128 need = CipherMath.mulUp128(newDebt, _collateralPerDebt(LTV_BPS));
        ebool ok = FHE.le(need, FHE.asEuint128(margin.availableFor(msg.sender)));
        euint64 sent = _push(asset, msg.sender, FHE.select(ok, want, FHE.asEuint64(0)));
        euint64 scaled = sent.mulUp(CipherMath.ratio(RAY, borrowIndexStored, true));
        _scaledDebt[msg.sender] = _keep(FHE.add(_scaledDebt[msg.sender], scaled), msg.sender);
        _totalScaledDebt = FHE.add(_totalScaledDebt, scaled);
        FHE.allowThis(_totalScaledDebt);
        emit BorrowProcessed(msg.sender);
    }

    /// Repays min(amount, debt), so sending the maximum clears the loan exactly.
    function repay(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        _repay(msg.sender, FHE.fromExternal(amount, proof));
    }

    function repayFor(address user, euint64 amount) external nonReentrant returns (euint64 paid) {
        paid = _repay(user, _own(amount));
        FHE.allowTransient(paid, msg.sender);
    }

    function _repay(address user, euint64 amount) private returns (euint64 paid) {
        _accrue();
        euint64 debt = _debt(user);
        paid = _pull(asset, msg.sender, address(this), FHE.min(amount, debt));
        _reduceDebt(user, debt, paid);
        emit Repaid(user, msg.sender);
    }

    function _reduceDebt(address user, euint64 debt, euint64 paid) private {
        euint64 scaled = _scaledDebt[user].orZero();
        // Partial repayments round in the pool's favour; paying the full debt clears every last unit.
        euint64 part = FHE.min(paid.mulDown(CipherMath.ratio(RAY, borrowIndexStored, false)), scaled);
        euint64 cut = FHE.select(FHE.eq(paid, debt), scaled, part);
        _scaledDebt[user] = _keep(FHE.sub(scaled, cut), user);
        _totalScaledDebt = FHE.sub(_totalScaledDebt, cut);
        FHE.allowThis(_totalScaledDebt);
    }

    /// Anyone may try. If the position is healthy the liquidator pays nothing and receives nothing.
    /// The liquidator (and only they) can decrypt what moved, which reveals whether it was unhealthy.
    function liquidate(address user, externalEuint64 maxRepay, bytes calldata proof) external nonReentrant {
        if (user == msg.sender) revert NotAuthorized();
        _accrue();
        euint64 debt = _debt(user);
        euint64 coll = margin.collateralFor(user);
        uint256 p = oracle.price(address(collateralToken));
        uint256 d = oracle.price(address(asset));
        ebool unhealthy = FHE.gt(CipherMath.mulUp128(FHE.asEuint128(debt), _collateralPerDebt(LIQUIDATION_BPS)), FHE.asEuint128(coll));
        // Never charge for more collateral than exists.
        euint64 worth = coll.mulDown(CipherMath.ratio(p * 10_000, d * (10_000 + BONUS_BPS), false));
        euint64 pay = FHE.min(FHE.min(FHE.fromExternal(maxRepay, proof), debt), worth);
        euint64 paid = _pull(asset, msg.sender, address(this), FHE.select(unhealthy, pay, FHE.asEuint64(0)));
        _reduceDebt(user, debt, paid);
        euint64 out = paid.mulDown(CipherMath.ratio(d * (10_000 + BONUS_BPS), p * 10_000, false));
        FHE.allowTransient(out, address(margin));
        margin.seize(user, msg.sender, out);
        emit LiquidationProcessed(user, msg.sender);
    }

    // ---------------------------------------------------------------- module hooks

    function requiredCollateral(address user) external returns (euint64 need) {
        if (msg.sender != address(margin)) revert NotAuthorized();
        // Someone who never borrowed owes nothing, and must not be blocked by a stale price.
        need = FHE.isInitialized(_scaledDebt[user]) ? _debt(user).mulUp(_collateralPerDebt(LTV_BPS)) : FHE.asEuint64(0);
        FHE.allowTransient(need, msg.sender);
    }

    function debtFor(address user) external returns (euint64 d) {
        if (!readers[msg.sender]) revert NotAuthorized();
        d = _debt(user);
        FHE.allowTransient(d, msg.sender);
    }

    function _debt(address user) private returns (euint64) {
        (, uint256 bi) = indexes();
        return _scaledDebt[user].orZero().mulUp(CipherMath.ratio(bi, RAY, true));
    }

    /// Collateral units needed per unit of debt at a loan-to-value, from public prices (both 6 decimals).
    function _collateralPerDebt(uint256 bps) private view returns (uint128) {
        return CipherMath.ratio(oracle.price(address(asset)) * 10_000, oracle.price(address(collateralToken)) * bps, true);
    }
}
