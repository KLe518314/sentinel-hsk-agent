# Demo log — LIVE recorded take (2026-11-30)

This is the transcript of the run recorded for `demo-video-live.mp4`
(1920x1080, 98 s, terminal screen recording of the live session — not a
render of this log). Same scenario as `DEMO-LOG.md`: fresh local Anvil
chain (id 133), `forge script` deploy, `node demo/run-demo.js` (30 ticks,
market mover buys 150 mUSDC of mHSK every 3rd tick), `TICK_DELAY_MS=2000`
pacing so viewers can read each tick.

## Result (this take)

- **Final NAV 1,037,897,359 base (+3.79% vs day-start 1,000,000,000)**
- **4 live trades** (ticks 20, 21, 22, 23), **30 decisions**
- Position cap (50% of NAV) correctly blocked further buys at ticks 24–29
- No cooldown block fired in this take; the cap did the blocking
- Foundry 17/17 · Node 10/10 (run live in the same session, on screen)

Deployed addresses (deterministic on a fresh Anvil):
mHSK 0x5FbDB2315678afecb367f032d93F642f64180aa3,
mUSDC 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512,
MockAMM 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0,
SentinelVault 0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9.

Trade tx hashes (this take):
0x7ea4e95caf12775503c8519787091df7a4c0ce4d71c7b750e27027d4b8de9fc9,
0x1cbf93eacf6b6b584f67ee16e97d12d8ba3f9b8ba72d6a8a1b52047b89168d77,
0x131bbb9bbd6326602f7408351c04af460bbe20766f420e5ffe2dcf2f2097528c,
0xffb934102ccb7f41231c327359447ef15502bd9b45e6e5cbd0ba3fe007d8a1b2.

## Run-to-run variance (honest note)

The demo is deterministic in shape but not tick-for-tick: Anvil block
timestamps track wall-clock time, so the 1-second cooldown edge lands
differently on each run. Identical runs of the same script have produced
final NAV **+2.99% / +3.53% / +3.79%**, always with 4 trades and 30
decisions. The +3.53% figure in the original `DEMO-LOG.md` is one genuine
take; this file documents the take that is actually in the video. Nothing
here is copied from the older log — every number below is from this run.

## Full output (this take)

Deployed: {
  MockToken: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512',
  MockAMM: '0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0',
  SentinelVault: '0xcf7ed3acca5a467e9e704c703e8d87f634fb0fc9'
}
Agent live (dryRun=false), signer=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
tick  0 price=1.0302 HOLD score=0.000 (warming up: need more price history)
tick  1 price=1.0302 HOLD score=0.000 (warming up: need more price history)
tick  2 price=1.0302 HOLD score=0.000 (warming up: need more price history)
tick  3 price=1.0608 HOLD score=0.000 (warming up: need more price history)
tick  4 price=1.0608 HOLD score=0.000 (warming up: need more price history)
tick  5 price=1.0608 HOLD score=0.000 (warming up: need more price history)
tick  6 price=1.0919 HOLD score=0.000 (warming up: need more price history)
tick  7 price=1.0919 HOLD score=0.000 (warming up: need more price history)
tick  8 price=1.0919 HOLD score=0.000 (warming up: need more price history)
tick  9 price=1.1234 HOLD score=0.000 (warming up: need more price history)
tick 10 price=1.1234 HOLD score=0.000 (warming up: need more price history)
tick 11 price=1.1234 HOLD score=0.000 (warming up: need more price history)
tick 12 price=1.1554 HOLD score=0.000 (warming up: need more price history)
tick 13 price=1.1554 HOLD score=0.000 (warming up: need more price history)
tick 14 price=1.1554 HOLD score=0.000 (warming up: need more price history)
tick 15 price=1.1878 HOLD score=0.000 (warming up: need more price history)
tick 16 price=1.1878 HOLD score=0.000 (warming up: need more price history)
tick 17 price=1.1878 HOLD score=0.000 (warming up: need more price history)
tick 18 price=1.2207 HOLD score=0.000 (warming up: need more price history)
tick 19 price=1.2207 HOLD score=0.000 (warming up: need more price history)
tick 20 price=1.2207 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100000000","tradeBps":1000,"txHash":"0x7ea4e95caf12775503c8519787091df7a4c0ce4d71c7b750e27027d4b8de9fc9"}
tick 21 price=1.2764 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100332313","tradeBps":1000,"txHash":"0x1cbf93eacf6b6b584f67ee16e97d12d8ba3f9b8ba72d6a8a1b52047b89168d77"}
tick 22 price=1.2992 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100575044","tradeBps":1000,"txHash":"0x131bbb9bbd6326602f7408351c04af460bbe20766f420e5ffe2dcf2f2097528c"}
tick 23 price=1.3222 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100997997","tradeBps":1000,"txHash":"0xffb934102ccb7f41231c327359447ef15502bd9b45e6e5cbd0ba3fe007d8a1b2"}
tick 24 price=1.3804 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 531492902 exceeds maxPositionBps 5000 of NAV 1026897771"}
tick 25 price=1.3804 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 531492902 exceeds maxPositionBps 5000 of NAV 1026897771"}
tick 26 price=1.3804 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 531492902 exceeds maxPositionBps 5000 of NAV 1026897771"}
tick 27 price=1.4158 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 543592448 exceeds maxPositionBps 5000 of NAV 1037897359"}
tick 28 price=1.4158 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 543592448 exceeds maxPositionBps 5000 of NAV 1037897359"}
tick 29 price=1.4158 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 543592448 exceeds maxPositionBps 5000 of NAV 1037897359"}

--- conversational interface ---
NAV 1037897359 base | asset value 439802713 | price 1.415818 | TWAP 1.19028
paused: false | decisions: 30 | trades: 4 | dry-run: false
PnL today: +37897359 base (3.79%) — NAV 1037897359 vs day-start 1000000000
Risk appetite set to 0.8
decisions: 30 | live trades: 4
final NAV (base atomic): 1037897359
final asset value: 439802713
paused: false
