// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Shared money for 2 to 8 people. Nothing leaves without the agreed number of approvals.
///
/// Encrypted: balances, payment amounts, the 30-day budget and what was spent of it. Every member can read them.
/// Public:    the team's name, its members, who gets paid, who approved, and when.
///
/// Money must come in through fund(). Tokens sent straight to this address belong to no team and are lost.
contract CipherTreasury is CipherShared {
    uint256 public constant MAX_MEMBERS = 8;
    uint48 public constant PERIOD = 30 days; // how long a budget lasts, and how long a proposal stays valid

    enum Kind { Pay, Budget, Member }
    enum State { None, Open, Approved, Cancelled }
    struct Team { string name; uint8 needed; address[] members; }
    struct Pot { bool limited; uint48 since; euint64 balance; euint64 limit; euint64 spent; }
    struct Proposal {
        uint256 teamId; Kind kind; State state; address by; uint48 createdAt;
        address token;       // Pay, Budget
        address to;          // Pay: who gets paid. Member: who joins
        address leaving;     // Member
        bytes32 memoHash;    // Pay: fingerprint of an off-chain note
        euint64 amount;      // Pay: how much. Budget: the new limit
        euint64 paid;        // Pay: what really moved
    }

    address[] private _tokens;
    uint256 public teamCount;
    uint256 public proposalCount;
    mapping(uint256 => Team) private _teams;
    mapping(uint256 => mapping(address => Pot)) private _pots;
    mapping(uint256 => Proposal) private _props;
    mapping(uint256 => uint256[]) private _byTeam;
    mapping(address => uint256[]) private _byMember;
    mapping(uint256 => mapping(address => bool)) public isMember;
    mapping(uint256 => mapping(address => bool)) public approved;

    event TeamCreated(uint256 indexed teamId, address indexed by);
    event Funded(uint256 indexed teamId, address indexed from, address token);
    event Proposed(uint256 indexed id, uint256 indexed teamId, address indexed by, Kind kind);
    event Approved(uint256 indexed id, address indexed by);
    event Executed(uint256 indexed id);
    event Cancelled(uint256 indexed id);

    constructor(address[] memory tokens, CipherPassport p, address pay) CipherShared(tokens, p, pay) { _tokens = tokens; }

    // ---------------------------------------------------------------- team

    function create(string calldata name, address[] calldata members, uint8 needed) external returns (uint256 teamId) {
        uint256 n = members.length;
        if (n < 2 || n > MAX_MEMBERS || needed < 2 || needed > n) revert BadInput();
        if (bytes(name).length == 0 || bytes(name).length > 40) revert BadInput();
        teamId = ++teamCount;
        Team storage t = _teams[teamId];
        (t.name, t.needed, t.members) = (name, needed, members);
        for (uint256 i; i < n; ++i) {
            if (members[i] == address(0) || isMember[teamId][members[i]]) revert BadInput();
            isMember[teamId][members[i]] = true;
            _byMember[members[i]].push(teamId);
        }
        if (!isMember[teamId][msg.sender]) revert BadInput();
        emit TeamCreated(teamId, msg.sender);
    }

    /// Anyone can add money. If the sender's balance is too low, nothing moves.
    function fund(uint256 teamId, address token, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        if (teamId == 0 || teamId > teamCount || !supported[token]) revert BadInput();
        Pot storage p = _pots[teamId][token];
        euint64 got = _pull(IERC7984(token), msg.sender, address(this), FHE.fromExternal(amount, proof));
        p.balance = _showTeam(FHE.isInitialized(p.balance) ? FHE.add(p.balance, got) : got, teamId);
        emit Funded(teamId, msg.sender, token);
    }

    // ---------------------------------------------------------------- proposals

    function proposePayment(uint256 teamId, address token, address to, bytes32 memoHash, externalEuint64 amount, bytes calldata proof)
        external returns (uint256 id)
    {
        if (to == address(0) || to == address(this) || !supported[token]) revert BadInput();
        Proposal storage p;
        (id, p) = _new(teamId, Kind.Pay);
        (p.token, p.to, p.memoHash) = (token, to, memoHash);
        p.amount = _showTeam(FHE.fromExternal(amount, proof), teamId);
        p.paid = _showTeam(FHE.asEuint64(0), teamId);
    }

    /// A limit on what may leave in 30 days. Lowering it below what was already spent stops payments until the next period.
    function proposeBudget(uint256 teamId, address token, externalEuint64 limit, bytes calldata proof) external returns (uint256 id) {
        if (!supported[token]) revert BadInput();
        Proposal storage p;
        (id, p) = _new(teamId, Kind.Budget);
        p.token = token;
        p.amount = _showTeam(FHE.fromExternal(limit, proof), teamId);
    }

    /// Swaps one member for another, for a lost key or someone who left. What the old member already read can't be unread.
    function proposeMember(uint256 teamId, address leaving, address joining) external returns (uint256 id) {
        if (joining == address(0) || !isMember[teamId][leaving] || isMember[teamId][joining]) revert BadInput();
        Proposal storage p;
        (id, p) = _new(teamId, Kind.Member);
        (p.leaving, p.to) = (leaving, joining);
    }

    /// The last approval carries it out in the same transaction.
    function approve(uint256 id) external nonReentrant {
        Proposal storage p = _props[id];
        if (!isMember[p.teamId][msg.sender]) revert NotAuthorized();
        if (p.state != State.Open || approved[id][msg.sender] || block.timestamp > p.createdAt + PERIOD) revert WrongState();
        approved[id][msg.sender] = true;
        emit Approved(id, msg.sender);
        if (approvals(id) < _teams[p.teamId].needed) return;
        p.state = State.Approved;
        if (p.kind == Kind.Pay) _pay(p);
        else if (p.kind == Kind.Budget) _setBudget(p);
        else _swapMember(p);
        emit Executed(id);
    }

    /// An approved payment moves nothing when the balance or the budget is too small. Any member can run it again
    /// later; once paid it moves zero, so it can never be paid twice.
    function retry(uint256 id) external nonReentrant {
        Proposal storage p = _props[id];
        if (!isMember[p.teamId][msg.sender]) revert NotAuthorized();
        if (p.kind != Kind.Pay || p.state != State.Approved || block.timestamp > p.createdAt + PERIOD) revert WrongState();
        _pay(p);
        emit Executed(id);
    }

    function cancel(uint256 id) external {
        Proposal storage p = _props[id];
        if (p.by != msg.sender || !isMember[p.teamId][msg.sender]) revert NotAuthorized();
        if (p.state != State.Open) revert WrongState();
        p.state = State.Cancelled;
        emit Cancelled(id);
    }

    // ---------------------------------------------------------------- views

    /// Counts current members only, so an approval leaves together with the person who gave it.
    function approvals(uint256 id) public view returns (uint256 n) {
        address[] storage m = _teams[_props[id].teamId].members;
        for (uint256 i; i < m.length; ++i) if (approved[id][m[i]]) ++n;
    }
    function team(uint256 teamId) external view returns (Team memory) { return _teams[teamId]; }
    function pot(uint256 teamId, address token) external view returns (Pot memory) { return _pots[teamId][token]; }
    function proposal(uint256 id) external view returns (Proposal memory) { return _props[id]; }
    function proposalsOf(uint256 teamId) external view returns (uint256[] memory) { return _byTeam[teamId]; }
    function teamsOf(address u) external view returns (uint256[] memory) { return _byMember[u]; }

    // ---------------------------------------------------------------- internals

    function _new(uint256 teamId, Kind k) private returns (uint256 id, Proposal storage p) {
        if (!isMember[teamId][msg.sender]) revert NotAuthorized();
        id = ++proposalCount;
        p = _props[id];
        (p.teamId, p.kind, p.state, p.by, p.createdAt) = (teamId, k, State.Open, msg.sender, uint48(block.timestamp));
        approved[id][msg.sender] = true; // proposing is approving
        _byTeam[teamId].push(id);
        emit Proposed(id, teamId, msg.sender, k);
    }

    function _pay(Proposal storage p) private {
        Pot storage t = _pots[p.teamId][p.token];
        euint64 zero = FHE.asEuint64(0);
        euint64 have = FHE.isInitialized(t.balance) ? t.balance : zero;
        euint64 want = FHE.sub(p.amount, p.paid);
        ebool ok = FHE.le(want, have);
        if (t.limited) {
            if (block.timestamp >= t.since + PERIOD) (t.since, t.spent) = (uint48(block.timestamp), zero);
            euint64 room = FHE.select(FHE.ge(t.limit, t.spent), FHE.sub(t.limit, t.spent), zero);
            ok = FHE.and(ok, FHE.le(want, room));
        }
        euint64 out = _push(IERC7984(p.token), p.to, FHE.select(ok, want, zero));
        t.balance = _showTeam(FHE.sub(have, out), p.teamId);
        if (t.limited) t.spent = _showTeam(FHE.add(t.spent, out), p.teamId);
        p.paid = _showTeam(FHE.add(p.paid, out), p.teamId);
    }

    /// A changed limit keeps what was already spent in this period.
    function _setBudget(Proposal storage p) private {
        Pot storage t = _pots[p.teamId][p.token];
        if (!t.limited) (t.limited, t.since, t.spent) = (true, uint48(block.timestamp), _showTeam(FHE.asEuint64(0), p.teamId));
        t.limit = _showTeam(p.amount, p.teamId); // again, in case a member changed since it was proposed
    }

    function _swapMember(Proposal storage p) private {
        uint256 teamId = p.teamId;
        // Another swap may have gone through since this one was proposed.
        if (!isMember[teamId][p.leaving] || isMember[teamId][p.to]) revert WrongState();
        address[] storage m = _teams[teamId].members;
        for (uint256 i; i < m.length; ++i) if (m[i] == p.leaving) m[i] = p.to;
        (isMember[teamId][p.leaving], isMember[teamId][p.to]) = (false, true);
        _byMember[p.to].push(teamId);
        uint256[] storage mine = _byMember[p.leaving];
        for (uint256 i; i < mine.length; ++i) if (mine[i] == teamId) { mine[i] = mine[mine.length - 1]; mine.pop(); break; }
        // The new member needs to read the money, and the latest proposals still waiting for a decision.
        for (uint256 i; i < _tokens.length; ++i) {
            Pot storage t = _pots[teamId][_tokens[i]];
            _letRead(t.balance, p.to); _letRead(t.limit, p.to); _letRead(t.spent, p.to);
        }
        uint256[] storage ids = _byTeam[teamId];
        for (uint256 i = ids.length; i > 0 && i + 10 > ids.length; --i) {
            _letRead(_props[ids[i - 1]].amount, p.to); _letRead(_props[ids[i - 1]].paid, p.to);
        }
    }

    function _letRead(euint64 v, address who) private { if (FHE.isInitialized(v)) FHE.allow(v, who); }

    function _showTeam(euint64 v, uint256 teamId) private returns (euint64) {
        address[] storage m = _teams[teamId].members;
        for (uint256 i; i < m.length; ++i) FHE.allow(v, m[i]);
        FHE.allow(v, anchor);
        FHE.allowThis(v);
        return v;
    }
}
