/** Conversational CLI: `node chat.js` — talk to the agent in plain English-ish commands. */
const readline = require("readline");
const { AgentController } = require("./controller");

async function main() {
  const agent = new AgentController();
  console.log("Sentinel chat — type `help` for commands, `quit` to exit.");
  if (agent.cfg.vaultAddress && agent.cfg.ammAddress) {
    try {
      await agent.refresh();
      console.log(await agent.chatCommand("status"));
    } catch (err) {
      console.log(`(chain not reachable yet: ${err.message})`);
    }
  } else {
    console.log("(Set VAULT_ADDRESS and AMM_ADDRESS to connect to the vault.)");
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "sentinel> " });
  rl.prompt();
  rl.on("line", async (line) => {
    const input = line.trim();
    if (input === "quit" || input === "exit") return rl.close();
    try {
      console.log(await agent.chatCommand(input));
    } catch (err) {
      console.log(`Error: ${err.message}`);
    }
    rl.prompt();
  });
  rl.on("close", () => {
    console.log("Goodbye.");
    process.exit(0);
  });
}

main();
