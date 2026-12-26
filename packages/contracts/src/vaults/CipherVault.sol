// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";
import {ICipherLend, ICipherVault} from "../interfaces/ICipher.sol";

/// Savings goals with an encrypted target and balance. Deposits are supplied to CipherLend, so the only
/// yield is real interest paid by borrowers. Not an ERC-4626 vault.
contract CipherVault is CipherBase, ICipherVault {
    using CipherMath for euint64;

    struct Goal {
        address owner;
        uint8 category; // public label chosen by the user: 0 general, 1 emergency, 2 home, 3 travel, 4 investing
        uint48 unlockAt;
        euint64 target;
        euint64 shares;
        ebool reached; // result of the last check
        uint48 checkedAt;
    }

    IERC7984 public immutable asset;
    ICipherLend public immutable lend;
    address private immutable _deployer;
    mapping(address => bool) public readers;
    bool public readersLocked;

    uint256 public goalCount;
    mapping(uint256 => Goal) private _goals;
    mapping(address => uint256[]) private _byOwner;
    mapping(address => euint64) private _userShares;

    event GoalCreated(uint256 indexed id, address indexed owner, uint8 category, uint48 unlockAt);
    event GoalDeposit(uint256 indexed id, address indexed from);
    event GoalWithdrawal(uint256 indexed id);
    event GoalChecked(uint256 indexed id);
    event GoalShared(uint256 indexed id, address indexed viewer);

    error Locked(uint48 until);
    error BadGoal();

    constructor(IERC7984 asset_, ICipherLend lend_) {
        asset = asset_;
        lend = lend_;
        _deployer = msg.sender;
        asset_.setOperator(address(lend_), type(uint48).max); // the pool pulls deposits from this contract
    }

    function lockReaders(address[] calldata list) external {
        if (msg.sender != _deployer || readersLocked) revert NotAuthorized();
        readersLocked = true;
        for (uint256 i; i < list.length; ++i) readers[list[i]] = true;
    }

    function goal(uint256 id) external view returns (Goal memory) { return _goals[id]; }
    function goalsOf(address user) external view returns (uint256[] memory) { return _byOwner[user]; }
    function ownerOfGoal(uint256 id) external view returns (address) { return _goals[id].owner; }

    function createGoal(uint8 category, uint48 unlockAt, externalEuint64 target, bytes calldata proof) external returns (uint256 id) {
        if (category > 4 || unlockAt > block.timestamp + 3650 days || _byOwner[msg.sender].length >= 20) revert BadGoal();
        id = ++goalCount;
        Goal storage g = _goals[id];
        (g.owner, g.category, g.unlockAt) = (msg.sender, category, unlockAt);
        g.target = _keep(FHE.fromExternal(target, proof), msg.sender);
        _byOwner[msg.sender].push(id);
        emit GoalCreated(id, msg.sender, category, unlockAt);
    }

    function deposit(uint256 id, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        _deposit(id, FHE.fromExternal(amount, proof));
    }

    function depositFrom(uint256 id, euint64 amount) external nonReentrant returns (euint64) {
        return _deposit(id, _own(amount));
    }

    function _deposit(uint256 id, euint64 amount) private returns (euint64 got) {
        Goal storage g = _goals[id];
        if (g.owner == address(0)) revert BadGoal();
        got = _pull(asset, msg.sender, address(this), amount);
        FHE.allowTransient(got, address(lend));
        euint64 s = lend.supply(got);
        g.shares = _keep(FHE.add(g.shares, s), g.owner);
        _userShares[g.owner] = _keep(FHE.add(_userShares[g.owner], s), g.owner);
        FHE.allowTransient(got, msg.sender);
        emit GoalDeposit(id, msg.sender);
    }

    /// Withdraws up to `amount` (the maximum empties the goal) once the lock has passed.
    function withdraw(uint256 id, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        Goal storage g = _goals[id];
        if (g.owner != msg.sender) revert NotAuthorized();
        if (block.timestamp < g.unlockAt) revert Locked(g.unlockAt);
        euint64 want = FHE.fromExternal(amount, proof);
        FHE.allowTransient(want, address(lend));
        euint64 s = FHE.min(lend.sharesFor(want), g.shares.orZero());
        FHE.allowTransient(s, address(lend));
        (, euint64 burned) = lend.redeem(s, msg.sender);
        g.shares = _keep(FHE.sub(g.shares, burned), msg.sender);
        _userShares[msg.sender] = _keep(FHE.sub(_userShares[msg.sender], burned), msg.sender);
        emit GoalWithdrawal(id);
    }

    /// Compares savings with the target under encryption. Only the owner can read the yes/no.
    function checkGoal(uint256 id) external {
        Goal storage g = _goals[id];
        if (g.owner != msg.sender) revert NotAuthorized();
        g.reached = _keep(_reached(g), msg.sender);
        g.checkedAt = uint48(block.timestamp);
        emit GoalChecked(id);
    }

    /// Shows the last yes/no to one person. Not the target, not the balance. Cannot be taken back.
    function shareGoal(uint256 id, address viewer) external {
        Goal storage g = _goals[id];
        if (g.owner != msg.sender) revert NotAuthorized();
        if (!FHE.isInitialized(g.reached)) revert BadGoal();
        FHE.allow(g.reached, viewer);
        emit GoalShared(id, viewer);
    }

    function savingsFor(address user) external returns (euint64 v) {
        if (!readers[msg.sender]) revert NotAuthorized();
        v = _assets(_userShares[user]);
        FHE.allowTransient(v, msg.sender);
    }

    function reachedFor(uint256 id) external returns (ebool r) {
        if (!readers[msg.sender]) revert NotAuthorized();
        r = _reached(_goals[id]);
        FHE.allowTransient(r, msg.sender);
    }

    function _reached(Goal storage g) private returns (ebool) {
        return FHE.ge(_assets(g.shares), g.target);
    }

    function _assets(euint64 shares) private returns (euint64) {
        euint64 s = shares.orZero();
        FHE.allowTransient(s, address(lend));
        return lend.assetsOf(s);
    }
}
