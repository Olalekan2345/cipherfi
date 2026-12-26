// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import "./Base.sol";

interface IPublicMint { function mint(address, uint256) external; }

/// The full stack on a fork of REAL BNB testnet: Zama's cUSDCMock, USDCMock, the Chainlink feed and host contracts.
/// Decryption uses the library's cleartext code. This is not evidence of live KMS decryption.
/// BSC_FORK=true BNB_SMART_CHAIN_TESTNET_RPC_URL=... forge test --mc BscForkTest
contract BscForkTest is Base {
    address constant CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address constant USDC = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    address constant BNB_USD = 0x2514895c72f50D8bd4B4F9b1110F0D6bD2c97526;

    function setUp() public override {
        if (!vm.envOr("BSC_FORK", false)) { vm.skip(true); return; }
        fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        (alice, aliceKey) = makeAddrAndKey("cf-alice");
        (bob, bobKey) = makeAddrAndKey("cf-bob");
        wUSDC = CipherWrapper(CUSDC);
        usdc = MockUSDC(USDC);
        euint64 ts = wUSDC.confidentialTotalSupply(); // computed before the fork: state the wrapper's own invariant
        if (!hasPlaintext(ts)) forkUnknown(ts, uint64(usdc.balanceOf(CUSDC)));
        s = _deployAll(USDC, IERC7984(CUSDC), IAggregatorV3(BNB_USD), 6 hours);
        _onboard(alice); _onboard(bob);
    }
    function test_fork_flagship() public {
        _supply(bob, 4_000e6);
        _deposit(alice, 4e6);
        _borrow(alice, 200e6);
        assertEq(_usd(alice), 5_200e6);
        vm.prank(alice); uint256 id = s.passport.issue(bob, 0, 1 hours);
        vm.prank(bob); s.passport.open(id);
        assertTrue(decrypt(s.passport.attestation(id).result, address(s.passport), bobKey));
        _repay(alice, MAX);
        assertEq(_debt(alice), 0);
    }
}
