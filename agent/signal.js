/**
 * signal.js — multi-factor signal model for Sentinel.
 *
 * The "AI" in Sentinel is a transparent statistical model, not a black-box LLM:
 * every decision can be explained factor by factor. It combines:
 *   1. Momentum — fast EMA vs slow EMA (trend following).
 *   2. Mean reversion — z-score of price vs its rolling mean (fade extremes).
 *   3. Volatility regime filter — if realised volatility is above maxVol, the
 *      agent stands down (HOLD) instead of trading noise.
 *
 * All functions are pure (no I/O) so they are unit-testable.
 */

function ema(values, period) {
  if (!values.length) return null;
  const k = 2 / (period + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

function sma(values, period) {
  const w = values.slice(-period);
  return w.reduce((a, b) => a + b, 0) / w.length;
}

function std(values, period) {
  const w = values.slice(-period);
  const m = w.reduce((a, b) => a + b, 0) / w.length;
  const variance = w.reduce((a, b) => a + (b - m) * (b - m), 0) / w.length;
  return Math.sqrt(variance);
}

function logReturns(values) {
  const out = [];
  for (let i = 1; i < values.length; i++) out.push(Math.log(values[i] / values[i - 1]));
  return out;
}

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

/**
 * Score the market from a price history (oldest -> newest, one price per tick).
 * Returns { score (-1..1), action, factors, reason }.
 */
function scoreSignal(prices, cfg = {}) {
  const {
    fastPeriod = 5,
    slowPeriod = 20,
    zPeriod = 20,
    momentumWeight = 0.6,
    reversionWeight = 0.4,
    buyThreshold = 0.15,
    sellThreshold = 0.15,
    maxVol = 0.05, // 5% std of log returns -> stand down
  } = cfg;

  if (prices.length < slowPeriod + 1) {
    return { score: 0, action: "HOLD", factors: {}, reason: "warming up: need more price history" };
  }

  const price = prices[prices.length - 1];
  const fast = ema(prices, fastPeriod);
  const slow = ema(prices, slowPeriod);
  const mean = sma(prices, zPeriod);
  const sd = std(prices, zPeriod);
  const rets = logReturns(prices.slice(-zPeriod));
  const vol = std(rets, rets.length);

  const momentumRaw = clamp((fast - slow) / slow, -1, 1);
  // Scale the EMA gap: a 5% gap is a full-strength trend signal.
  const momentumScale = 0.05;
  const momentum = clamp(momentumRaw / momentumScale, -1, 1);
  const z = sd === 0 ? 0 : (price - mean) / sd;
  const meanReversion = clamp(-z / 2, -1, 1); // fade extremes, half-weight the z-score

  // Volatility regime filter: never trade a storm (factors still reported).
  if (vol > maxVol) {
    return {
      score: 0,
      action: "HOLD",
      factors: { momentum, meanReversion, z, volatility: vol },
      reason: `volatility ${vol.toFixed(4)} above limit ${maxVol} — standing down`,
    };
  }
  // Regime gate: in a real trend the z-score is positive BY CONSTRUCTION
  // (price sits above its own mean), so fading it would fight the trend.
  // Mean reversion only applies when the trend is weak.
  const trendGate = clamp(Math.abs(momentumRaw) / momentumScale, 0, 1);
  const score = clamp(
    momentumWeight * momentum + reversionWeight * meanReversion * (1 - trendGate),
    -1,
    1
  );

  let action = "HOLD";
  let reason = `score ${score.toFixed(3)} inside deadband`;
  if (score > buyThreshold) {
    action = "BUY";
    reason = `score ${score.toFixed(3)} > buy threshold ${buyThreshold}`;
  } else if (score < -sellThreshold) {
    action = "SELL";
    reason = `score ${score.toFixed(3)} < sell threshold ${-sellThreshold}`;
  }

  return {
    score,
    action,
    factors: { momentum, meanReversion, z, volatility: vol, fastEma: fast, slowEma: slow },
    reason,
  };
}

/**
 * Position size for a trade, in basis points of NAV.
 * Scales with signal conviction and the user's risk appetite (0..1).
 */
function sizeBps(score, cfg = {}) {
  const { baseSizeBps = 500, riskAppetite = 0.5, maxSizeBps = 1000 } = cfg;
  const conviction = Math.min(1, Math.abs(score) * 2); // |score| 0.5 -> full conviction
  return Math.min(maxSizeBps, Math.round(baseSizeBps * (1 + conviction) * riskAppetite * 2));
}

module.exports = { ema, sma, std, logReturns, scoreSignal, sizeBps };
