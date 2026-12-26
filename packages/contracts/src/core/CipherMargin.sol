// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, euint128, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "./CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";
import {ICipherMargin, ICipherObligor} from "../interfaces/ICipher.sol";

/// One encrypted collateral account per user, shared by approved modules.
/// Modules never see a number. They receive handles they may compute on.
contract CipherMargin is CipherBase, ICipherMargin {
    using CipherMath for euint64;

    uint8 public constant READER = 1;
    uint8 public constant OBLIGOR = 2;
    uint8 public constant SEIZER = 4;

    IERC7984 public immutable token;
    address private immutable _deployer;
    bool public modulesLocked;
    mapping(address module => uint8) public roles;
    address[] public obligors;
    mapping(address user => euint64) private _collateral;

    event ModuleAdded(address indexed module, uint8 roles);
    event ModulesLocked();
    event Deposited(address indexed user);
    event WithdrawalProcessed(address indexed user);
    event Seized(address indexed user, address indexed to);

    constructor(IERC7984 token_) { token = token_; _deployer = msg.sender; }

    /// Setup only. After lockModules() nobody can ever add a module, the deployer included.
    function addModule(address module, uint8 role) external {
        if (msg.sender != _deployer || modulesLocked || roles[module] != 0) revert NotAuthorized();
        roles[module] = role;
        if (role & OBLIGOR != 0) { require(obligors.length < 3, "max obligors"); obligors.push(module); }
        emit ModuleAdded(module, role);
    }

    function lockModules() external {
        if (msg.sender != _deployer) revert NotAuthorized();
        modulesLocked = true;
        emit ModulesLocked();
    }

    modifier onlyRole(uint8 role) {
        if (roles[msg.sender] & role == 0) revert NotAuthorized();
        _;
    }

    /// Handle of the user's collateral. Only the user can decrypt it.
    function collateralOf(address user) external view returns (euint64) { return _collateral[user]; }

    function deposit(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        euint64 got = _pull(token, msg.sender, address(this), FHE.fromExternal(amount, proof));
        _collateral[msg.sender] = _keep(FHE.add(_collateral[msg.sender], got), msg.sender);
        emit Deposited(msg.sender);
    }

    /// Sends min(amount, collateral no module needs). Asking for more than is free returns what is free.
    function withdraw(externalEuint64 amount, bytes calldata proof) external nonReentrant {
        euint64 free = _available(msg.sender, address(0));
        euint64 sent = _push(token, msg.sender, FHE.min(FHE.fromExternal(amount, proof), free));
        _collateral[msg.sender] = _keep(FHE.sub(_collateral[msg.sender], sent), msg.sender);
        emit WithdrawalProcessed(msg.sender);
    }

    function collateralFor(address user) external onlyRole(READER) returns (euint64 c) {
        c = _collateral[user].orZero();
        FHE.allowTransient(c, msg.sender);
    }

    function availableFor(address user) external onlyRole(OBLIGOR) returns (euint64 a) {
        a = _available(user, msg.sender);
        FHE.allowTransient(a, msg.sender);
    }

    function seize(address user, address to, euint64 amount) external onlyRole(SEIZER) nonReentrant returns (euint64 sent) {
        sent = _push(token, to, FHE.min(_own(amount), _collateral[user].orZero()));
        _collateral[user] = _keep(FHE.sub(_collateral[user], sent), user);
        FHE.allowTransient(sent, msg.sender);
        emit Seized(user, to);
    }

    function _available(address user, address except) private returns (euint64 free) {
        free = _collateral[user].orZero();
        for (uint256 i; i < obligors.length; ++i) {
            if (obligors[i] == except) continue;
            euint64 need = ICipherObligor(obligors[i]).requiredCollateral(user);
            free = FHE.select(FHE.ge(free, need), FHE.sub(free, need), FHE.asEuint64(0));
        }
    }
}
