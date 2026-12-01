# Sentinel — DoraHacks Submission Pack
HSK Chain Horizon Hackathon · Seoul — Track 1: AI Agent Trading
Deadline: 2026-12-03 13:00 KST (12:00 CST) · Demo Day 2026-12-05 · Winners 2026-12-06
Status: code + demo video ready. Submission itself needs kle (DoraHacks login).

## 1. Project description (paste into the submission form)

**Sentinel — an AI trading agent that cannot blow up its own vault.**

Sentinel watches an on-chain market, scores it with a transparent
multi-factor model (EMA momentum + z-score mean reversion + volatility
regime filter), and trades through a vault whose risk limits are enforced
**on-chain**: max 10% of NAV per trade, max 50% of NAV in one position,
5% daily loss limit, 10% drawdown stop-loss with auto-pause, 60-second
cooldown between trades, 1% max slippage. Only the agent key may trade;
the owner can pause, withdraw, and retune limits at any time. A buggy or
compromised agent can never drain the vault or exceed the user's risk
budget.

A conversational CLI and a zero-dependency HTTP dashboard show positions
and PnL in real time and let the user adjust risk appetite, trade size,
and pause/resume (`status`, `pnl`, `set risk 0.8`, `set size 300`,
`pause`, `resume`).

Recorded demo (local Anvil chain, 2026-11-30, live terminal recording
`demo-video-live.mp4`, 98 s, 1080p): a market mover pushed the price up
~40%; the agent warmed up, detected the trend, and bought 4 times (real
on-chain swaps, tx hashes in `agent/demo/DEMO-LOG-LIVE.md`). The position
cap then correctly blocked further buys at 50% of NAV. Final NAV **+3.79%**
vs day-start. Foundry 17/17 · Node 10/10 (both run live in the same
recorded session). An earlier take of the same scenario
(`agent/demo/DEMO-LOG.md`) landed at +3.53% — identical runs vary by a few
tenths of a percent because Anvil block timestamps track wall-clock time;
the video shows the take documented in `DEMO-LOG-LIVE.md`, numbers matched
line by line.

The vault trades through a generic `ISwapRouter` interface; pointing it at
the real HSKSwap router is a one-line `setRouter()` call. (HSKSwap router
addresses were not publicly verifiable at build time, so the demo trades
through a constant-product MockAMM with a TWAP feed.)

## 2. Links

- GitHub: https://github.com/KLe518314/sentinel-hsk-agent (public, MIT)
- Demo video: `demo-video-live.mp4` in this repo (1080p, 98 s, no audio,
  terminal screen recording of the live local Anvil run, honestly labelled
  "Recorded demo on a local Anvil chain — not mainnet" on screen throughout).
  Upload it to the DoraHacks form — or to YouTube (unlisted) first if the
  form wants a link; the earlier rendered version `demo-video.mp4` is kept
  locally as a backup and is not in the repo.
- Demo log with tx hashes: `agent/demo/DEMO-LOG-LIVE.md` (the recorded
  take, +3.79%); `agent/demo/DEMO-LOG.md` (first take, +3.53%)

## 3. Track requirements → implementation

| Requirement | Where |
|---|---|
| Monitor markets & on-chain data | `agent/controller.js` polls AMM spot + TWAP, vault NAV, positions |
| Identify signals, trade autonomously | `agent/signal.js`, `agent/index.js` |
| Spot arbitrage / spread in real time | TWAP vs spot divergence is a signal input |
| Sustained profitability + strict risk controls & stop-loss | `contracts/src/SentinelVault.sol` (all limits on-chain) |
| Conversational interface: positions & PnL live, adjust size / frequency / risk / assets | `agent/chat.js`, `agent/server.js` dashboard |

## 4. Deployment (mainnet)

- Chain: HSK Chain mainnet, https://mainnet.hsk.xyz, chain id 177.
- Cost (corrected 2026-12-01 by dry run, the old 1.3–1.5 HSK estimate
  was wrong): `forge script` dry run against mainnet = **8,447,526 gas**;
  at the fixed 500 gwei gas price that is **≈ 4.22 HSK ≈ $0.34** at HSK
  ≈ $0.08. Buy **8 HSK (≈ $0.64)** so the deploy has margin after the
  withdrawal fee.
- Deployer wallet (fresh key, generated 2026-12-01): address
  `0x89e3a851a88DD7101a33dFF74f5e318631A4C295`. Private key is in
  `~/.hsk-sentinel/deployer.json` on the VM (600 perms, outside the repo,
  never in chat or git). The same address is used as `AGENT_ADDRESS`.
- Command (deploy only after kle approves the spend):
  `MAINNET_CONFIRM=yes forge script script/Deploy.s.sol --rpc-url https://mainnet.hsk.xyz --broadcast`
  (run from the `contracts/` directory; forge lives in `~/.foundry/bin`,
  add it to PATH first)
- Note the rules: "Teams selected for the demo must deploy their smart
  contracts to HSK Chain Mainnet" and "Winning teams must deploy their
  projects on HSK Chain mainnet to claim a prize." Deployment is not a
  submission-form field, but it is a hard condition for demo selection
  and for claiming any prize.

## 5. Where to buy the HSK for gas (checked 2026-11-30, aggregator data)

HSK ≈ $0.08. To deploy you need ~1.3–1.5 HSK for gas; buy ~5 HSK to
cover gas + withdrawal fee + buffer (≈ $0.40–0.50 total outlay).

| Exchange | Network | Withdrawal fee | Min withdrawal | Notes |
|---|---|---|---|---|
| **MEXC** | **HASHKEY** | **0.2 HSK** | **0.4 HSK** | Cheapest by far; verify the HASHKEY network delivers native HSK on chain 177 before withdrawing |
| MEXC | ERC20 | 3 HSK | 27.6 HSK | Min too high for a 5 HSK buy |
| Gate.io | HSK | 0.604 HSK | ~0.12 HSK | Second-cheapest route |
| Gate.io | ETH | 13.03 HSK | ~0.12 HSK | Absurd fee, avoid |
| KuCoin | HASHKEY | 3 HSK | 6 HSK | Fee eats most of a 5 HSK buy |
| KuCoin | ERC20 | 9 HSK | 18 HSK | Avoid |
| Kraken | ETH | ~5.09 HSK | ~18.1 HSK | Min too high |
| HTX | ERC20 | ~16.57 HSK | 1.8 HSK | Avoid |
| CoinW | — | not published | — | HSK/USDT listed (~$53K 24h vol); fee only visible inside the account |
| LBank | — | not published | — | HSK/USDT listed (~$29K 24h vol); fee only visible inside the account |

Recommendation: **MEXC via the HASHKEY network** (0.2 HSK fee, 0.4 HSK
minimum) — if kle already has a MEXC account. Otherwise Gate.io via the
HSK network (0.604 HSK). Confirm the exact fee/minimum on the withdrawal
page before sending; aggregator numbers move daily. All exchanges need
KYC for fiat; crypto-only withdrawal limits vary.

## 6. Submission checklist

- [x] Code complete, tests green (Foundry 17/17, Node 10/10)
- [x] Demo video recorded LIVE (local Anvil run, terminal recording, 98 s
      1080p, honestly labelled; numbers match the live log line by line)
- [x] Repo public, README + demo log complete
- [ ] **kle: log in to DoraHacks and submit** (project + Git link + video upload)
- [ ] **kle: testnet faucet** (faucet.hsk.xyz needs a Google Captcha in the
      PC browser, 1 HSK/address/24h) — only needed for a testnet run, not
      for submission
- [ ] **kle: buy ~5 HSK** (MEXC HASHKEY network recommended, see §5)
- [ ] **kle: approve ~$0.10–0.12 mainnet deploy** — required for demo
      selection and for claiming any prize
- [ ] Deploy to mainnet + record mainnet contract addresses here
- [ ] Optional: attend Demo Day online (Dec 5) if selected; in-person
      Seoul pitches get priority, online is allowed for non-Korea teams

## 7. Open questions for the organizers (unverified)

- How are prizes paid (USDT on which chain, to what address), and is
  there a KYC/sanctions check for mainland-China winners? The detail
  page does not say; "Individuals and teams from any country may enter."
- Is the demo video uploaded to the form, or linked (YouTube/unlisted)?
  The form will show the field; the video file is ready either way.
