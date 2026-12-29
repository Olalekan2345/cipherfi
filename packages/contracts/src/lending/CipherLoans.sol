// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Loans between two people who know each other. The money leaves only if the borrower's Passport answers yes.
///
/// Encrypted: how much is lent, how much must come back, how much came back, and whether the answer was yes.
/// Public:    lender, borrower, token, question, dates, and that a repayment happened.
///
/// There is no collateral. The contract records a debt and carries repayments; it cannot force one.
contract CipherLoans is CipherShared {
    uint32 public constant MIN_TERM = 1 hours;
    uint32 public constant MAX_TERM = 365 days;

    enum State { None, Offered, Answered, Closed }
    struct Loan {
        address lender; address borrower; address token;
        uint32 policyId; uint32 term; uint48 createdAt; uint48 dueAt; State state;
        euint64 principal; // offered while Offered, really lent once Answered
        euint64 owed; euint64 paid;
    }

    uint256 public count;
    mapping(uint256 => Loan) private _loans;
    mapping(address => uint256[]) private _byUser;

    event Offered(uint256 indexed id, address indexed lender, address indexed borrower);
    event Answered(uint256 indexed id, uint48 dueAt);
    event Repayment(uint256 indexed id);
    event Closed(uint256 indexed id, address by);

    constructor(address[] memory tokens, CipherPassport p, address pay) CipherShared(tokens, p, pay) {}

    /// The money waits here, so the borrower knows it exists before agreeing to anything.
    function offer(
        address borrower, address token, uint32 policyId, uint32 term,
        externalEuint64 principal, externalEuint64 owed, bytes calldata proof
    ) external nonReentrant returns (uint256 id) {
        if (borrower == address(0) || borrower == msg.sender || !supported[token]) revert BadInput();
        if (term < MIN_TERM || term > MAX_TERM) revert BadInput();
        id = ++count;
        Loan storage l = _loans[id];
        (l.lender, l.borrower, l.token) = (msg.sender, borrower, token);
        (l.policyId, l.term, l.createdAt, l.state) = (policyId, term, uint48(block.timestamp), State.Offered);
        euint64 back = FHE.fromExternal(owed, proof);
        l.principal = _show(_pull(IERC7984(token), msg.sender, address(this), FHE.fromExternal(principal, proof)), msg.sender, borrower);
        // An empty offer owes nothing, so nobody can be charged for money that never arrived.
        l.owed = _show(FHE.select(FHE.gt(l.principal, 0), back, FHE.asEuint64(0)), msg.sender, borrower);
        _byUser[msg.sender].push(id);
        _byUser[borrower].push(id);
        emit Offered(id, msg.sender, borrower);
    }

    /// The borrower agrees and brings a fresh Passport answer. On a "no" the money goes straight back to the
    /// lender and nothing is owed. Both can see which happened; nobody else can.
    function accept(uint256 id, uint256 attestationId) external nonReentrant {
        Loan storage l = _loans[id];
        if (l.borrower != msg.sender) revert NotAuthorized();
        if (l.state != State.Offered) revert WrongState();
        ebool yes = _answer(attestationId, l.policyId);
        l.state = State.Answered;
        l.dueAt = uint48(block.timestamp) + l.term;
        euint64 zero = FHE.asEuint64(0);
        euint64 lent = FHE.select(yes, l.principal, zero);
        euint64 rest = FHE.sub(l.principal, lent);
        l.principal = _show(lent, l.lender, msg.sender);
        l.owed = _show(FHE.select(yes, l.owed, zero), l.lender, msg.sender);
        l.paid = _show(zero, l.lender, msg.sender);
        _push(IERC7984(l.token), msg.sender, lent);
        _push(IERC7984(l.token), l.lender, rest);
        emit Answered(id, l.dueAt);
    }

    /// Before the borrower agrees, either side can end it. The money returns to the lender.
    function close(uint256 id) external nonReentrant {
        Loan storage l = _loans[id];
        if (msg.sender != l.lender && msg.sender != l.borrower) revert NotAuthorized();
        if (l.state != State.Offered) revert WrongState();
        l.state = State.Closed;
        _push(IERC7984(l.token), l.lender, l.principal);
        emit Closed(id, msg.sender);
    }

    /// Pays part or all of what is left, straight to the lender. Asking to pay more than is left pays exactly that.
    function repay(uint256 id, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        Loan storage l = _loans[id];
        if (l.borrower != msg.sender) revert NotAuthorized();
        if (l.state != State.Answered) revert WrongState();
        euint64 due = FHE.min(FHE.fromExternal(amount, proof), FHE.sub(l.owed, l.paid));
        l.paid = _show(FHE.add(l.paid, _pull(IERC7984(l.token), msg.sender, l.lender, due)), l.lender, msg.sender);
        emit Repayment(id);
    }

    function loan(uint256 id) external view returns (Loan memory) { return _loans[id]; }
    function loansOf(address u) external view returns (uint256[] memory) { return _byUser[u]; }
}
