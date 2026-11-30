// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/MockToken.sol";
import "../src/MockAMM.sol";
import "../src/SentinelVault.sol";

/// @title Deploy Sentinel on HSK Chain (testnet 133 / mainnet 177)
/// @notice Testnet:  forge script script/Deploy.s.sol --rpc-url https://testnet.hsk.xyz --broadcast
///         Mainnet:  MAINNET_CONFIRM=yes forge script script/Deploy.s.sol --rpc-url https://mainnet.hsk.xyz --broadcast
///         Mainnet deployment costs real HSK (~2 HSK / ~$0.16 at 2026-11-30 gas prices).
///         DO NOT broadcast to mainnet without the owner's explicit approval.
contract Deploy is Script {
    function run() external {
        uint256 chainId = block.chainid;
        bool isMainnet = chainId == 177;
        if (isMainnet) {
            string memory confirm = vm.envOr("MAINNET_CONFIRM", string(""));
            require(
                keccak256(bytes(confirm)) == keccak256(bytes("yes")),
                "mainnet deploy needs MAINNET_CONFIRM=yes"
            );
        }
        require(chainId == 133 || chainId == 177, "only HSK testnet (133) or mainnet (177)");

        address agent = vm.envAddress("AGENT_ADDRESS");
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        vm.startBroadcast(deployerKey);

        MockToken mHSK = new MockToken("Mock HSK", "mHSK", 18);
        MockToken mUSDC = new MockToken("Mock USDC", "mUSDC", 6);
        MockAMM amm = new MockAMM(mHSK, mUSDC);
        SentinelVault vault = new SentinelVault(mUSDC, mHSK, amm, agent);

        // Seed the AMM so the agent has a market to trade: 10,000 mHSK + 10,000 mUSDC.
        mHSK.mint(deployer, 10_000 * 1e18);
        mUSDC.mint(deployer, 10_000 * 1e6);
        mHSK.approve(address(amm), type(uint256).max);
        mUSDC.approve(address(amm), type(uint256).max);
        amm.addLiquidity(10_000 * 1e18, 10_000 * 1e6);

        // Fund the vault with 1,000 mUSDC of operating capital.
        mUSDC.mint(deployer, 1_000 * 1e6);
        mUSDC.approve(address(vault), type(uint256).max);
        vault.deposit(1_000 * 1e6);

        vm.stopBroadcast();

        console.log("chainId:       ", chainId);
        console.log("mHSK:          ", address(mHSK));
        console.log("mUSDC:         ", address(mUSDC));
        console.log("MockAMM:       ", address(amm));
        console.log("SentinelVault: ", address(vault));
        console.log("agent:         ", agent);
    }
}
