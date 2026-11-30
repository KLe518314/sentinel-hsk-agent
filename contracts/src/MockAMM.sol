// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./MockToken.sol";

/// @title MockAMM — constant-product AMM (mHSK / mUSDC) with a TWAP price feed.
/// @notice Stand-in for HSKSwap on HSK Chain testnet. The HSKSwap router addresses
///         were not publicly verifiable at build time, so Sentinel trades against this
///         AMM on testnet and the vault is written against a generic swap interface
///         (ISwapRouter) so HSKSwap can be plugged in by changing one address.
interface ISwapRouter {
    function swap(address tokenIn, uint256 amountIn, uint256 minAmountOut) external returns (uint256 amountOut);
    function getAmountOut(address tokenIn, uint256 amountIn) external view returns (uint256 amountOut);
    /// @dev Spot price of tokenA in tokenB, 1e18-scaled. Any DEX adapter must expose it.
    function price() external view returns (uint256);
}

contract MockAMM is ISwapRouter {
    MockToken public immutable tokenA; // mHSK (asset)
    MockToken public immutable tokenB; // mUSDC (base, 6 decimals in tests but generic here)

    uint256 public reserveA;
    uint256 public reserveB;

    // TWAP observation: cumulative price (tokenB per tokenA, 1e18-scaled) x time.
    uint256 public priceCumulativeLast;
    uint256 public lastUpdated;
    uint256 public constant FEE_BPS = 30; // 0.30%

    event Swap(address indexed trader, address indexed tokenIn, uint256 amountIn, uint256 amountOut);
    event LiquidityAdded(address indexed provider, uint256 amountA, uint256 amountB);
    event Sync(uint256 reserveA, uint256 reserveB);

    constructor(MockToken _tokenA, MockToken _tokenB) {
        tokenA = _tokenA;
        tokenB = _tokenB;
        lastUpdated = block.timestamp;
        deployedAt = block.timestamp;
    }

    uint256 public immutable deployedAt;

    /// @dev Price of 1 tokenA in tokenB, scaled by 1e18.
    function price() public view returns (uint256) {
        require(reserveA > 0 && reserveB > 0, "no liquidity");
        return (reserveB * 1e18) / reserveA;
    }

    function addLiquidity(uint256 amountA, uint256 amountB) external {
        require(tokenA.transferFrom(msg.sender, address(this), amountA), "transfer A failed");
        require(tokenB.transferFrom(msg.sender, address(this), amountB), "transfer B failed");
        _updateCumulative();
        reserveA += amountA;
        reserveB += amountB;
        emit LiquidityAdded(msg.sender, amountA, amountB);
        emit Sync(reserveA, reserveB);
    }

    function getAmountOut(address tokenIn, uint256 amountIn) public view returns (uint256 amountOut) {
        require(amountIn > 0, "zero input");
        require(reserveA > 0 && reserveB > 0, "no liquidity");
        uint256 amountInWithFee = amountIn * (10000 - FEE_BPS);
        if (tokenIn == address(tokenA)) {
            uint256 numerator = amountInWithFee * reserveB;
            uint256 denominator = reserveA * 10000 + amountInWithFee;
            amountOut = numerator / denominator;
        } else if (tokenIn == address(tokenB)) {
            uint256 numerator = amountInWithFee * reserveA;
            uint256 denominator = reserveB * 10000 + amountInWithFee;
            amountOut = numerator / denominator;
        } else {
            revert("unknown token");
        }
    }

    function swap(address tokenIn, uint256 amountIn, uint256 minAmountOut) external returns (uint256 amountOut) {
        amountOut = getAmountOut(tokenIn, amountIn);
        require(amountOut >= minAmountOut, "slippage");
        _updateCumulative();
        if (tokenIn == address(tokenA)) {
            require(tokenA.transferFrom(msg.sender, address(this), amountIn), "transfer A failed");
            reserveA += amountIn;
            reserveB -= amountOut;
            require(tokenB.transfer(msg.sender, amountOut), "payout failed");
        } else if (tokenIn == address(tokenB)) {
            require(tokenB.transferFrom(msg.sender, address(this), amountIn), "transfer B failed");
            reserveB += amountIn;
            reserveA -= amountOut;
            require(tokenA.transfer(msg.sender, amountOut), "payout failed");
        } else {
            revert("unknown token");
        }
        emit Swap(msg.sender, tokenIn, amountIn, amountOut);
        emit Sync(reserveA, reserveB);
    }

    /// @dev TWAP of tokenA in tokenB (1e18-scaled) since deployment.
    function twap() external view returns (uint256) {
        uint256 elapsed = block.timestamp - lastUpdated;
        uint256 cumulative = priceCumulativeLast + (reserveA > 0 && reserveB > 0 ? price() * elapsed : 0);
        uint256 totalTime = block.timestamp - deployedAt;
        if (totalTime == 0) return price();
        return cumulative / totalTime;
    }

    // --- internals ---

    function _updateCumulative() internal {
        uint256 elapsed = block.timestamp - lastUpdated;
        if (elapsed > 0 && reserveA > 0 && reserveB > 0) {
            priceCumulativeLast += price() * elapsed;
        }
        lastUpdated = block.timestamp;
    }
}
