// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CipherShared} from "../core/CipherShared.sol";
import {CipherPassport} from "../passport/CipherPassport.sol";

/// Rock, paper, scissors for two, with the same stake from each, or against the house.
///
/// Encrypted: both moves, who won and what was paid. Only the two players can read them, and only once it is over.
/// Public:    who played whom, when, and the stake.
///
/// On an ordinary chain this game needs each player to promise a move and reveal it later, and a loser can simply not
/// reveal. Here the moves stay encrypted, and the contract finds the winner and pays in the second player's
/// transaction. Nobody can peek, change a move or walk away.
contract CipherDuel is CipherShared {
    uint64 public constant MAX_STAKE = 100e6;
    uint64 public constant HOUSE_MAX = 10e6; // against the house, so that one game can't empty it

    enum Stage { None, Open, Over, Off }
    /// rival: zero while anyone may join. outcome: 0 draw, 1 the starter won, 2 the rival won, 3 someone couldn't
    /// cover the stake and everything went back.
    struct Game {
        address starter; uint48 startedAt; uint48 endedAt;
        address rival; Stage stage;
        address token; uint64 stake;
        euint8 first; euint8 second; euint8 outcome;
        euint64 held; // what really arrived from the starter: the stake, or zero
    }

    uint256 public count;
    mapping(uint256 => Game) private _games;
    mapping(address => uint256[]) private _byUser;
    mapping(address => euint64) private _house;

    event Started(uint256 indexed id, address indexed starter, address indexed rival);
    event Played(uint256 indexed id, address indexed starter, address indexed rival);
    event CalledOff(uint256 indexed id, address indexed starter);
    event HouseFunded(address indexed from, address indexed token);

    constructor(address[] memory tokens, CipherPassport p, address pay) CipherShared(tokens, p, pay) {}

    /// Puts up a stake and a hidden move: 0 rock, 1 paper, 2 scissors. `rival` may be one wallet, or zero for anyone.
    function start(address token, uint64 stake, address rival, externalEuint8 move, bytes calldata proof) external nonReentrant returns (uint256 id) {
        if (rival == msg.sender || rival == address(this) || stake > MAX_STAKE) revert BadInput();
        Game storage g;
        (id, g) = _begin(token, stake, rival, move, proof);
        g.stage = Stage.Open;
        if (rival != address(0)) _byUser[rival].push(id);
        emit Started(id, msg.sender, rival);
    }

    /// Joins with the same stake and a hidden move. The winner is found and paid in this transaction.
    function play(uint256 id, externalEuint8 move, bytes calldata proof) external nonReentrant {
        Game storage g = _games[id];
        if (g.stage != Stage.Open) revert WrongState();
        if (msg.sender == g.starter || (g.rival != address(0) && g.rival != msg.sender)) revert NotAuthorized();
        if (g.rival == address(0)) { g.rival = msg.sender; _byUser[msg.sender].push(id); }
        euint64 held = _pull(IERC7984(g.token), msg.sender, address(this), FHE.asEuint64(g.stake));
        euint64 back = _decide(g, _move(move, proof), held, msg.sender);
        _push(IERC7984(g.token), msg.sender, back);
        emit Played(id, g.starter, msg.sender);
    }

    /// Plays against a move that the encryption network draws at random. Nobody knows it, this contract included.
    function playHouse(address token, uint64 stake, externalEuint8 move, bytes calldata proof) external nonReentrant returns (uint256 id) {
        if (stake > HOUSE_MAX) revert BadInput();
        Game storage g;
        (id, g) = _begin(token, stake, address(this), move, proof);
        euint64 pot = FHE.isInitialized(_house[token]) ? _house[token] : FHE.asEuint64(0);
        euint64 held = FHE.select(FHE.ge(pot, stake), FHE.asEuint64(stake), FHE.asEuint64(0));
        // 65,536 isn't a multiple of 3, so rock comes up 0.002% more often than it should.
        euint64 back = _decide(g, FHE.asEuint8(FHE.rem(FHE.randEuint16(), 3)), held, address(this));
        _house[token] = FHE.allowThis(FHE.add(FHE.sub(pot, held), back));
        emit Played(id, msg.sender, address(this));
    }

    /// The starter takes the stake back while nobody has joined.
    function callOff(uint256 id) external nonReentrant {
        Game storage g = _games[id];
        if (g.starter != msg.sender) revert NotAuthorized();
        if (g.stage != Stage.Open) revert WrongState();
        (g.stage, g.endedAt) = (Stage.Off, uint48(block.timestamp));
        _push(IERC7984(g.token), msg.sender, g.held);
        emit CalledOff(id, msg.sender);
    }

    /// Adds test tokens the house can lose. Nobody can take them out again except by winning.
    function fund(address token, externalEuint64 amount, bytes calldata proof) external nonReentrant {
        if (!supported[token]) revert BadInput();
        euint64 got = _pull(IERC7984(token), msg.sender, address(this), FHE.fromExternal(amount, proof));
        _house[token] = FHE.allowThis(FHE.add(_house[token], got));
        emit HouseFunded(msg.sender, token);
    }

    function game(uint256 id) external view returns (Game memory) { return _games[id]; }
    function gamesOf(address who) external view returns (uint256[] memory) { return _byUser[who]; }
    /// Up to `many` games, newest first, starting with number `from`.
    function gamesFrom(uint256 from, uint256 many) external view returns (Game[] memory out) {
        uint256 size = from > count ? 0 : from < many ? from : many;
        out = new Game[](size);
        for (uint256 i; i < size; ++i) out[i] = _games[from - i];
    }

    // ---------------------------------------------------------------- internals

    function _begin(address token, uint64 stake, address rival, externalEuint8 move, bytes calldata proof) private returns (uint256 id, Game storage g) {
        if (!supported[token] || stake == 0) revert BadInput();
        id = ++count;
        g = _games[id];
        (g.starter, g.startedAt, g.rival, g.token, g.stake) = (msg.sender, uint48(block.timestamp), rival, token, stake);
        g.first = _reveal(_move(move, proof), msg.sender);
        g.held = _show(_pull(IERC7984(token), msg.sender, address(this), FHE.asEuint64(stake)), msg.sender);
        _byUser[msg.sender].push(id);
    }

    /// Any number a client sends becomes one of the three moves, so a wrong one can't break or win a game.
    function _move(externalEuint8 move, bytes calldata proof) private returns (euint8) {
        return FHE.rem(FHE.fromExternal(move, proof), 3);
    }

    /// Finds the winner, pays the starter, and returns what the other side gets. Both may now read everything.
    function _decide(Game storage g, euint8 second, euint64 held, address rival) private returns (euint64 back) {
        (g.stage, g.endedAt) = (Stage.Over, uint48(block.timestamp));
        // (first - second) mod 3 is 0 for a draw, 1 when the first move beats the second, 2 the other way round.
        euint8 winner = FHE.rem(FHE.sub(FHE.add(g.first, uint8(3)), second), 3);
        ebool fair = FHE.and(FHE.eq(g.held, g.stake), FHE.eq(held, g.stake));
        euint8 outcome = FHE.select(fair, winner, FHE.asEuint8(3));
        euint64 pot = FHE.add(g.held, held);
        euint64 toStarter = FHE.select(FHE.eq(outcome, 1), pot, FHE.select(FHE.eq(outcome, 2), FHE.asEuint64(0), g.held));
        back = FHE.sub(pot, toStarter);
        g.second = _reveal(second, g.starter);
        g.outcome = _reveal(outcome, g.starter);
        if (rival != address(this)) { FHE.allow(g.first, rival); FHE.allow(second, rival); FHE.allow(outcome, rival); }
        _push(IERC7984(g.token), g.starter, toStarter);
    }

    function _reveal(euint8 v, address who) private returns (euint8) {
        FHE.allowThis(v);
        FHE.allow(v, anchor);
        return FHE.allow(v, who);
    }
}
