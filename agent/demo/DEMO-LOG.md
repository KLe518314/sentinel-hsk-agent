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
tick 20 price=1.2207 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100000000","tradeBps":1000,"txHash":"0x25a4a12e9c0114a2f9e4f26e746d71f8ace787b96d9f0988e843c93a881a3c48"}
tick 21 price=1.2764 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100332313","tradeBps":1000,"txHash":"0x1cbf93eacf6b6b584f67ee16e97d12d8ba3f9b8ba72d6a8a1b52047b89168d77"}
tick 22 price=1.2992 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"cooldown: 1s remaining"}
tick 23 price=1.2992 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"100575044","tradeBps":1000,"txHash":"0x208c0b1f92bb6896166cda36389ad4ce0b79ddb3e2b2050f56e174545050b802"}
tick 24 price=1.3568 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"buy":true,"amountIn":"101813004","tradeBps":1000,"txHash":"0x4af2c648f7a95ffeccfb7a3b316431e32274ba9084840475d9e92a363185bd7a"}
tick 25 price=1.3806 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 529454074 exceeds maxPositionBps 5000 of NAV 1024303376; cooldown: 1s remaining"}
tick 26 price=1.3806 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 529454074 exceeds maxPositionBps 5000 of NAV 1024303376; cooldown: 1s remaining"}
tick 27 price=1.4160 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 541502765 exceeds maxPositionBps 5000 of NAV 1035256731"}
tick 28 price=1.4160 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 541502765 exceeds maxPositionBps 5000 of NAV 1035256731"}
tick 29 price=1.4160 BUY score=0.600 (score 0.600 > buy threshold 0.15) | {"skipped":"position 541502765 exceeds maxPositionBps 5000 of NAV 1035256731"}

--- conversational interface ---
NAV 1035256731 base | asset value 437977092 | price 1.416012 | TWAP 1.18949
paused: false | decisions: 30 | trades: 4 | dry-run: false
PnL today: +35256731 base (3.53%) — NAV 1035256731 vs day-start 1000000000
Risk appetite set to 0.8
decisions: 30 | live trades: 4
final NAV (base atomic): 1035256731
final asset value: 437977092
paused: false

---
## How this log was produced (2026-11-30, local Anvil chain id 133)
- `anvil --chain-id 133 --port 8546`
- `PRIVATE_KEY=<anvil key 0> AGENT_ADDRESS=<anvil addr 1> forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8546 --broadcast --start-fresh`
- `node demo/run-demo.js` (30 ticks; a market mover buys 150 mUSDC of mHSK every 3rd tick)
- Deployed addresses in this run: mHSK 0x5FbDB2315678afecb367f032d93F642f64180aa3, mUSDC 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512, MockAMM 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0, SentinelVault 0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9
- Trade tx hashes: 0x25a4a12e9c0114a2f9e4f26e746d71f8ace787b96d9f0988e843c93a881a3c48, 0x1cbf93eacf6b6b584f67ee16e97d12d8ba3f9b8ba72d6a8a1b52047b89168d77, 0x208c0b1f92bb6896166cda36389ad4ce0b79ddb3e2b2050f56e174545050b802, 0x4af2c648f7a95ffeccfb7a3b316431e32274ba9084840475d9e92a363185bd7a
