// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherBase} from "../core/CipherBase.sol";
import {CipherMath} from "../libraries/CipherMath.sol";

/// Invoices, batch payments and escrow with encrypted amounts. Names and times are public.
contract CipherPay is CipherBase {
    uint256 public constant MAX_BATCH = 8;

    struct Invoice {
        address payee; address payer; address token;
        uint48 createdAt; uint48 dueAt; bool cancelled; bool attempted;
        bytes32 memoHash; // hash only: the memo itself travels off-chain
        euint64 amount; euint64 paid; ebool settled;
    }

    enum EscrowState { None, Funded, Released, Refunded }
    struct Escrow {
        address payer; address payee; address arbiter; address token;
        uint48 expiresAt; EscrowState state;
        euint64 amount;
    }

    mapping(address => bool) public supported;
    uint256 public invoiceCount;
    uint256 public escrowCount;
    mapping(uint256 => Invoice) private _inv;
    mapping(uint256 => Escrow) private _esc;
    mapping(address => uint256[]) private _userInvoices;
    mapping(address => uint256[]) private _userEscrows;

    event InvoiceCreated(uint256 indexed id, address indexed payee, address indexed payer);
    event InvoicePayment(uint256 indexed id);
    event InvoiceCancelled(uint256 indexed id);
    event ProofGranted(uint256 indexed id, address indexed viewer, ebool result, uint64 atLeast);
    event BatchPaid(address indexed from, uint256 recipients);
    event EscrowCreated(uint256 indexed id, address indexed payer, address indexed payee);
    event EscrowSettled(uint256 indexed id, EscrowState state);

    error BadInput();
    error WrongState();

    constructor(address[] memory tokens) {
        for (uint256 i; i < tokens.length; ++i) supported[tokens[i]] = true;
    }

    // ---------------------------------------------------------------- invoices

    function createInvoice(address payer, address token, uint48 dueAt, bytes32 memoHash, externalEuint64 amount, bytes calldata proof)
        external returns (uint256 id)
    {
        if (payer == address(0) || payer == msg.sender || !supported[token]) revert BadInput();
        id = ++invoiceCount;
        Invoice storage v = _inv[id];
        v.payee = msg.sender;
        v.payer = payer;
        v.token = token;
        v.createdAt = uint48(block.timestamp);
        v.dueAt = dueAt;
        v.memoHash = memoHash;
        v.amount = _keep(FHE.fromExternal(amount, proof), msg.sender);
        FHE.allow(v.amount, payer);
        _userInvoices[msg.sender].push(id);
        _userInvoices[payer].push(id);
        emit InvoiceCreated(id, msg.sender, payer);
    }

    /// Pays exactly what is outstanding, payer to payee directly. If the balance is too low nothing moves
    /// and it can be tried again. Paying a settled invoice moves zero, so it can never be paid twice.
    function payInvoice(uint256 id) external nonReentrant {
        Invoice storage v = _inv[id];
        if (v.payer != msg.sender) revert NotAuthorized();
        if (v.cancelled) revert WrongState();
        euint64 got = _pull(IERC7984(v.token), msg.sender, v.payee, FHE.sub(v.amount, v.paid));
        v.paid = _keep(FHE.add(v.paid, got), v.payee);
        FHE.allow(v.paid, msg.sender);
        v.settled = _keep(FHE.eq(v.paid, v.amount), v.payee);
        FHE.allow(v.settled, msg.sender);
        v.attempted = true;
        emit InvoicePayment(id);
    }

    function cancelInvoice(uint256 id) external {
        Invoice storage v = _inv[id];
        if (v.payee != msg.sender) revert NotAuthorized();
        if (v.cancelled) revert WrongState();
        v.cancelled = true;
        emit InvoiceCancelled(id);
    }

    /// Proof of payment. `atLeast` 0 shares "paid in full: yes/no"; otherwise "paid at least X: yes/no".
    /// Only the payer or payee can grant it. The viewer learns the answer, never the amount.
    function grantProof(uint256 id, address viewer, uint64 atLeast) external returns (ebool r) {
        Invoice storage v = _inv[id];
        if (msg.sender != v.payer && msg.sender != v.payee) revert NotAuthorized();
        if (!v.attempted) revert WrongState();
        r = atLeast == 0 ? v.settled : FHE.ge(v.paid, atLeast);
        _keep(r, msg.sender);
        FHE.allow(r, viewer);
        emit ProofGranted(id, viewer, r, atLeast);
    }

    function invoice(uint256 id) external view returns (Invoice memory) { return _inv[id]; }
    function invoicesOf(address u) external view returns (uint256[] memory) { return _userInvoices[u]; }

    // ---------------------------------------------------------------- batch

    /// One transaction, up to 8 recipients, each with its own encrypted amount.
    function batchPay(address token, address[] calldata to, externalEuint64[] calldata amounts, bytes calldata proof) external nonReentrant {
        if (!supported[token] || to.length == 0 || to.length > MAX_BATCH || to.length != amounts.length) revert BadInput();
        for (uint256 i; i < to.length; ++i) _pull(IERC7984(token), msg.sender, to[i], FHE.fromExternal(amounts[i], proof));
        emit BatchPaid(msg.sender, to.length);
    }

    // ---------------------------------------------------------------- escrow

    function createEscrow(address payee, address arbiter, address token, uint48 expiresAt, externalEuint64 amount, bytes calldata proof)
        external nonReentrant returns (uint256 id)
    {
        if (payee == address(0) || payee == msg.sender || arbiter == msg.sender || arbiter == payee || !supported[token]) revert BadInput();
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + 365 days) revert BadInput();
        id = ++escrowCount;
        Escrow storage e = _esc[id];
        e.payer = msg.sender;
        e.payee = payee;
        e.arbiter = arbiter;
        e.token = token;
        e.expiresAt = expiresAt;
        e.state = EscrowState.Funded;
        // What really arrived. The payee can decrypt it and see a funding failure as zero.
        e.amount = _keep(_pull(IERC7984(token), msg.sender, address(this), FHE.fromExternal(amount, proof)), msg.sender);
        FHE.allow(e.amount, payee);
        _userEscrows[msg.sender].push(id);
        _userEscrows[payee].push(id);
        if (arbiter != address(0)) _userEscrows[arbiter].push(id);
        emit EscrowCreated(id, msg.sender, payee);
    }

    /// Payer or arbiter sends the money to the payee.
    function release(uint256 id) external nonReentrant {
        Escrow storage e = _esc[id];
        if (msg.sender != e.payer && (e.arbiter == address(0) || msg.sender != e.arbiter)) revert NotAuthorized();
        _settle(id, e, e.payee, EscrowState.Released);
    }

    /// Payee or arbiter any time; the payer only after expiry.
    function refund(uint256 id) external nonReentrant {
        Escrow storage e = _esc[id];
        bool late = msg.sender == e.payer && block.timestamp >= e.expiresAt;
        if (!late && msg.sender != e.payee && (e.arbiter == address(0) || msg.sender != e.arbiter)) revert NotAuthorized();
        _settle(id, e, e.payer, EscrowState.Refunded);
    }

    function _settle(uint256 id, Escrow storage e, address to, EscrowState s) private {
        if (e.state != EscrowState.Funded) revert WrongState();
        e.state = s;
        _push(IERC7984(e.token), to, e.amount);
        emit EscrowSettled(id, s);
    }

    function escrow(uint256 id) external view returns (Escrow memory) { return _esc[id]; }
    function escrowsOf(address u) external view returns (uint256[] memory) { return _userEscrows[u]; }
}
