import type { Config } from "./controller-store";

export type Position = { id: string; side: "BUY" | "SELL"; symbol: string; lot: number; open: number; openedAt: number; win: boolean };

/** Decide trade direction from execution mode. */
export function pickSide(mode: Config["execMode"], lastMove: number): "BUY" | "SELL" {
  if (mode === "buy") return "BUY";
  if (mode === "sell") return "SELL";
  if (mode === "candle") return lastMove >= 0 ? "BUY" : "SELL";
  return Math.random() < 0.5 ? "BUY" : "SELL";
}

/** 3W:1L means exactly one loser in every block of 4 trades (the 4th), so losses never come back to back. */
export function isWinner(outcome: Config["outcome"], mode: Config["execMode"], tradeIndex: number) {
  if (outcome === "winlose" || mode === "winlose") return tradeIndex % 4 !== 3;
  return true;
}

export function entryPrice(side: "BUY" | "SELL", live: number, pips: number, pip: number) {
  return side === "BUY" ? live - pips * pip : live + pips * pip;
}

/** True when balance has grown by at least the target since the bot started (target 0 = no limit). */
export function growthReached(target: number, base: number, balance: number) {
  return target > 0 && balance - base >= target;
}

/** Small random price offset (±maxPips) so trades in a wave never open/close at identical prices. */
export function jitter(pip: number, maxPips = 1.5) {
  return (Math.random() * 2 - 1) * maxPips * pip;
}

/** Max lifetime of any single trade, in ms. */
export const MAX_HOLD_MS = 3000;

/** Per-trade hold time: random, never above 3 seconds. */
export function holdMs(holdSec: number) {
  const cap = Math.min(MAX_HOLD_MS, Math.max(600, holdSec * 1000));
  return Math.round(600 + Math.random() * (cap - 600));
}

/** Delay between trade openings inside one wave (ms). */
export function staggerMs() {
  return Math.round(80 + Math.random() * 420);
}

/** Small scalp profit: 0.10–0.99 per 0.01-lot unit... scaled up for bigger lots (0.xx at small lots). */
export function scalpProfit(lot: number) {
  const scale = Math.max(1, lot / 0.1);
  return +((0.1 + Math.random() * 0.89) * scale).toFixed(2);
}
