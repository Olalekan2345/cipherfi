// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherMint} from "./CipherMint.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Launches confidential tokens and trades them in rounds.
///
/// Encrypted: what each wallet put in or took out, and after the launch also whether it was buying or selling.
/// Public:    the token, its creator, who took part in a round, each round's totals, the price and the pool.
///
/// A price that moved after every trade would give the size of that trade away. So orders are collected, only their
/// totals are opened, and everyone in a round gets the same price. Being first, or watching others, earns nothing.
///
/// Round 0 is the launch: half of what isn't the creator's share is split over the buyers, and the other half goes
/// into a pool with all the money raised. Nobody can take money out of the pool except by selling to it.
contract CipherLaunch is CipherShared {
    uint48 public constant MIN_LENGTH = 5 minutes;
    uint48 public constant MAX_LENGTH = 7 days;
    uint48 public constant ROUND = 2 minutes;  // how long a trading round collects, at least
    uint48 public constant PATIENCE = 1 days;  // after this an unopened round can be undone
    uint16 public constant CROWD = 3;          // with fewer traders a total says too much about one of them
    uint16 public constant MAX_SHARE = 1_000;  // creator's share of the supply, in 1/10,000
    uint16 public constant FEE = 100;          // of every trade, to the creator, in 1/10,000
    uint64 public constant MIN_SUPPLY = 1_000e6;
    uint64 public constant MAX_SUPPLY = 1_000_000_000_000e6;
    uint64 public constant MIN_RAISED = 1_000; // 0.001, so that prices keep enough digits

    /// share: the creator's part of the supply in 1/10,000. minBuyers: with fewer, the launch fails and is refunded.
    struct Plan { string name; string symbol; bytes picture; address money; uint64 supply; uint16 share; uint16 minBuyers; uint48 length; }
    enum Stage { Open, Opening, Settled, Undone }
    struct Coin {
        address token; uint48 createdAt; uint32 round; // the round that is collecting orders now
        address creator; uint16 share; uint16 minBuyers; bool live; bool failed;
        address money; // what it is bought with
        uint64 supply; uint64 poolMoney; uint64 poolTokens;
    }
    struct Round {
        uint48 endsAt; uint48 closedAt; uint16 traders; uint16 hasty; Stage stage;
        uint64 money; uint64 tokens;       // what all orders put in, opened when the round ends
        uint64 moneyOut; uint64 tokensOut; // what they get for it together
        uint64 poolMoney; uint64 poolTokens; // the pool right after this round
        euint64 moneyIn; euint64 tokensIn;
    }
    /// hasty: don't wait for a crowd, even if that shows my amount
    struct Order { bool placed; bool hasty; bool paid; euint64 money; euint64 tokens; }

    CipherMint public immutable mint;
    uint256 public count;
    mapping(uint256 => Coin) private _coins;
    mapping(uint256 => mapping(uint32 => Round)) private _rounds;
    mapping(uint256 => mapping(uint32 => mapping(address => Order))) private _orders;
    mapping(uint256 => mapping(uint32 => address[])) private _traders;
    mapping(uint256 => mapping(address => uint32[])) private _joined;
    mapping(address => uint256[]) private _byUser;

    event Launched(uint256 indexed id, address indexed creator, address indexed token);
    event Ordered(uint256 indexed id, address indexed who, uint32 round);
    event TakenBack(uint256 indexed id, address indexed who, uint32 round);
    event RoundClosed(uint256 indexed id, address indexed by, uint32 round);
    event RoundSettled(uint256 indexed id, address indexed by, uint32 round, uint64 money, uint64 tokens);
    event RoundUndone(uint256 indexed id, address indexed by, uint32 round);
    event PaidOut(uint256 indexed id, address indexed who, uint32 round);

    constructor(address[] memory moneys, CipherPassport p, address pay, CipherMint m) CipherShared(moneys, p, pay) { mint = m; }

    // ---------------------------------------------------------------- launch

    /// The whole supply is created here, once, and stays with this contract until the launch ends.
    function launch(Plan calldata p) external nonReentrant returns (uint256 id) {
        if (!supported[p.money] || p.supply < MIN_SUPPLY || p.supply > MAX_SUPPLY || p.share > MAX_SHARE) revert BadInput();
        if (p.length < MIN_LENGTH || p.length > MAX_LENGTH || p.minBuyers == 0 || p.minBuyers > 100) revert BadInput();
        id = ++count;
        Coin storage c = _coins[id];
        (c.creator, c.share, c.minBuyers) = (msg.sender, p.share, p.minBuyers);
        (c.money, c.supply, c.createdAt) = (p.money, p.supply, uint48(block.timestamp));
        c.token = address(mint.make(p.name, p.symbol, p.picture, p.supply, anchor));
        _rounds[id][0].endsAt = uint48(block.timestamp) + p.length;
        _byUser[msg.sender].push(id);
        emit Launched(id, msg.sender, c.token);
    }

    // ---------------------------------------------------------------- orders

    /// Joins the current round, or adds to an order already in it. At the launch only money counts. After it, both
    /// amounts are always taken, one of them usually an encrypted zero, so nobody can tell a buyer from a seller.
    function order(uint256 id, externalEuint64 money, externalEuint64 tokens, bytes calldata proof, bool hasty) external nonReentrant {
        Coin storage c = _coins[id];
        uint32 n = c.round;
        Round storage r = _rounds[id][n];
        if (c.token == address(0) || (n == 0 ? block.timestamp >= r.endsAt : !c.live)) revert WrongState();
        Order storage o = _orders[id][n][msg.sender];
        if (!o.placed) {
            o.placed = true;
            if (r.traders++ == 0 && n > 0) r.endsAt = uint48(block.timestamp) + ROUND;
            uint32[] storage mine = _joined[id][msg.sender];
            if (mine.length == 0 && msg.sender != c.creator) _byUser[msg.sender].push(id);
            if (mine.length == 0 || mine[mine.length - 1] != n) { mine.push(n); _traders[id][n].push(msg.sender); }
        } else if (o.hasty) {
            --r.hasty;
        }
        o.hasty = hasty;
        if (hasty) ++r.hasty;
        (o.money, r.moneyIn) = _take(c.money, FHE.fromExternal(money, proof), o.money, r.moneyIn);
        if (n > 0) (o.tokens, r.tokensIn) = _take(c.token, FHE.fromExternal(tokens, proof), o.tokens, r.tokensIn);
        emit Ordered(id, msg.sender, n);
    }

    /// Leaves the current round with everything you put in. Not once a launch is over or a round was closed.
    function takeBack(uint256 id) external nonReentrant {
        Coin storage c = _coins[id];
        uint32 n = c.round;
        Round storage r = _rounds[id][n];
        Order memory o = _orders[id][n][msg.sender];
        if (!o.placed || (n == 0 && block.timestamp >= r.endsAt)) revert WrongState();
        delete _orders[id][n][msg.sender];
        if (o.hasty) --r.hasty;
        if (--r.traders == 0 && n > 0) r.endsAt = 0;
        r.moneyIn = _hold(FHE.sub(r.moneyIn, o.money));
        _push(IERC7984(c.money), msg.sender, o.money);
        if (n > 0) {
            r.tokensIn = _hold(FHE.sub(r.tokensIn, o.tokens));
            _push(IERC7984(c.token), msg.sender, o.tokens);
        }
        emit TakenBack(id, msg.sender, n);
    }

    // ---------------------------------------------------------------- ending a round

    /// Anyone may end a round that has run its time. This lets Zama open the two totals, and nothing else.
    /// A launch that found too few buyers ends here without opening anything, and everyone gets their money back.
    function close(uint256 id) external nonReentrant {
        Coin storage c = _coins[id];
        uint32 n = c.round;
        Round storage r = _rounds[id][n];
        if (c.token == address(0) || c.failed || r.endsAt == 0 || block.timestamp < r.endsAt) revert WrongState();
        if (n > 0 && (_rounds[id][n - 1].stage == Stage.Opening || (r.traders < CROWD && r.hasty < r.traders))) revert WrongState();
        c.round = n + 1;
        r.closedAt = uint48(block.timestamp);
        if (n == 0 && r.traders < c.minBuyers) return _undo(id, c, r, n);
        r.stage = Stage.Opening;
        FHE.makePubliclyDecryptable(r.moneyIn);
        if (n > 0) FHE.makePubliclyDecryptable(r.tokensIn);
        emit RoundClosed(id, msg.sender, n);
    }

    /// Anyone may bring the opened totals with Zama's proof. Sets the price and pays the wallets in `who`.
    function settle(uint256 id, uint64 money, uint64 tokens, bytes calldata proof, address[] calldata who) external nonReentrant {
        Coin storage c = _coins[id];
        (uint32 n, Round storage r) = _waiting(id, c);
        bytes32[] memory h = new bytes32[](n == 0 ? 1 : 2);
        h[0] = euint64.unwrap(r.moneyIn);
        if (n > 0) h[1] = euint64.unwrap(r.tokensIn);
        FHE.checkSignatures(h, n == 0 ? abi.encode(money) : abi.encode(money, tokens), proof);
        if (n == 0 && money < MIN_RAISED) { _undo(id, c, r, n); return _payAll(id, n, who); }
        (r.stage, r.money) = (Stage.Settled, money);
        if (n == 0) _begin(c, r, money); else _price(c, r, money, tokens);
        (r.poolMoney, r.poolTokens) = (c.poolMoney, c.poolTokens);
        emit RoundSettled(id, msg.sender, n, money, r.tokens);
        _payAll(id, n, who);
    }

    /// The way out if Zama never opens a round: after a day anyone can undo it, and every order goes back.
    function undo(uint256 id) external nonReentrant {
        Coin storage c = _coins[id];
        (uint32 n, Round storage r) = _waiting(id, c);
        if (block.timestamp < r.closedAt + PATIENCE) revert WrongState();
        _undo(id, c, r, n);
    }

    /// Pays wallets what they got in a finished round. Anyone may call it for anyone; wallets that have nothing
    /// waiting are skipped.
    function payOut(uint256 id, uint32 n, address[] calldata who) external nonReentrant { _payAll(id, n, who); }

    // ---------------------------------------------------------------- views

    function coin(uint256 id) external view returns (Coin memory) { return _coins[id]; }
    function round(uint256 id, uint32 n) external view returns (Round memory) { return _rounds[id][n]; }
    /// Up to `many` rounds from `from` on, for a price chart.
    function roundsFrom(uint256 id, uint32 from, uint32 many) external view returns (Round[] memory out) {
        uint32 end = _coins[id].round + 1;
        uint32 size = from >= end ? 0 : end - from < many ? end - from : many;
        out = new Round[](size);
        for (uint32 i; i < size; ++i) out[i] = _rounds[id][from + i];
    }
    function orderOf(uint256 id, uint32 n, address who) external view returns (Order memory) { return _orders[id][n][who]; }
    /// Everyone who joined a round, also those who left it again.
    function tradersOf(uint256 id, uint32 n) external view returns (address[] memory) { return _traders[id][n]; }
    function roundsOf(uint256 id, address who) external view returns (uint32[] memory) { return _joined[id][who]; }
    function coinsOf(address who) external view returns (uint256[] memory) { return _byUser[who]; }

    // ---------------------------------------------------------------- internals

    /// The round whose totals are being opened.
    function _waiting(uint256 id, Coin storage c) private view returns (uint32 n, Round storage r) {
        if (c.round == 0) revert WrongState();
        n = c.round - 1;
        r = _rounds[id][n];
        if (r.stage != Stage.Opening) revert WrongState();
    }

    /// Half of what isn't the creator's is sold, the other half meets the money in the pool, so trading starts at the
    /// price everyone paid.
    function _begin(Coin storage c, Round storage r, uint64 money) private {
        uint64 gift = uint64(uint256(c.supply) * c.share / 10_000);
        r.tokensOut = (c.supply - gift) / 2;
        (c.poolMoney, c.poolTokens, c.live) = (money, c.supply - gift - r.tokensOut, true);
        if (gift > 0) _push(IERC7984(c.token), c.creator, FHE.asEuint64(gift));
    }

    /// All orders meet in one pot with the pool: money on one side, tokens on the other. Their ratio is the price for
    /// both directions. The pool keeps the rounding, so its product never falls and neither side can reach zero.
    function _price(Coin storage c, Round storage r, uint64 money, uint64 tokens) private {
        r.tokens = tokens;
        uint64 fee = uint64(uint256(money) * FEE / 10_000);
        uint256 allMoney = uint256(c.poolMoney) + money - fee;
        uint256 allTokens = uint256(c.poolTokens) + tokens;
        uint256 sold = Math.mulDiv(tokens, allMoney, allTokens);
        uint64 cut = uint64(sold * FEE / 10_000);
        r.tokensOut = uint64(Math.mulDiv(money - fee, allTokens, allMoney));
        r.moneyOut = uint64(sold) - cut;
        (c.poolMoney, c.poolTokens) = (uint64(allMoney - sold), uint64(allTokens - r.tokensOut));
        if (fee + cut > 0) _push(IERC7984(c.money), c.creator, FHE.asEuint64(fee + cut));
    }

    function _undo(uint256 id, Coin storage c, Round storage r, uint32 n) private {
        r.stage = Stage.Undone;
        if (n == 0) c.failed = true;
        emit RoundUndone(id, msg.sender, n);
    }

    function _take(address token, euint64 want, euint64 mine, euint64 all) private returns (euint64, euint64) {
        euint64 got = _pull(IERC7984(token), msg.sender, address(this), want);
        all = _hold(FHE.add(all, got)); // a new handle even for the first order, so the total is never one the trader can read
        return (_show(FHE.isInitialized(mine) ? FHE.add(mine, got) : got, msg.sender), all);
    }

    function _hold(euint64 v) private returns (euint64) { return FHE.allowThis(v); }

    function _payAll(uint256 id, uint32 n, address[] calldata who) private {
        Coin storage c = _coins[id];
        Round storage r = _rounds[id][n];
        if (r.stage != Stage.Settled && r.stage != Stage.Undone) revert WrongState();
        (uint128 perMoney, uint128 perToken) = (_rate(r.tokensOut, r.money), _rate(r.moneyOut, r.tokens));
        for (uint256 i; i < who.length; ++i) {
            Order storage o = _orders[id][n][who[i]];
            if (!o.placed || o.paid) continue;
            o.paid = true;
            bool back = r.stage == Stage.Undone;
            if (n > 0 || !back) _push(IERC7984(c.token), who[i], back ? o.tokens : _part(o.money, perMoney));
            if (n > 0 || back) _push(IERC7984(c.money), who[i], back ? o.money : _part(o.tokens, perToken));
            emit PaidOut(id, who[i], n);
        }
    }

    /// out / all, times 2^64, rounded down.
    function _rate(uint64 out, uint64 all) private pure returns (uint128) { return all == 0 ? 0 : uint128((uint256(out) << 64) / all); }

    /// A wallet's part of what a round paid. `v` is at most the total the rate was made with, so the product stays
    /// below 2^128 and the result below 2^64.
    function _part(euint64 v, uint128 rate) private returns (euint64) {
        return FHE.asEuint64(FHE.shr(FHE.mul(FHE.asEuint128(v), rate), 64));
    }
}
