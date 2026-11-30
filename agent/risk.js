/**
 * risk.js — off-chain pre-trade checks.
 *
 * Mirrors the SentinelVault's on-chain limits so the agent never wastes gas on
 * a trade the vault would reject. The vault remains the final authority:
 * these checks are a courtesy filter, not a replacement.
 */

/**
 * @param {Object} state  live vault state (all values in base units unless noted)
 * @param {Object} limits vault limits (bps / seconds)
 * @returns {{ ok: boolean, reasons: string[] }}
 */
function preTradeCheck(state, limits) {
  const reasons = [];
  const {
    paused,
    nav,
    tradeValue,
    positionAfter,
    dayStartNav,
    lastTradeAt,
    now,
  } = state;
  const {
    maxTradeBps,
    maxPositionBps,
    dailyLossLimitBps,
    cooldownSeconds,
  } = limits;

  if (paused) reasons.push("vault is paused");
  if (!nav || nav <= 0) reasons.push("vault NAV is zero");
  if (tradeValue * 10000 > nav * maxTradeBps) {
    reasons.push(`trade ${tradeValue} exceeds maxTradeBps ${maxTradeBps} of NAV ${nav}`);
  }
  if (positionAfter !== undefined && positionAfter * 10000 > nav * maxPositionBps) {
    reasons.push(`position ${positionAfter} exceeds maxPositionBps ${maxPositionBps} of NAV ${nav}`);
  }
  if (dayStartNav > 0 && nav < dayStartNav) {
    const dayLossBps = ((dayStartNav - nav) * 10000) / dayStartNav;
    if (dayLossBps >= dailyLossLimitBps) {
      reasons.push(`daily loss ${dayLossBps.toFixed(1)} bps at limit ${dailyLossLimitBps}`);
    }
  }
  if (lastTradeAt > 0 && now < lastTradeAt + cooldownSeconds) {
    reasons.push(`cooldown: ${lastTradeAt + cooldownSeconds - now}s remaining`);
  }
  return { ok: reasons.length === 0, reasons };
}

module.exports = { preTradeCheck };
