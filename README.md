# Sentinel — AI Risk-Gated Trading Agent on HSK Chain

Submission to the **HSK Chain Horizon Hackathon · Seoul** (DoraHacks),
**Track 1: AI Agent Trading**. Built 2026-11-30, during the hackathon window.

> An AI trading agent that watches an on-chain market, scores it with a
> transparent multi-factor model, and trades through a vault whose risk
> limits are enforced **on-chain** — so a buggy or compromised agent can
> never drain the vault or blow past the user's risk budget.

## What it does (track requirements → implementation)

| Hackathon requirement | Where it lives |
|---|---|
| Monitor markets & on-chain data | `agent/controller.js` polls AMM spot price + TWAP, vault NAV, positions |
| Identify signals, trade autonomously | `agent/signal.js` — EMA momentum + z-score mean reversion + volatility regime filter; `agent/index.js` trading loop |
| Spot arbitrage / spread opportunities in real time | AMM TWAP vs spot divergence is an explicit signal input (`twap()`); the agent compares the two every tick |
| Sustained profitability with strict risk controls & stop-loss | `contracts/src/SentinelVault.sol` — max trade size, max position, daily loss limit, drawdown stop-loss with auto-pause, cooldown, slippage guard (all on-chain) |
| Conversational interface: positions & PnL in real time, adjust size / frequency / risk / assets | `agent/chat.js` (`status`, `pnl`, `set risk 0.8`, `set size 300`, `pause`, `resume`) and `agent/server.js` dashboard at `http://localhost:3000` |

## Architecture

```
                ┌─────────────────────────────┐
                │  SentinelVault (Solidity)   │  holds mUSDC + mHSK
                │  - onlyAgent may trade      │  enforces limits on-chain
                │  - auto-pause on stop-loss  │
                └──────┬──────────────┬───────┘
                       │ swap         │ price / TWAP
                ┌──────▼──────┐  ┌────▼────────┐
                │  MockAMM    │  │  Agent (Node.js + ethers v6)
                │  constant-  │  │  signal → risk check → trade
                │  product +  │  │  chat CLI + HTTP dashboard
                │  TWAP feed  │  └─────────────┘
                └─────────────┘
```

The AMM is a stand-in for HSKSwap: the HSKSwap router addresses were not
publicly verifiable at build time, so the vault trades through a generic
`ISwapRouter` interface (`swap` / `getAmountOut` / `price`). Pointing the
vault at the real HSKSwap router is a one-line `setRouter()` call.

The "AI" is a transparent statistical model, not a black-box LLM — every
decision is explainable factor by factor (see `agent/signal.js`):
momentum (fast vs slow EMA), mean reversion (price z-score vs rolling
mean, gated off while a real trend is running), and a volatility regime
filter that stands the agent down in a storm.

## Verified results (this repo, 2026-11-30)

- **Foundry tests: 17/17 pass** — `cd contracts && forge test`
  (trade-size limit, position limit, cooldown, slippage guard, access
  control, pause/resume, stop-loss auto-pause, AMM math, TWAP).
- **Node tests: 10/10 pass** — `cd agent && npm test`
  (uptrend→BUY, downtrend→SELL, flat→HOLD, volatility→HOLD,
  spike→fade, risk-check matrix).
- **End-to-end demo on a local Anvil chain (id 133): 4 live trades.**
  A market mover pushed the price up ~40%; the agent warmed up, detected
  the trend and bought 4 times (tx hashes in `agent/demo/DEMO-LOG-LIVE.md`),
  then the position limit correctly blocked further buys at 50% of NAV.
  Final NAV **+3.79%** vs day-start. Live terminal recording:
  `demo-video-live.mp4` (98 s, 1080p — the actual session, not a render).
  The first run (`agent/demo/DEMO-LOG.md`) landed at +3.53%; identical runs
  vary by a few tenths of a percent because Anvil block timestamps track
  wall-clock time — see the variance note in `DEMO-LOG-LIVE.md`.

## Quickstart

```bash
# Contracts
cd contracts
forge install foundry-rs/forge-std   # if lib/ is empty
forge test

# Agent
cd ../agent
npm install
npm test

# Run against a local chain
anvil --chain-id 133 --port 8546
# in contracts/: deploy (deployer = anvil account 0, agent = account 1)
PRIVATE_KEY=<anvil key 0> AGENT_ADDRESS=<anvil addr 1> \
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8546 --broadcast
# in agent/: live loop (DRY_RUN=1 for paper mode)
RPC_URL=http://127.0.0.1:8546 VAULT_ADDRESS=<vault> AMM_ADDRESS=<amm> \
  AGENT_PRIVATE_KEY=<anvil key 1> DRY_RUN=0 npm start
# talk to it
RPC_URL=http://127.0.0.1:8546 VAULT_ADDRESS=<vault> AMM_ADDRESS=<amm> node chat.js
# or open the dashboard
PORT=3000 node server.js
```

See `agent/demo/run-demo.js` for the scripted demo (market mover + 30
agent ticks + chat smoke test).

## Deploying to HSK Chain

| Network | Chain ID | RPC | Status |
|---|---|---|---|
| Testnet | 133 | https://testnet.hsk.xyz | **Not yet deployed — the testnet faucet (faucet.hsk.xyz) requires a Google Captcha in the browser.** Deploy command is ready: `forge script script/Deploy.s.sol --rpc-url https://testnet.hsk.xyz --broadcast` with `PRIVATE_KEY` + `AGENT_ADDRESS` set. Faucet gives 1 testnet HSK per address per 24h. |
| Mainnet | 177 | https://mainnet.hsk.xyz | **NOT deployed — deliberate stop. See cost note below.** |

## Mainnet deployment cost (measured live 2026-11-30)

- HSK mainnet gas price: **500 gwei** flat (base fee, priority ~0).
  HSK price ~**$0.08**. L1 data fee negligible at current ETH fees.
- Full suite (vault + AMM + 2 mock tokens): ~2.5–3M gas ≈ **1.3–1.5 HSK
  ≈ $0.10–0.12**, plus ~0.5 HSK buffer for smoke-test transactions.
- **Budget ~2 HSK (≈ $0.16); recommend holding $1–5 of HSK.**
- The real friction is *acquiring* mainnet HSK: it trades on
  Gate/MEXC/KuCoin/CoinW/LBank; CEX withdrawal fees/minimums to HSK Chain
  were not verified (needs a logged-in account). Alternative: buy HSK
  ERC-20 on Ethereum and bridge — more expensive in ETH gas.
- **Mainnet deployment is intentionally NOT done in this submission.**
  Per the hackathon rules, a mainnet deployment is required to be selected
  for the Demo Day and to claim a prize — so this is a known, priced,
  one-command step (`MAINNET_CONFIRM=yes forge script ... --rpc-url
  https://mainnet.hsk.xyz --broadcast`) awaiting the owner's go-ahead to
  spend ~$0.16.

## Project layout

```
contracts/               Foundry project
  src/MockToken.sol      ERC20 test tokens (mHSK / mUSDC)
  src/MockAMM.sol        Constant-product AMM + TWAP, ISwapRouter interface
  src/SentinelVault.sol  Risk-gated vault (the core contract)
  test/Sentinel.t.sol    17 tests
  script/Deploy.s.sol    Testnet/mainnet deploy (mainnet needs MAINNET_CONFIRM=yes)
agent/                   Node.js + ethers v6, zero LLM dependency
  signal.js              Multi-factor signal model (pure, tested)
  risk.js                Off-chain pre-trade checks mirroring the vault
  controller.js          Chain state + decide + execute + chat commands
  index.js               Trading loop
  chat.js                Conversational CLI
  server.js              HTTP dashboard (no dependencies)
  test/agent.test.js     10 tests
  demo/run-demo.js       Scripted end-to-end demo
  demo/DEMO-LOG.md       Demo transcript with real tx hashes
```

## Hackathon

- Event: HSK Chain Horizon Hackathon · Seoul — https://dorahacks.io/hackathon/hskchainseoul/detail
- Track: 1 — AI Agent Trading. Prize pool 12,000 USDT (6,000 per track;
  3,000 / 2,000 / 1,000). Submission deadline Dec 3, 2026 13:00 KST.
- License: MIT. Original work, built during the hackathon window.
