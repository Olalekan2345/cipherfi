// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherDates} from "../libraries/CipherDates.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Pays a list of people in private. The usual pay is stored encrypted once, so a normal payday needs no new numbers.
///
/// Encrypted: each person's usual pay, and what each payment owed and moved. The admin reads all of it. Each person
///            reads only their own.
/// Public:    who runs the payroll, who is on it, the token, the schedule, and when each person was paid.
///
/// Money goes straight from the admin's wallet to each person. This contract never holds any.
contract CipherPayroll is CipherShared {
    uint256 public constant MAX = 16; // people per transaction, well inside Zama's computation limit

    enum Every { Manual, Week, TwoWeeks, Month }
    struct Payroll {
        address admin; address token; Every every;
        bool open;      // once a payday has come, anyone may pay people their usual amount
        uint48 nextAt;  // the next payday, 0 when there is no schedule
        uint48 dueAt;   // when the latest run was due, 0 when it is for the admin only
        uint32 run;     // the latest pay run
    }
    struct Person { bool active; bool listed; uint32 from; euint64 usual; } // from: the first run after they joined
    struct Payment { uint32 run; uint48 at; euint64 due; euint64 paid; }

    uint256 public payrollCount;
    mapping(uint256 => Payroll) private _rolls;
    mapping(uint256 => address[]) private _list;
    mapping(uint256 => mapping(address => Person)) private _people;
    mapping(uint256 => mapping(address => Payment[])) private _payments;
    mapping(address => uint256[]) private _byAdmin;
    mapping(address => uint256[]) private _byPerson;

    event PayrollCreated(uint256 indexed id, address indexed admin);
    event PlanChanged(uint256 indexed id, address indexed admin, Every every, uint48 nextAt, bool open);
    event PersonSet(uint256 indexed id, address indexed person);
    event PersonRemoved(uint256 indexed id, address indexed person);
    event RunStarted(uint256 indexed id, address indexed by, uint32 run);
    event Paid(uint256 indexed id, address indexed person, address indexed admin, uint32 run);

    error TooSoon();

    constructor(address[] memory tokens, CipherPassport p, address pay_) CipherShared(tokens, p, pay_) {}

    // ---------------------------------------------------------------- setup

    /// Creates a payroll, with its first people in the same transaction.
    function create(address token, Every every, uint48 nextAt, bool open, address[] calldata who, externalEuint64[] calldata usual, bytes calldata proof)
        external returns (uint256 id)
    {
        if (!supported[token]) revert BadInput();
        id = ++payrollCount;
        (_rolls[id].admin, _rolls[id].token) = (msg.sender, token);
        _byAdmin[msg.sender].push(id);
        emit PayrollCreated(id, msg.sender);
        setPlan(id, every, nextAt, open);
        if (who.length > 0) setPeople(id, who, usual, proof);
    }

    /// A monthly payday must fall on day 1 to 28, so that every month has it. From here on only the admin can add to
    /// the latest run, so turning `open` on never lets someone collect a payday they were left out of before.
    function setPlan(uint256 id, Every every, uint48 nextAt, bool open) public {
        Payroll storage p = _mine(id);
        if (every == Every.Manual) { if (nextAt != 0 || open) revert BadInput(); }
        else if (nextAt <= block.timestamp || nextAt > block.timestamp + 366 days) revert BadInput();
        else if (every == Every.Month && CipherDates.dayOfMonth(nextAt) > 28) revert BadInput();
        (p.every, p.nextAt, p.open, p.dueAt) = (every, nextAt, open, 0);
        emit PlanChanged(id, msg.sender, every, nextAt, open);
    }

    /// Adds people, or changes what they usually get. Payments already made keep the old amount.
    function setPeople(uint256 id, address[] calldata who, externalEuint64[] calldata usual, bytes calldata proof) public {
        uint32 next = _mine(id).run + 1;
        if (who.length == 0 || who.length > MAX || who.length != usual.length) revert BadInput();
        for (uint256 i; i < who.length; ++i) {
            address w = who[i];
            if (w == address(0) || w == msg.sender || w == address(this)) revert BadInput();
            Person storage x = _people[id][w];
            if (!x.listed) { x.listed = true; _list[id].push(w); _byPerson[w].push(id); }
            if (!x.active) (x.active, x.from) = (true, next);
            x.usual = _show(FHE.fromExternal(usual[i], proof), msg.sender, w);
            emit PersonSet(id, w);
        }
    }

    /// Stops future pay. The person keeps access to what they were paid.
    function remove(uint256 id, address[] calldata who) external {
        _mine(id);
        for (uint256 i; i < who.length; ++i) {
            if (!_people[id][who[i]].active) revert BadInput();
            _people[id][who[i]].active = false;
            emit PersonRemoved(id, who[i]);
        }
    }

    // ---------------------------------------------------------------- paying

    /// Pays up to 16 people their usual amount in pay run `run`. The next number starts a new run, and `payday` says
    /// whether it is the scheduled one. Nobody can be paid twice in a run: for someone who already was, this only
    /// makes up what is missing, which is zero once they have it all.
    /// If the admin's balance can't cover a person, that person gets nothing and can be tried again.
    function pay(uint256 id, uint32 run, bool payday, address[] calldata who) external nonReentrant {
        if (who.length == 0 || who.length > MAX) revert BadInput();
        Payroll storage p = _start(id, run, payday);
        for (uint256 i; i < who.length; ++i) {
            Person storage x = _people[id][who[i]];
            if (!x.active) revert BadInput();
            if (x.from > run && msg.sender != p.admin) revert TooSoon(); // joined after this run began
            _settle(id, p, who[i], run, x.usual);
        }
    }

    /// Like pay(), with an amount for this run only: a bonus, a deduction, or hours worked. Only for people who
    /// weren't paid in this run yet, so an amount can't be changed after the fact.
    function payExact(uint256 id, uint32 run, bool payday, address[] calldata who, externalEuint64[] calldata amounts, bytes calldata proof) external nonReentrant {
        if (who.length == 0 || who.length > MAX || who.length != amounts.length) revert BadInput();
        _mine(id);
        Payroll storage p = _start(id, run, payday);
        for (uint256 i; i < who.length; ++i) {
            if (!_people[id][who[i]].active) revert BadInput();
            if (_paidIn(id, who[i], run)) revert WrongState();
            _settle(id, p, who[i], run, _show(FHE.fromExternal(amounts[i], proof), msg.sender, who[i]));
        }
    }

    // ---------------------------------------------------------------- views

    function payroll(uint256 id) external view returns (Payroll memory) { return _rolls[id]; }
    /// Everyone who was ever added, in order. `person` says who is still active.
    function listOf(uint256 id) external view returns (address[] memory) { return _list[id]; }
    function person(uint256 id, address who) external view returns (Person memory) { return _people[id][who]; }
    function paymentsOf(uint256 id, address who) external view returns (Payment[] memory) { return _payments[id][who]; }
    function payrollsOf(address admin) external view returns (uint256[] memory) { return _byAdmin[admin]; }
    function jobsOf(address who) external view returns (uint256[] memory) { return _byPerson[who]; }

    // ---------------------------------------------------------------- internals

    function _mine(uint256 id) private view returns (Payroll storage p) {
        p = _rolls[id];
        if (p.admin != msg.sender) revert NotAuthorized();
    }

    function _paidIn(uint256 id, address who, uint32 run) private view returns (bool) {
        Payment[] storage h = _payments[id][who];
        return h.length > 0 && h[h.length - 1].run == run;
    }

    /// The admin may start a run at any time, scheduled or extra. Others only take part in a scheduled one, only after
    /// its time has come, and only through pay(), so they can't choose amounts or join a run that wasn't for them.
    function _start(uint256 id, uint32 run, bool payday) private returns (Payroll storage p) {
        p = _rolls[id];
        bool admin = p.admin == msg.sender;
        if (p.admin == address(0) || (!admin && !p.open)) revert NotAuthorized();
        if (run == p.run && run > 0) {
            if (!admin && (p.dueAt == 0 || block.timestamp < p.dueAt)) revert TooSoon();
            return p;
        }
        if (run != p.run + 1) revert WrongState();
        bool scheduled = payday && p.every != Every.Manual;
        if (!admin && (!scheduled || block.timestamp < p.nextAt)) revert TooSoon();
        (p.run, p.dueAt) = (run, scheduled ? p.nextAt : 0);
        if (scheduled) {
            uint256 t = p.nextAt;
            do t += p.every == Every.Month ? CipherDates.daysInMonth(t) * 1 days : p.every == Every.Week ? 7 days : 14 days;
            while (t <= block.timestamp); // missed paydays are skipped, never caught up in a burst
            p.nextAt = uint48(t);
        }
        emit RunStarted(id, msg.sender, run);
    }

    function _settle(uint256 id, Payroll storage p, address who, uint32 run, euint64 amount) private {
        Payment[] storage h = _payments[id][who];
        if (_paidIn(id, who, run)) {
            Payment storage v = h[h.length - 1];
            euint64 more = _pull(IERC7984(p.token), p.admin, who, FHE.sub(v.due, v.paid));
            (v.at, v.paid) = (uint48(block.timestamp), _show(FHE.add(v.paid, more), p.admin, who));
        } else {
            euint64 got = _pull(IERC7984(p.token), p.admin, who, amount);
            h.push(Payment(run, uint48(block.timestamp), amount, _show(got, p.admin, who)));
        }
        emit Paid(id, who, p.admin, run);
    }
}
