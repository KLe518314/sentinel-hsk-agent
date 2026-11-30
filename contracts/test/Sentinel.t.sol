// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/MockToken.sol";
import "../src/MockAMM.sol";
import "../src/SentinelVault.sol";

contract SentinelTest is Test {
    MockToken mHSK;
    MockToken mUSDC;
    MockAMM amm;
    SentinelVault vault;

    address owner = address(0xA11CE);
    address agent = address(0xA6E17);
    address stranger = address(0xBAD);

    uint256 constant ONE = 1e18;

    function setUp() public {
        vm.startPrank(owner);
        mHSK = new MockToken("Mock HSK", "mHSK", 18);
        mUSDC = new MockToken("Mock USDC", "mUSDC", 6);
        amm = new MockAMM(mHSK, mUSDC);

        // Seed AMM: 10,000 mHSK + 10,000 mUSDC (price = 1.0, 6-decimals base).
        mHSK.mint(owner, 100_000 * ONE);
        mUSDC.mint(owner, 100_000 * 1e6);
        mHSK.approve(address(amm), type(uint256).max);
        mUSDC.approve(address(amm), type(uint256).max);
        amm.addLiquidity(10_000 * ONE, 10_000 * 1e6);

        vault = new SentinelVault(mUSDC, mHSK, amm, agent);

        // Fund vault with 1,000 mUSDC.
        mUSDC.approve(address(vault), type(uint256).max);
        vault.deposit(1_000 * 1e6);
        vm.stopPrank();
    }

    // --- happy path ---

    function testDepositAndNav() public view {
        assertEq(vault.nav(), 1_000 * 1e6);
        assertEq(mUSDC.balanceOf(address(vault)), 1_000 * 1e6);
    }

    function testAgentCanBuy() public {
        vm.prank(agent);
        uint256 out = vault.executeTrade(true, 100 * 1e6, 0);
        assertGt(out, 0);
        assertGt(mHSK.balanceOf(address(vault)), 0);
        assertEq(mUSDC.balanceOf(address(vault)), 900 * 1e6);
    }

    function testAgentCanBuyThenSell() public {
        vm.startPrank(agent);
        uint256 bought = vault.executeTrade(true, 50 * 1e6, 0);
        vm.warp(block.timestamp + 61);
        uint256 sold = vault.executeTrade(false, bought, 0);
        vm.stopPrank();
        assertGt(sold, 0);
        assertEq(mHSK.balanceOf(address(vault)), 0);
    }

    function testAmmPriceMovesAfterBuy() public {
        uint256 p0 = amm.price();
        vm.prank(agent);
        vault.executeTrade(true, 100 * 1e6, 0);
        assertGt(amm.price(), p0); // buying asset pushes its price up
    }

    // --- access control ---

    function testStrangerCannotTrade() public {
        vm.prank(stranger);
        vm.expectRevert("not agent");
        vault.executeTrade(true, 10 * 1e6, 0);
    }

    function testOwnerCannotTradeAsAgent() public {
        vm.prank(owner);
        vm.expectRevert("not agent");
        vault.executeTrade(true, 10 * 1e6, 0);
    }

    function testOnlyOwnerSetsLimits() public {
        vm.prank(stranger);
        vm.expectRevert("not owner");
        vault.setLimits(100, 100, 100, 100, 0, 100);
    }

    // --- risk limits ---

    function testOversizedTradeReverts() public {
        // maxTradeBps = 1000 (10% of 1,000 = 100 mUSDC). 101 mUSDC must revert.
        vm.prank(agent);
        vm.expectRevert("trade too large");
        vault.executeTrade(true, 101 * 1e6, 0);
    }

    function testMaxTradeExactlyAllowed() public {
        vm.prank(agent);
        vault.executeTrade(true, 100 * 1e6, 0); // exactly 10% -> allowed
    }

    function testCooldownEnforced() public {
        vm.startPrank(agent);
        vault.executeTrade(true, 10 * 1e6, 0);
        vm.expectRevert("cooldown");
        vault.executeTrade(true, 10 * 1e6, 0);
        vm.warp(block.timestamp + 60);
        vault.executeTrade(true, 10 * 1e6, 0); // cooldown elapsed -> ok
        vm.stopPrank();
    }

    function testPositionLimitBlocksBigBuys() public {
        // Tighten position limit to 5% of NAV, then a 10% buy must revert.
        vm.prank(owner);
        vault.setLimits(1000, 500, 500, 1000, 0, 100);
        vm.prank(agent);
        vm.expectRevert("position too large");
        vault.executeTrade(true, 100 * 1e6, 0);
    }

    function testSlippageGuardRejectsBadMinOut() public {
        // Quote for 100 mUSDC is ~98.7 mHSK; demanding 99% of quote is within 1%,
        // demanding more than the quote must revert.
        uint256 quoted = amm.getAmountOut(address(mUSDC), 100 * 1e6);
        vm.prank(agent);
        vm.expectRevert("minOut above quote");
        vault.executeTrade(true, 100 * 1e6, quoted + 1);
    }

    function testPauseBlocksTradingAndOwnerCanResume() public {
        vm.prank(owner);
        vault.pause("manual review");
        vm.prank(agent);
        vm.expectRevert("paused");
        vault.executeTrade(true, 10 * 1e6, 0);
        vm.prank(owner);
        vault.unpause();
        vm.prank(agent);
        vault.executeTrade(true, 10 * 1e6, 0);
    }

    function testStopLossAutoPauses() public {
        // stopLossBps = 300 (3%): the engineered ~4% drawdown below must trip it.
        // (The vault is 90% cash, so a 10% stop-loss would need a near-total
        // price collapse; 3% keeps the test focused on the mechanism.)
        vm.prank(owner);
        vault.setLimits(1000, 5000, 500, 300, 0, 100);
        // Owner dumps 5,000 mHSK into the AMM -> price craters.
        vm.startPrank(owner);
        mHSK.approve(address(amm), type(uint256).max);
        amm.swap(address(mHSK), 5_000 * ONE, 0);
        vm.stopPrank();
        // Vault buys the asset, then the owner dumps again.
        vm.prank(agent);
        vault.executeTrade(true, 100 * 1e6, 0);
        vm.startPrank(owner);
        amm.swap(address(mHSK), 4_000 * ONE, 0);
        vm.stopPrank();
        // Read the balance BEFORE pranking (a view call consumes vm.prank).
        uint256 vaultAsset = mHSK.balanceOf(address(vault));
        vm.prank(agent);
        vault.executeTrade(false, vaultAsset, 0);
        assertTrue(vault.paused(), "vault should auto-pause on stop-loss");
    }

    function testOwnerCanWithdraw() public {
        vm.prank(owner);
        vault.withdraw(100 * 1e6);
        assertEq(mUSDC.balanceOf(address(vault)), 900 * 1e6);
    }

    // --- AMM unit checks ---

    function testAmmQuoteMatchesConstantProduct() public view {
        uint256 out = amm.getAmountOut(address(mUSDC), 100 * 1e6);
        // 0.3% fee: inWithFee = 100e6 * 9970 / 10000; out = inWithFee * 10000e18 / (10000e18*10000 + inWithFee)
        assertGt(out, 98 * ONE);
        assertLt(out, 100 * ONE);
    }

    function testAmmTwapTracksPrice() public {
        uint256 p0 = amm.twap();
        assertGt(p0, 0);
        vm.warp(block.timestamp + 3600);
        uint256 p1 = amm.twap();
        // No trades: TWAP == spot.
        assertEq(p1, amm.price());
    }
}
