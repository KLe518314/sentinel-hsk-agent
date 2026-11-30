/** Trading loop: `node index.js [--once]` — polls the AMM, scores, trades. */
const { AgentController } = require("./controller");

const once = process.argv.includes("--once");

async function main() {
  const agent = new AgentController();
  console.log(
    `Sentinel agent starting — rpc=${agent.cfg.rpcUrl} chain=${agent.cfg.chainId} dryRun=${agent.cfg.dryRun}`
  );
  if (!agent.cfg.vaultAddress || !agent.cfg.ammAddress) {
    console.error("Set VAULT_ADDRESS and AMM_ADDRESS (see README / .env.example).");
    process.exit(1);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (;;) {
    try {
      const tick = await agent.tick();
      const s = tick.signal;
      console.log(
        `[${tick.at}] price=${tick.price} action=${s.action} score=${s.score.toFixed(3)} — ${s.reason}` +
          (tick.executed
            ? ` | ${JSON.stringify(tick.executed)}`
            : "")
      );
    } catch (err) {
      console.error(`[${new Date().toISOString()}] tick failed: ${err.message}`);
    }
    if (once) break;
    await sleep(agent.cfg.pollMs);
  }
}

main();
