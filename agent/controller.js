/**
 * controller.js — the agent's brain: chain state + signal + risk + execution.
 * Shared by the trading loop (index.js), the conversational CLI (chat.js)
 * and the dashboard (server.js) so all three always agree.
 */
const { ethers } = require("ethers");
const { scoreSignal, sizeBps } = require("./signal");
const { preTradeCheck } = require("./risk");

const VAULT_ABI = [
  "function nav() view returns (uint256)",
  "function assetValue() view returns (uint256)",
  "function paused() view returns (bool)",
  "function dayStartNav() view returns (uint256)",
  "function lastTradeAt() view returns (uint256)",
  "function highWaterMark() view returns (uint256)",
  "function maxTradeBps() view returns (uint256)",
  "function maxPositionBps() view returns (uint256)",
  "function dailyLossLimitBps() view returns (uint256)",
  "function stopLossBps() view returns (uint256)",
  "function cooldownSeconds() view returns (uint256)",
  "function maxSlippageBps() view returns (uint256)",
  "function base() view returns (address)",
  "function asset() view returns (address)",
  "function executeTrade(bool buy, uint256 amountIn, uint256 minAmountOut) returns (uint256)",
  "function pause(string reason)",
  "function unpause()",
  "function setLimits(uint256,uint256,uint256,uint256,uint256,uint256)",
];
const AMM_ABI = [
  "function price() view returns (uint256)",
  "function twap() view returns (uint256)",
  "function getAmountOut(address tokenIn, uint256 amountIn) view returns (uint256)",
  "function reserveA() view returns (uint256)",
  "function reserveB() view returns (uint256)",
];
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

const DEFAULTS = {
  rpcUrl: process.env.RPC_URL || "https://testnet.hsk.xyz",
  chainId: Number(process.env.CHAIN_ID || 133),
  vaultAddress: process.env.VAULT_ADDRESS || "",
  ammAddress: process.env.AMM_ADDRESS || "",
  pollMs: Number(process.env.POLL_MS || 15000),
  dryRun: process.env.DRY_RUN !== "0",
  riskAppetite: Number(process.env.RISK_APPETITE || 0.5), // 0..1
  baseSizeBps: Number(process.env.BASE_SIZE_BPS || 500),
  maxHistory: 200,
};

class AgentController {
  constructor(cfg = {}) {
    this.cfg = { ...DEFAULTS, ...cfg };
    this.prices = []; // spot prices (base per asset, float)
    this.history = []; // decision log
    this.trades = [];
    this.startedAt = Date.now();
    this.provider = new ethers.JsonRpcProvider(this.cfg.rpcUrl);
    this.vault = this.cfg.vaultAddress
      ? new ethers.Contract(this.cfg.vaultAddress, VAULT_ABI, this.provider)
      : null;
    this.amm = this.cfg.ammAddress
      ? new ethers.Contract(this.cfg.ammAddress, AMM_ABI, this.provider)
      : null;
    this.signer = null;
    if (process.env.AGENT_PRIVATE_KEY && this.vault) {
      this.signer = new ethers.Wallet(process.env.AGENT_PRIVATE_KEY, this.provider);
      this.vault = this.vault.connect(this.signer);
    }
  }

  async refresh() {
    if (!this.vault || !this.amm) throw new Error("VAULT_ADDRESS / AMM_ADDRESS not configured");
    const [price, twap, nav, assetVal, paused, dayStartNav, lastTradeAt, hwm, limits, block] =
      await Promise.all([
        this.amm.price(),
        this.amm.twap(),
        this.vault.nav(),
        this.vault.assetValue(),
        this.vault.paused(),
        this.vault.dayStartNav(),
        this.vault.lastTradeAt(),
        this.vault.highWaterMark(),
        Promise.all([
          this.vault.maxTradeBps(),
          this.vault.maxPositionBps(),
          this.vault.dailyLossLimitBps(),
          this.vault.stopLossBps(),
          this.vault.cooldownSeconds(),
          this.vault.maxSlippageBps(),
        ]),
        this.provider.getBlock("latest"),
      ]);
    // AMM price() is base-per-asset scaled so that asset(18dp) * price / 1e18
    // = base atomic units (6dp). Human price (mUSDC per mHSK) is raw / 1e6.
    const state = {
      at: new Date().toISOString(),
      chainTime: block.timestamp, // cooldowns use CHAIN time, never wall-clock
      price: Number(price) / 1e6,
      twap: Number(twap) / 1e6,
      nav: nav.toString(),
      assetValue: assetVal.toString(),
      paused,
      dayStartNav: dayStartNav.toString(),
      lastTradeAt: Number(lastTradeAt),
      highWaterMark: hwm.toString(),
      limits: {
        maxTradeBps: Number(limits[0]),
        maxPositionBps: Number(limits[1]),
        dailyLossLimitBps: Number(limits[2]),
        stopLossBps: Number(limits[3]),
        cooldownSeconds: Number(limits[4]),
        maxSlippageBps: Number(limits[5]),
      },
    };
    this.lastState = state;
    this.prices.push(state.price);
    if (this.prices.length > this.cfg.maxHistory) this.prices.shift();
    return state;
  }

  decide() {
    const signal = scoreSignal(this.prices, {});
    return signal;
  }

  /** One decision cycle: refresh -> score -> risk check -> maybe trade. */
  async tick() {
    const state = await this.refresh();
    const signal = this.decide();
    const nav = Number(state.nav);
    const result = { at: state.at, price: state.price, signal, state, executed: null };

    if (signal.action === "HOLD") {
      this.history.push(result);
      return result;
    }

    const buy = signal.action === "BUY";
    const tradeBps = sizeBps(signal.score, {
      baseSizeBps: this.cfg.baseSizeBps,
      riskAppetite: this.cfg.riskAppetite,
      maxSizeBps: state.limits.maxTradeBps,
    });
    // Trade value in base units. For a sell, amountIn is asset; approximate the
    // value with the spot price (the vault re-checks exactly on-chain).
    let amountIn;
    if (buy) {
      amountIn = BigInt(Math.floor((nav * tradeBps) / 10000));
    } else {
      // Sell: amountIn is asset (18dp). assetValue is base atomic (6dp);
      // asset atomic = assetValue * 1e12 / humanPrice.
      const price = state.price || 1;
      const assetAtomic = Math.floor((Number(state.assetValue) * 1e12) / price);
      amountIn = BigInt(Math.floor((assetAtomic * tradeBps) / 10000));
      if (amountIn === 0n) {
        result.executed = { skipped: "no asset position to sell" };
        this.history.push(result);
        return result;
      }
    }

    const check = preTradeCheck(
      {
        paused: state.paused,
        nav,
        tradeValue: buy ? Number(amountIn) : Math.floor((Number(amountIn) * state.price) / 1e12),
        positionAfter: buy ? Number(state.assetValue) + Number(amountIn) : Number(state.assetValue),
        dayStartNav: Number(state.dayStartNav),
        lastTradeAt: state.lastTradeAt,
        now: state.chainTime,
      },
      state.limits
    );
    if (!check.ok) {
      result.executed = { skipped: check.reasons.join("; ") };
      this.history.push(result);
      return result;
    }

    if (this.cfg.dryRun || !this.signer) {
      result.executed = { dryRun: true, buy, amountIn: amountIn.toString(), tradeBps };
      this.history.push(result);
      return result;
    }

    let receipt;
    try {
      const tx = await this.vault.executeTrade(buy, amountIn, 0);
      receipt = await tx.wait();
    } catch (err) {
      // Local chains / busy nonces: one retry with a fresh nonce lookup.
      if (err.code === "NONCE_EXPIRED" || /nonce/.test(err.message || "")) {
        const tx = await this.vault.executeTrade(buy, amountIn, 0);
        receipt = await tx.wait();
      } else {
        throw err;
      }
    }
    result.executed = { buy, amountIn: amountIn.toString(), tradeBps, txHash: receipt.hash };
    this.trades.push(result.executed);
    this.history.push(result);
    return result;
  }

  status() {
    const s = this.lastState || {};
    const realised = this.trades.length;
    return {
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      dryRun: this.cfg.dryRun,
      riskAppetite: this.cfg.riskAppetite,
      baseSizeBps: this.cfg.baseSizeBps,
      price: s.price,
      twap: s.twap,
      nav: s.nav,
      assetValue: s.assetValue,
      paused: s.paused,
      highWaterMark: s.highWaterMark,
      dayStartNav: s.dayStartNav,
      pricesSeen: this.prices.length,
      decisions: this.history.length,
      tradesExecuted: realised,
      lastSignal: this.history.length ? this.history[this.history.length - 1].signal : null,
      lastTrade: realised ? this.trades[this.trades.length - 1] : null,
    };
  }

  /** Conversational commands: status, pnl, set risk/size, pause, resume, buy, sell, help. */
  async chatCommand(line) {
    const [cmd, ...args] = line.trim().split(/\s+/);
    const c = (cmd || "").toLowerCase();
    const st = this.status();
    switch (c) {
      case "status":
        return (
          `NAV ${st.nav} base | asset value ${st.assetValue} | price ${st.price} | TWAP ${st.twap}\n` +
          `paused: ${st.paused} | decisions: ${st.decisions} | trades: ${st.tradesExecuted} | dry-run: ${st.dryRun}`
        );
      case "pnl": {
        const dayStart = Number(st.dayStartNav || 0);
        const nav = Number(st.nav || 0);
        if (!dayStart) return "No day-start NAV yet — refresh first.";
        const diff = nav - dayStart;
        const pct = ((diff / dayStart) * 100).toFixed(2);
        return `PnL today: ${diff >= 0 ? "+" : ""}${diff} base (${pct}%) — NAV ${nav} vs day-start ${dayStart}`;
      }
      case "set":
        if (args[0] === "risk") {
          const v = Number(args[1]);
          if (!(v >= 0 && v <= 1)) return "risk must be 0..1";
          this.cfg.riskAppetite = v;
          return `Risk appetite set to ${v}`;
        }
        if (args[0] === "size") {
          const v = Number(args[1]);
          if (!(v > 0 && v <= 10000)) return "size must be 1..10000 bps";
          this.cfg.baseSizeBps = v;
          return `Base trade size set to ${v} bps of NAV`;
        }
        return "Usage: set risk <0..1> | set size <bps>";
      case "pause":
        if (this.cfg.dryRun || !this.signer) return "Dry-run: pause is a no-op (no signer).";
        await (await this.vault.pause("paused from chat")).wait();
        return "Vault paused.";
      case "resume":
        if (this.cfg.dryRun || !this.signer) return "Dry-run: resume is a no-op (no signer).";
        await (await this.vault.unpause()).wait();
        return "Vault resumed.";
      case "history":
        return this.history.slice(-5).map((h) => `${h.at} price=${h.price} ${h.signal.action} (${h.signal.reason})`).join("\n") || "No decisions yet.";
      case "help":
      default:
        return [
          "Commands: status | pnl | history | set risk <0..1> | set size <bps> | pause | resume | help | quit",
          "Examples: `status`, `pnl`, `set risk 0.8`, `set size 300`, `pause`",
        ].join("\n");
    }
  }
}

module.exports = { AgentController, DEFAULTS };
