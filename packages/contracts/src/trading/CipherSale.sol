// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Sealed-bid sales. The highest bid wins and pays what it bid; everyone else gets their money back.
///
/// Encrypted: every bid, for good. Also the seller's minimum, the winner and the price, during and after the sale.
/// Public:    seller, what is for sale and how much of it, end time, who bid, and how many bids there were.
///
/// A bid is paid in when it is made, so a winner can always pay. The leader is updated with each bid, so closing
/// a sale costs the same however many people took part.
contract CipherSale is CipherShared {
    uint48 public constant MIN_LENGTH = 10 minutes;
    uint48 public constant MAX_LENGTH = 30 days;

    struct Sale {
        address seller; address lotToken; address payToken;
        uint48 createdAt; uint48 endsAt; uint16 bidders; bool cancelled; bool collected;
        uint32 gate; // Passport question + 1, or 0 when anyone may bid
        euint64 lot; euint64 reserve; euint64 proceeds;
        euint64 best; euint16 leader; // nobody can read these two
    }
    struct Bid { uint16 number; bool claimed; euint64 amount; euint64 won; }

    uint256 public count;
    mapping(uint256 => Sale) private _sales;
    mapping(uint256 => mapping(address => Bid)) private _bids;
    mapping(address => uint256[]) private _byUser;

    event Opened(uint256 indexed id, address indexed seller, address lotToken, address payToken, uint48 endsAt);
    event BidPlaced(uint256 indexed id, address indexed bidder);
    event Claimed(uint256 indexed id, address indexed bidder);
    event Collected(uint256 indexed id);
    event Cancelled(uint256 indexed id);

    constructor(address[] memory tokens, CipherPassport p, address pay) CipherShared(tokens, p, pay) {}

    /// The lot is taken in first and its real size is made public, so nobody bids on something that isn't there.
    function open(
        address lotToken, address payToken, uint48 length, uint32 gate,
        externalEuint64 lot, externalEuint64 reserve, bytes calldata proof
    ) external nonReentrant returns (uint256 id) {
        if (!supported[lotToken] || !supported[payToken] || lotToken == payToken) revert BadInput();
        if (length < MIN_LENGTH || length > MAX_LENGTH) revert BadInput();
        id = ++count;
        Sale storage s = _sales[id];
        (s.seller, s.lotToken, s.payToken, s.gate) = (msg.sender, lotToken, payToken, gate);
        (s.createdAt, s.endsAt) = (uint48(block.timestamp), uint48(block.timestamp) + length);
        s.lot = _show(_pull(IERC7984(lotToken), msg.sender, address(this), FHE.fromExternal(lot, proof)), msg.sender);
        FHE.makePubliclyDecryptable(s.lot);
        s.reserve = _show(FHE.fromExternal(reserve, proof), msg.sender);
        // Starting one below the minimum makes "higher than the best so far" also mean "at least the minimum".
        s.best = FHE.select(FHE.gt(s.reserve, 0), FHE.sub(s.reserve, 1), s.reserve);
        s.leader = FHE.asEuint16(0);
        FHE.allowThis(s.best);
        FHE.allowThis(s.leader);
        _byUser[msg.sender].push(id);
        emit Opened(id, msg.sender, lotToken, payToken, s.endsAt);
    }

    /// Bidding again adds to your bid. If a Passport answer is required and it is "no", nothing is taken and the
    /// bid stays zero; only the bidder can tell. On a tie the earlier bid wins.
    function bid(uint256 id, uint256 attestationId, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        Sale storage s = _sales[id];
        if (s.seller == msg.sender) revert NotAuthorized();
        if (s.seller == address(0) || s.cancelled || block.timestamp >= s.endsAt) revert WrongState();
        euint64 want = FHE.fromExternal(amount, proof);
        if (s.gate != 0) want = FHE.select(_answer(attestationId, s.gate - 1), want, FHE.asEuint64(0));
        euint64 total = _pull(IERC7984(s.payToken), msg.sender, address(this), want);
        Bid storage b = _bids[id][msg.sender];
        if (b.number == 0) {
            b.number = ++s.bidders;
            _byUser[msg.sender].push(id);
        } else {
            total = FHE.add(b.amount, total);
        }
        b.amount = _show(total, msg.sender);
        ebool higher = FHE.gt(total, s.best);
        s.best = FHE.select(higher, total, s.best);
        s.leader = FHE.select(higher, FHE.asEuint16(b.number), s.leader);
        FHE.allowThis(s.best);
        FHE.allowThis(s.leader);
        emit BidPlaced(id, msg.sender);
    }

    /// Every bidder does the same thing here: one gets the lot, the others their money, and it looks identical.
    function claim(uint256 id) external nonReentrant {
        Sale storage s = _sales[id];
        Bid storage b = _bids[id][msg.sender];
        if (b.number == 0) revert NotAuthorized();
        if (b.claimed || block.timestamp < s.endsAt) revert WrongState();
        b.claimed = true;
        ebool won = FHE.eq(s.leader, b.number);
        euint64 zero = FHE.asEuint64(0);
        b.won = _show(FHE.select(won, s.lot, zero), msg.sender);
        _push(IERC7984(s.lotToken), msg.sender, b.won);
        _push(IERC7984(s.payToken), msg.sender, FHE.select(won, zero, b.amount));
        emit Claimed(id, msg.sender);
    }

    /// The seller gets the winning price, or the lot back if nobody reached the minimum.
    function collect(uint256 id) external nonReentrant {
        Sale storage s = _sales[id];
        if (s.seller != msg.sender) revert NotAuthorized();
        if (s.collected || s.cancelled || block.timestamp < s.endsAt) revert WrongState();
        s.collected = true;
        ebool sold = FHE.ne(s.leader, 0);
        euint64 zero = FHE.asEuint64(0);
        s.proceeds = _show(FHE.select(sold, s.best, zero), msg.sender);
        _push(IERC7984(s.payToken), msg.sender, s.proceeds);
        _push(IERC7984(s.lotToken), msg.sender, FHE.select(sold, zero, s.lot));
        emit Collected(id);
    }

    /// Only while nobody has bid.
    function cancel(uint256 id) external nonReentrant {
        Sale storage s = _sales[id];
        if (s.seller != msg.sender) revert NotAuthorized();
        if (s.bidders != 0 || s.cancelled || s.collected) revert WrongState();
        s.cancelled = true;
        _push(IERC7984(s.lotToken), msg.sender, s.lot);
        emit Cancelled(id);
    }

    function sale(uint256 id) external view returns (Sale memory) { return _sales[id]; }
    function bidOf(uint256 id, address who) external view returns (Bid memory) { return _bids[id][who]; }
    function salesOf(address u) external view returns (uint256[] memory) { return _byUser[u]; }
}
