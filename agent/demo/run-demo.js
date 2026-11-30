/**
 * run-demo.js — end-to-end demo on a local Anvil chain (chain id 133).
 *
 * 1. Reads the forge-script broadcast output for contract addresses.
 * 2. Sets the vault cooldown to 0 (demo only) so consecutive ticks can trade.
 * 3. A "market mover" buys mHSK on the AMM every few ticks to create an uptrend.
 * 4. Runs the agent for N ticks and prints every decision + the final vault state.
 * 5. Exercises the conversational interface (status / pnl) as a smoke test.
 *
 * Usage (from contracts/ first):
 *   anvil --chain-id 133 --port 8546 &
 *   PRIVATE_KEY=<anvil key 0> AGENT_ADDRESS=<anvil addr 1> forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8546 --broadcast --start-fresh
 *   node ../agent/demo/run-demo.js
 */
const { ethers } = require("ethers");
const { AgentController } = require("../controller");
const fs = require("fs");
const path = require("path");

const ANVIL_KEY_0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ANVIL_KEY_1 = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const AMM_ABI = [
  "function swap(address tokenIn, uint256 amountIn, uint256 minAmountOut) returns (uint256)",
  "function getAmountOut(address tokenIn, uint256 amountIn) view returns (uint256)",
  "function price() view returns (uint256)",
];
const ERC20_ABI = ["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"];

async function main() {
  const broadcast = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../contracts/broadcast/Deploy.s.sol/133/run-latest.json"), "utf8")
  );
  const addrs = {};
  for (const tx of broadcast.transactions || []) {
    if (tx.contractName) addrs[tx.contractName] = tx.contractAddress;
  }
  console.log("Deployed:", addrs);

  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8546");
  const deployer = new ethers.Wallet(ANVIL_KEY_0, provider);
  const amm = new ethers.Contract(addrs.MockAMM, AMM_ABI, deployer);
  // MockToken was deployed twice (mHSK then mUSDC); find mUSDC by creation order: second MockToken tx.
  const tokenTxs = (broadcast.transactions || []).filter((t) => t.contractName === "MockToken");
  const mUsdcAddr = tokenTxs[1].contractAddress;
  const mUsdc = new ethers.Contract(mUsdcAddr, ERC20_ABI, deployer);

  // Demo only: cooldown 0 so ticks can trade back-to-back.
  // (Explicit nonces + gas limits: ethers' automatic estimation against a
  // fast-mining local chain occasionally reuses a stale nonce.)
  const vault = new ethers.Contract(addrs.SentinelVault, ["function setLimits(uint256,uint256,uint256,uint256,uint256,uint256)"], deployer);
  let nonce = await deployer.getNonce();
  await (await vault.setLimits(1000, 5000, 500, 1000, 0, 100, { nonce: nonce++, gasLimit: 200000 })).wait();
  await (await mUsdc.approve(addrs.MockAMM, ethers.MaxUint256, { nonce: nonce++, gasLimit: 100000 })).wait();
  // Fund the mover: the deployer spent all its mUSDC seeding the pool + vault.
  // MockToken.mint is open (test token), so mint fresh mover capital.
  const minter = new ethers.Contract(mUsdcAddr, [...ERC20_ABI, "function mint(address,uint256)"], deployer);
  await (await minter.mint(deployer.address, 5000n * 10n ** 6n, { nonce: nonce++, gasLimit: 100000 })).wait();

  process.env.AGENT_PRIVATE_KEY = ANVIL_KEY_1;
  // NB: controller.js reads RPC/addresses from env at require time, so pass
  // the config explicitly instead of relying on env vars set after require.
  const agent = new AgentController({
    rpcUrl: "http://127.0.0.1:8546",
    chainId: 133,
    vaultAddress: addrs.SentinelVault,
    ammAddress: addrs.MockAMM,
    dryRun: false,
  });
  console.log(`Agent live (dryRun=${agent.cfg.dryRun}), signer=${agent.signer.address}`);

  const TICKS = 30;
  // Demo pacing only (wall-clock): pause between ticks so viewers can read
  // each decision. NOTE: this pause CAN shift which ticks trade — Anvil
  // block timestamps track wall-clock time, so the 1-second cooldown edge
  // lands differently run to run (identical runs have produced final NAV
  // +2.99% / +3.53% / +3.79%). The scenario, the 4-trade / 30-decision
  // shape and the position-cap block are stable; only the exact trade
  // ticks and final NAV vary by a few tenths of a percent.
  const TICK_DELAY_MS = Number(process.env.TICK_DELAY_MS || 0);
  let moverNonce = await deployer.getNonce();
  for (let i = 0; i < TICKS; i++) {
    // Market mover: buy mHSK with 150 mUSDC every 3rd tick -> rising price.
    if (i % 3 === 0) {
      try {
        const out = await amm.getAmountOut(mUsdcAddr, 150n * 10n ** 6n);
        await (
          await amm.swap(mUsdcAddr, 150n * 10n ** 6n, (out * 99n) / 100n, {
            nonce: moverNonce++,
            gasLimit: 300000,
          })
        ).wait();
      } catch (e) {
        // One retry with a fresh nonce lookup, then move on.
        try {
          moverNonce = await deployer.getNonce();
          const out = await amm.getAmountOut(mUsdcAddr, 150n * 10n ** 6n);
          await (
            await amm.swap(mUsdcAddr, 150n * 10n ** 6n, (out * 99n) / 100n, {
              nonce: moverNonce++,
              gasLimit: 300000,
            })
          ).wait();
        } catch (e2) {
          console.log(`mover failed: ${e2.message.slice(0, 120)}`);
        }
      }
    }
    try {
      const tick = await agent.tick();
      console.log(
        `tick ${String(i).padStart(2)} price=${tick.price.toFixed(4)} ${tick.signal.action} ` +
          `score=${tick.signal.score.toFixed(3)} (${tick.signal.reason})` +
          (tick.executed ? ` | ${JSON.stringify(tick.executed)}` : "")
      );
    } catch (e) {
      console.log(`tick ${i} failed: ${e.message.slice(0, 160)}`);
    }
    // Advance chain time so cooldowns / TWAP move.
    await provider.send("evm_increaseTime", [15]);
    await provider.send("evm_mine", []);
    if (TICK_DELAY_MS) await new Promise((r) => setTimeout(r, TICK_DELAY_MS));
  }

  console.log("\n--- conversational interface ---");
  console.log(await agent.chatCommand("status"));
  console.log(await agent.chatCommand("pnl"));
  console.log(await agent.chatCommand("set risk 0.8"));
  console.log("decisions:", agent.history.length, "| live trades:", agent.trades.length);
  const vaultView = new ethers.Contract(
    addrs.SentinelVault,
    ["function nav() view returns (uint256)", "function assetValue() view returns (uint256)", "function paused() view returns (bool)"],
    provider
  );
  console.log("final NAV (base atomic):", (await vaultView.nav()).toString());
  console.log("final asset value:", (await vaultView.assetValue()).toString());
  console.log("paused:", await vaultView.paused());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
