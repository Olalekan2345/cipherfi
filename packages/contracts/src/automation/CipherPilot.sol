// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {ICipherLend, ICipherVault} from "../interfaces/ICipher.sol";

/// User-approved mandates: repay my loan, save towards a goal, or pay someone, on a schedule.
/// The amount per run and the total budget are encrypted. Anyone may trigger a due run, but a run can only
/// do the one thing the owner signed for. There are no arbitrary calls and no keeper privileges.
contract CipherPilot is CipherBase {
    enum Action { Repay, Save, Pay }

    struct Mandate {
        address owner; Action action; bool active;
        uint48 interval; uint48 nextAt; uint48 expiresAt; uint32 runs;
        uint256 goalId; address recipient;
        euint64 perRun; euint64 budgetLeft; euint64 lastMoved;
    }

    uint48 public constant MIN_INTERVAL = 5 minutes;
    uint48 public constant MAX_LIFE = 365 days;

    IERC7984 public immutable asset;
    ICipherLend public immutable lend;
    ICipherVault public immutable vault;

    uint256 public count;
    mapping(uint256 => Mandate) private _m;
    mapping(address => uint256[]) private _byOwner;
    mapping(address => bool) public stopped;

    event MandateCreated(uint256 indexed id, address indexed owner, Action action, uint48 interval, uint48 expiresAt);
    event MandateRun(uint256 indexed id, address indexed keeper, uint32 run);
    event MandateRevoked(uint256 indexed id);
    event EmergencyStop(address indexed owner, bool stopped);

    error BadMandate();
    error NotDue();

    constructor(IERC7984 a, ICipherLend l, ICipherVault v) {
        (asset, lend, vault) = (a, l, v);
        a.setOperator(address(l), type(uint48).max);
        a.setOperator(address(v), type(uint48).max);
    }

    function create(
        Action action, uint48 interval, uint48 expiresAt, uint256 goalId, address recipient,
        externalEuint64 perRun, externalEuint64 budget, bytes calldata proof
    ) external returns (uint256 id) {
        if (interval < MIN_INTERVAL || expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_LIFE) revert BadMandate();
        if (action == Action.Save && vault.ownerOfGoal(goalId) != msg.sender) revert BadMandate();
        if (action == Action.Pay && (recipient == address(0) || recipient == msg.sender)) revert BadMandate();
        id = ++count;
        _byOwner[msg.sender].push(id);
        emit MandateCreated(id, msg.sender, action, interval, expiresAt);
        Mandate storage m = _m[id];
        m.owner = msg.sender;
        m.action = action;
        m.active = true;
        m.interval = interval;
        m.nextAt = uint48(block.timestamp);
        m.expiresAt = expiresAt;
        if (action == Action.Save) m.goalId = goalId;
        if (action == Action.Pay) m.recipient = recipient;
        m.perRun = _keep(FHE.fromExternal(perRun, proof), msg.sender);
        m.budgetLeft = _keep(FHE.fromExternal(budget, proof), msg.sender);
    }

    function run(uint256 id) external nonReentrant {
        Mandate storage m = _m[id];
        if (!isDue(id)) revert NotDue();
        m.nextAt = uint48(block.timestamp) + m.interval; // missed runs are skipped, never caught up in a burst
        uint32 n = ++m.runs;
        euint64 amount = FHE.min(m.perRun, m.budgetLeft);
        euint64 moved;
        if (m.action == Action.Pay) {
            moved = _pull(asset, m.owner, m.recipient, amount);
        } else if (m.action == Action.Repay) {
            moved = _pull(asset, m.owner, address(this), FHE.min(amount, lend.debtFor(m.owner)));
            FHE.allowTransient(moved, address(lend));
            lend.repayFor(m.owner, moved);
        } else {
            amount = FHE.select(vault.reachedFor(m.goalId), FHE.asEuint64(0), amount); // stop when the goal is met
            moved = _pull(asset, m.owner, address(this), amount);
            FHE.allowTransient(moved, address(vault));
            vault.depositFrom(m.goalId, moved);
        }
        m.lastMoved = _keep(moved, m.owner);
        m.budgetLeft = _keep(FHE.sub(m.budgetLeft, moved), m.owner);
        emit MandateRun(id, msg.sender, n);
    }

    function revoke(uint256 id) external {
        Mandate storage m = _m[id];
        if (m.owner != msg.sender) revert NotAuthorized();
        m.active = false;
        emit MandateRevoked(id);
    }

    /// Stops every mandate of the caller at once.
    function setStopped(bool s) external { stopped[msg.sender] = s; emit EmergencyStop(msg.sender, s); }

    function isDue(uint256 id) public view returns (bool) {
        Mandate storage m = _m[id];
        return m.active && !stopped[m.owner] && block.timestamp >= m.nextAt && block.timestamp < m.expiresAt;
    }

    function mandate(uint256 id) external view returns (Mandate memory) { return _m[id]; }
    function mandatesOf(address u) external view returns (uint256[] memory) { return _byOwner[u]; }
}
