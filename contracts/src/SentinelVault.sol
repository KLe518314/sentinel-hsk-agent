// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./MockToken.sol";
import "./MockAMM.sol";

/// @title SentinelVault — risk-gated vault for the Sentinel AI trading agent.
/// @notice The vault holds mUSDC (base) and mHSK (asset). Only the authorized agent
///         (an off-chain bot key) may execute trades, and every trade must pass the
///         on-chain risk limits below. The owner (user) can pause, withdraw and tune
///         limits at any time. Limits are enforced on-chain so a compromised or
///         buggy agent cannot drain the vault or blow past the user's risk budget.
///
///         Risk limits (all in basis points unless noted):
///         - maxTradeBps:      max size of one trade, as % of vault NAV
///         - maxPositionBps:   max value held in the asset, as % of NAV
///         - dailyLossLimitBps: max NAV loss vs. the start of the (UTC) day
///         - stopLossBps:      max drawdown vs. the high-water mark -> auto-pause
///         - cooldownSeconds:  minimum seconds between trades
///         - maxSlippageBps:   max slippage the vault accepts on a swap
contract SentinelVault {
    MockToken public immutable base; // mUSDC
    MockToken public immutable asset; // mHSK
    ISwapRouter public router; // AMM (MockAMM on testnet; HSKSwap router on mainnet)

    address public owner;
    address public agent;
    bool public paused;

    uint256 public maxTradeBps = 1000; // 10% of NAV per trade
    uint256 public maxPositionBps = 5000; // 50% of NAV in asset
    uint256 public dailyLossLimitBps = 500; // 5% daily loss limit
    uint256 public stopLossBps = 1000; // 10% drawdown from high-water mark
    uint256 public cooldownSeconds = 60;
    uint256 public maxSlippageBps = 100; // 1%

    uint256 public lastTradeAt;
    uint256 public highWaterMark; // in base units (mUSDC value)
    uint256 public dayStartNav;
    uint256 public dayStartTimestamp; // start of current UTC day

    event TradeExecuted(address indexed agent, bool buy, uint256 amountIn, uint256 amountOut, uint256 navAfter);
    event Deposit(address indexed from, uint256 amount);
    event Withdraw(address indexed to, uint256 amount);
    event Paused(address indexed by, string reason);
    event Unpaused(address indexed by);
    event LimitsUpdated();
    event AgentUpdated(address indexed agent);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyAgent() {
        require(msg.sender == agent, "not agent");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    constructor(MockToken _base, MockToken _asset, ISwapRouter _router, address _agent) {
        base = _base;
        asset = _asset;
        router = _router;
        owner = msg.sender;
        agent = _agent;
        dayStartTimestamp = block.timestamp / 1 days * 1 days;
    }

    // --- user functions ---

    function deposit(uint256 amount) external whenNotPaused {
        require(base.transferFrom(msg.sender, address(this), amount), "deposit failed");
        _rollDayIfNeeded();
        if (highWaterMark == 0) highWaterMark = nav();
        if (dayStartNav == 0) dayStartNav = nav();
        emit Deposit(msg.sender, amount);
    }

    function withdraw(uint256 amount) external onlyOwner {
        require(base.transfer(msg.sender, amount), "withdraw failed");
        emit Withdraw(msg.sender, amount);
    }

    function withdrawAsset(uint256 amount) external onlyOwner {
        require(asset.transfer(msg.sender, amount), "withdraw failed");
        emit Withdraw(msg.sender, amount);
    }

    // --- agent trading ---

    /// @param buy true = spend base to buy asset; false = sell asset for base.
    function executeTrade(bool buy, uint256 amountIn, uint256 minAmountOut) external onlyAgent whenNotPaused returns (uint256 amountOut) {
        require(lastTradeAt == 0 || block.timestamp >= lastTradeAt + cooldownSeconds, "cooldown");
        _rollDayIfNeeded();

        uint256 navBefore = nav();
        require(navBefore > 0, "empty vault");

        // 1. Single-trade size limit (measured in base value).
        uint256 tradeValue = buy ? amountIn : _assetValue(amountIn);
        require(tradeValue * 10000 <= navBefore * maxTradeBps, "trade too large");

        // 2. Daily loss limit: stop trading once the day's loss budget is spent.
        if (navBefore < dayStartNav) {
            uint256 dayLoss = dayStartNav - navBefore;
            require(dayLoss * 10000 < dayStartNav * dailyLossLimitBps, "daily loss limit");
        }

        // 3. Position limit (checked after a buy).
        if (buy) {
            uint256 positionAfter = _assetValue(asset.balanceOf(address(this))) + _assetValue(_expectedAssetOut(amountIn));
            require(positionAfter * 10000 <= navBefore * maxPositionBps, "position too large");
        }

        // 4. Slippage guard: the vault never accepts a fill worse than
        //    maxSlippageBps below the quote. A minAmountOut of 0 means "use the
        //    vault's own floor" instead of "accept anything".
        address tokenIn = buy ? address(base) : address(asset);
        uint256 quoted = router.getAmountOut(tokenIn, amountIn);
        require(minAmountOut <= quoted, "minOut above quote");
        uint256 floorOut = (quoted * (10000 - maxSlippageBps)) / 10000;
        uint256 effectiveMin = minAmountOut == 0 ? floorOut : minAmountOut;
        require(effectiveMin >= floorOut, "slippage too high");

        // Execute.
        if (buy) {
            require(base.approve(address(router), amountIn), "approve failed");
            amountOut = router.swap(tokenIn, amountIn, effectiveMin);
        } else {
            require(asset.approve(address(router), amountIn), "approve failed");
            amountOut = router.swap(tokenIn, amountIn, effectiveMin);
        }
        lastTradeAt = block.timestamp;

        // 5. Stop-loss: drawdown vs. high-water mark auto-pauses the vault.
        uint256 navAfter = nav();
        if (navAfter > highWaterMark) highWaterMark = navAfter;
        if (highWaterMark > 0 && navAfter < highWaterMark) {
            uint256 drawdown = highWaterMark - navAfter;
            if (drawdown * 10000 >= highWaterMark * stopLossBps) {
                paused = true;
                emit Paused(address(this), "stop-loss triggered");
            }
        }
        emit TradeExecuted(msg.sender, buy, amountIn, amountOut, navAfter);
    }

    // --- views ---

    /// @dev NAV in base units: base balance + asset balance valued at AMM spot price.
    function nav() public view returns (uint256) {
        return base.balanceOf(address(this)) + _assetValue(asset.balanceOf(address(this)));
    }

    function assetValue() external view returns (uint256) {
        return _assetValue(asset.balanceOf(address(this)));
    }

    function _assetValue(uint256 assetAmount) internal view returns (uint256) {
        if (assetAmount == 0) return 0;
        uint256 p = router.price(); // base per asset, 1e18-scaled
        return (assetAmount * p) / 1e18;
    }

    function _expectedAssetOut(uint256 baseIn) internal view returns (uint256) {
        return router.getAmountOut(address(base), baseIn);
    }

    function _rollDayIfNeeded() internal {
        uint256 today = block.timestamp / 1 days * 1 days;
        if (today != dayStartTimestamp) {
            dayStartTimestamp = today;
            dayStartNav = nav();
        }
    }

    // --- admin ---

    function setAgent(address _agent) external onlyOwner {
        agent = _agent;
        emit AgentUpdated(_agent);
    }

    function setRouter(ISwapRouter _router) external onlyOwner {
        router = _router;
    }

    function setLimits(
        uint256 _maxTradeBps,
        uint256 _maxPositionBps,
        uint256 _dailyLossLimitBps,
        uint256 _stopLossBps,
        uint256 _cooldownSeconds,
        uint256 _maxSlippageBps
    ) external onlyOwner {
        require(_maxTradeBps <= 10000 && _maxPositionBps <= 10000, "bps out of range");
        require(_dailyLossLimitBps <= 10000 && _stopLossBps <= 10000, "bps out of range");
        require(_maxSlippageBps < 10000, "bps out of range");
        maxTradeBps = _maxTradeBps;
        maxPositionBps = _maxPositionBps;
        dailyLossLimitBps = _dailyLossLimitBps;
        stopLossBps = _stopLossBps;
        cooldownSeconds = _cooldownSeconds;
        maxSlippageBps = _maxSlippageBps;
        emit LimitsUpdated();
    }

    function pause(string calldata reason) external onlyOwner {
        paused = true;
        emit Paused(msg.sender, reason);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }

    /// @dev Resets the high-water mark after the user reviews a drawdown (owner only).
    function resetHighWaterMark() external onlyOwner {
        highWaterMark = nav();
    }
}
