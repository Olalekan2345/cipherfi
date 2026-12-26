// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";
import {ICipherLend, ICipherMargin, ICipherOracle, ICipherPassport, ICipherVault} from "../interfaces/ICipher.sol";

/// Confidential Capital Passport. Answers one approved question about a user's real encrypted position
/// and gives the yes/no to one named verifier. Collateral, debt and savings are never disclosed.
///
/// Consent:    only the subject can issue. A verifier can only ask.
/// Probing:    thresholds come from a fixed public list; one answer per verifier per cooldown.
/// Revocation: the verifier gets decryption rights only when they open() an attestation that is still
///             valid. Revoking before that really prevents access. After open() it cannot be undone.
contract CipherPassport is CipherBase, ICipherPassport {
    enum Kind { MinCollateral, MinNetWorth, MaxDebt, MinSavings, Prime }
    enum Status { None, Requested, Issued, Declined, Revoked }

    struct Policy { Kind kind; bool active; uint64 threshold; string name; } // threshold: USD, 6 decimals

    struct Attestation {
        address subject;
        address verifier;
        uint32 policyId;
        Status status;
        bool opened;
        uint48 issuedAt;
        uint48 expiresAt;
        ebool result;
    }

    uint48 public constant MIN_TTL = 5 minutes;
    uint48 public constant MAX_TTL = 30 days;
    uint48 public constant COOLDOWN = 10 minutes;

    ICipherMargin public immutable margin;
    ICipherLend public immutable lend;
    ICipherVault public immutable vault;
    ICipherOracle public immutable oracle;
    address public immutable collateralToken;
    address public immutable policyAdmin;

    Policy[] private _policies;
    uint256 public count;
    mapping(uint256 => Attestation) private _att;
    mapping(address => uint256[]) private _bySubject;
    mapping(address => uint256[]) private _byVerifier;
    mapping(address subject => mapping(address verifier => uint48)) public nextIssueAt;
    mapping(address verifier => mapping(address subject => uint256)) public openRequest;

    event PolicyAdded(uint256 indexed policyId, Kind kind, uint64 threshold, string name);
    event PolicyRetired(uint256 indexed policyId);
    event Requested(uint256 indexed id, address indexed subject, address indexed verifier, uint256 policyId);
    event Issued(uint256 indexed id, address indexed subject, address indexed verifier, uint256 policyId, uint48 expiresAt);
    event Declined(uint256 indexed id);
    event Opened(uint256 indexed id, address indexed verifier);
    event Revoked(uint256 indexed id);

    error BadPolicy();
    error BadRequest();
    error CoolingDown(uint48 until);
    error NotValid();

    constructor(ICipherMargin m, ICipherLend l, ICipherVault v, ICipherOracle o, address collateral) {
        (margin, lend, vault, oracle, collateralToken, policyAdmin) = (m, l, v, o, collateral, msg.sender);
    }

    // ---------------------------------------------------------------- policies

    /// Thresholds are never editable: an attestation always means what its policy said when issued.
    function addPolicy(Kind kind, uint64 threshold, string calldata name) external returns (uint256 id) {
        if (msg.sender != policyAdmin) revert NotAuthorized();
        if (threshold == 0 || threshold > 1e15 || _policies.length >= 32) revert BadPolicy();
        id = _policies.length;
        _policies.push(Policy(kind, true, threshold, name));
        emit PolicyAdded(id, kind, threshold, name);
    }

    function retirePolicy(uint256 id) external {
        if (msg.sender != policyAdmin) revert NotAuthorized();
        _policies[id].active = false;
        emit PolicyRetired(id);
    }

    function policies() external view returns (Policy[] memory) { return _policies; }

    // ---------------------------------------------------------------- requests and issuing

    /// A verifier asks. Nothing is computed and nothing is revealed until the subject agrees.
    function request(address subject, uint256 policyId) external returns (uint256 id) {
        _checkPolicy(policyId);
        uint256 open_ = openRequest[msg.sender][subject];
        if (subject == address(0) || subject == msg.sender || _att[open_].status == Status.Requested) revert BadRequest();
        id = _new(subject, msg.sender, policyId, Status.Requested);
        openRequest[msg.sender][subject] = id;
        emit Requested(id, subject, msg.sender, policyId);
    }

    function approve(uint256 id, uint48 ttl) external nonReentrant {
        Attestation storage a = _att[id];
        if (a.subject != msg.sender || a.status != Status.Requested) revert BadRequest();
        _checkPolicy(a.policyId);
        _issue(id, a, ttl);
    }

    function decline(uint256 id) external {
        Attestation storage a = _att[id];
        if (a.subject != msg.sender || a.status != Status.Requested) revert BadRequest();
        a.status = Status.Declined;
        emit Declined(id);
    }

    /// The subject issues directly to a verifier they choose (a person or a contract).
    function issue(address verifier, uint256 policyId, uint48 ttl) external nonReentrant returns (uint256 id) {
        _checkPolicy(policyId);
        if (verifier == address(0) || verifier == msg.sender) revert BadRequest();
        id = _new(msg.sender, verifier, policyId, Status.Requested);
        _issue(id, _att[id], ttl);
    }

    function revoke(uint256 id) external {
        Attestation storage a = _att[id];
        if (a.subject != msg.sender || a.status != Status.Issued) revert BadRequest();
        a.status = Status.Revoked;
        emit Revoked(id);
    }

    // ---------------------------------------------------------------- using a result

    /// The verifier claims the right to decrypt the yes/no. Fails once expired or revoked.
    function open(uint256 id) external {
        Attestation storage a = _att[id];
        if (a.verifier != msg.sender) revert NotAuthorized();
        if (!isValid(id)) revert NotValid();
        a.opened = true;
        FHE.allow(a.result, msg.sender);
        emit Opened(id, msg.sender);
    }

    /// Same, for a verifier contract: it may compute on the encrypted result in this transaction only.
    function consume(uint256 id) external returns (address subject, uint256 policyId, ebool result) {
        Attestation storage a = _att[id];
        if (a.verifier != msg.sender) revert NotAuthorized();
        if (!isValid(id)) revert NotValid();
        FHE.allowTransient(a.result, msg.sender);
        return (a.subject, a.policyId, a.result);
    }

    function isValid(uint256 id) public view returns (bool) {
        Attestation storage a = _att[id];
        return a.status == Status.Issued && block.timestamp < a.expiresAt;
    }

    function attestation(uint256 id) external view returns (Attestation memory) { return _att[id]; }
    function bySubject(address who) external view returns (uint256[] memory) { return _bySubject[who]; }
    function byVerifier(address who) external view returns (uint256[] memory) { return _byVerifier[who]; }

    // ---------------------------------------------------------------- internals

    function _checkPolicy(uint256 id) private view {
        if (id >= _policies.length || !_policies[id].active) revert BadPolicy();
    }

    function _new(address subject, address verifier, uint256 policyId, Status s) private returns (uint256 id) {
        id = ++count;
        Attestation storage a = _att[id];
        (a.subject, a.verifier, a.policyId, a.status) = (subject, verifier, uint32(policyId), s);
        _bySubject[subject].push(id);
        _byVerifier[verifier].push(id);
    }

    function _issue(uint256 id, Attestation storage a, uint48 ttl) private {
        if (ttl < MIN_TTL || ttl > MAX_TTL) revert BadRequest();
        uint48 next = nextIssueAt[a.subject][a.verifier];
        if (block.timestamp < next) revert CoolingDown(next);
        nextIssueAt[a.subject][a.verifier] = uint48(block.timestamp) + COOLDOWN;
        a.status = Status.Issued;
        a.issuedAt = uint48(block.timestamp);
        a.expiresAt = uint48(block.timestamp) + ttl;
        a.result = _keep(_evaluate(a.subject, _policies[a.policyId]), a.subject);
        emit Issued(id, a.subject, a.verifier, a.policyId, a.expiresAt);
    }

    function _evaluate(address user, Policy storage p) private returns (ebool) {
        uint128 t = p.threshold;
        if (p.kind == Kind.MinSavings) return FHE.ge(vault.savingsFor(user), uint64(t));
        if (p.kind == Kind.MaxDebt) return FHE.le(lend.debtFor(user), uint64(t));
        // Collateral in USD: units * price. Both sides stay 128-bit so nothing can wrap.
        uint128 m = CipherMath.ratio(oracle.price(collateralToken), 1e8, false);
        euint128 worth = CipherMath.mulDown128(margin.collateralFor(user), m);
        if (p.kind == Kind.MinCollateral) return FHE.ge(worth, t);
        euint128 debt = FHE.asEuint128(lend.debtFor(user));
        ebool net = FHE.ge(worth, FHE.add(debt, t));
        if (p.kind == Kind.MinNetWorth) return net;
        // Prime: enough net collateral AND debt at most half of collateral.
        return FHE.and(net, FHE.ge(worth, FHE.shl(debt, 1)));
    }
}
