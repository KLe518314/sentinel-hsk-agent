const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreSignal, sizeBps, ema, sma, std } = require("../signal");
const { preTradeCheck } = require("../risk");

const flat = (n, v) => Array(n).fill(v);
const rising = (n, start = 100, step = 1) => Array.from({ length: n }, (_, i) => start + i * step);
const falling = (n, start = 100, step = 1) => Array.from({ length: n }, (_, i) => start - i * step);

test("warming up: too little history -> HOLD", () => {
  const r = scoreSignal([100, 101, 102]);
  assert.equal(r.action, "HOLD");
  assert.match(r.reason, /warming up/);
});

test("flat market -> HOLD inside deadband", () => {
  const r = scoreSignal(flat(30, 100));
  assert.equal(r.action, "HOLD");
  assert.equal(r.score, 0);
});

test("steady uptrend -> BUY", () => {
  const r = scoreSignal(rising(30, 100, 0.5));
  assert.equal(r.action, "BUY");
  assert.ok(r.score > 0.15);
  assert.ok(r.factors.momentum > 0);
});

test("steady downtrend -> SELL", () => {
  const r = scoreSignal(falling(30, 100, 0.5));
  assert.equal(r.action, "SELL");
  assert.ok(r.score < -0.15);
});

test("extreme volatility -> HOLD (regime filter)", () => {
  const wild = [100];
  for (let i = 1; i < 30; i++) wild.push(wild[i - 1] * (i % 2 ? 1.2 : 0.8));
  const r = scoreSignal(wild);
  assert.equal(r.action, "HOLD");
  assert.match(r.reason, /volatility/);
});

test("mean reversion fades a spike: price far above mean leans SELL", () => {
  const prices = [...flat(25, 100), 130]; // sudden spike above the mean
  const r = scoreSignal(prices);
  assert.ok(r.factors.z > 2, `expected z > 2, got ${r.factors.z}`);
  assert.ok(r.factors.meanReversion < 0);
});

test("ema/sma/std agree on flat series", () => {
  assert.equal(ema(flat(10, 5), 3), 5);
  assert.equal(sma(flat(10, 5), 4), 5);
  assert.equal(std(flat(10, 5), 4), 0);
});

test("sizeBps scales with conviction and risk appetite, capped", () => {
  assert.equal(sizeBps(0, { baseSizeBps: 500, riskAppetite: 0.5 }), 500);
  assert.equal(sizeBps(1, { baseSizeBps: 500, riskAppetite: 1, maxSizeBps: 1000 }), 1000);
  assert.ok(sizeBps(0.5, { baseSizeBps: 500, riskAppetite: 0.5 }) > 500);
});

test("risk: happy path passes", () => {
  const limits = { maxTradeBps: 1000, maxPositionBps: 5000, dailyLossLimitBps: 500, cooldownSeconds: 60 };
  const r = preTradeCheck(
    { paused: false, nav: 100000, tradeValue: 5000, positionAfter: 20000, dayStartNav: 100000, lastTradeAt: 0, now: 1000 },
    limits
  );
  assert.equal(r.ok, true);
});

test("risk: paused vault, oversized trade, cooldown, daily loss all block", () => {
  const limits = { maxTradeBps: 1000, maxPositionBps: 5000, dailyLossLimitBps: 500, cooldownSeconds: 60 };
  const base = { paused: false, nav: 100000, tradeValue: 5000, positionAfter: 20000, dayStartNav: 100000, lastTradeAt: 0, now: 1000 };
  assert.equal(preTradeCheck({ ...base, paused: true }, limits).ok, false);
  assert.equal(preTradeCheck({ ...base, tradeValue: 20000 }, limits).ok, false);
  assert.equal(preTradeCheck({ ...base, positionAfter: 90000 }, limits).ok, false);
  assert.equal(preTradeCheck({ ...base, lastTradeAt: 990, now: 1000 }, limits).ok, false);
  assert.equal(preTradeCheck({ ...base, nav: 90000, dayStartNav: 100000 }, limits).ok, false); // 10% day loss
});
