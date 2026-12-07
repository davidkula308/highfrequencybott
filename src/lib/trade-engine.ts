import type { Config } from "./controller-store";

export type Position = { id: string; side: "BUY" | "SELL"; symbol: string; lot: number; open: number; openedAt: number; win: boolean };

/** Decide trade direction from execution mode. */
export function pickSide(mode: Config["execMode"], lastMove: number): "BUY" | "SELL" {
  if (mode === "buy") return "BUY";
  if (mode === "sell") return "SELL";
  if (mode === "candle") return lastMove >= 0 ? "BUY" : "SELL";
  return Math.random() < 0.5 ? "BUY" : "SELL";
}

/** Trades are judged in groups of this many. */
export const LOSS_GROUP = 6;

/** Keeps the chosen losses-per-group inside 1..5 so a group always has at least one win and one loss. */
export function clampLosses(value: number) {
  return Math.min(LOSS_GROUP - 1, Math.max(1, Math.round(Number.isFinite(value) ? value : 2)));
}

/** WIN & LOSE closes the chosen number of trades at a loss in every group of 6, spread evenly through the group. */
export function isWinner(outcome: Config["outcome"], mode: Config["execMode"], tradeIndex: number, lossesPerGroup = 2) {
  if (outcome !== "winlose" && mode !== "winlose") return true;
  const losses = clampLosses(lossesPerGroup);
  const slot = tradeIndex % LOSS_GROUP;
  return Math.floor(((slot + 1) * losses) / LOSS_GROUP) === Math.floor((slot * losses) / LOSS_GROUP);
}

export function entryPrice(side: "BUY" | "SELL", live: number, pips: number, pip: number) {
  return side === "BUY" ? live - pips * pip : live + pips * pip;
}

/** True when balance has grown by at least the target since the bot started (target 0 = no limit). */
export function growthReached(target: number, base: number, balance: number) {
  return target > 0 && balance - base >= target;
}

export type PaceInput = { target: number; minutes: number; elapsedMs: number; growth: number; running: boolean; paused: boolean };

/** Growth allowed so far when the target is spread evenly over the chosen minutes (no time chosen = the whole target). */
export function paceAllowed(target: number, minutes: number, elapsedMs: number) {
  if (!(target > 0) || !(minutes > 0)) return Math.max(0, target);
  return target * Math.min(1, Math.max(0, elapsedMs) / (minutes * 60_000));
}

/** How far ahead of schedule a burst of trading may run before resting: at least 30 seconds' worth, so commands stay infrequent. */
export function paceStep(target: number, minutes: number) {
  const duration = minutes * 60_000;
  return target * Math.min(duration, Math.max(30_000, duration / 30)) / duration;
}

/** Keeps growth on schedule: rest when ahead of the chosen time, resume once the schedule catches up. */
export function paceAction(i: PaceInput): "pause" | "resume" | "finish" | "none" {
  const on = i.target > 0 && i.minutes > 0;
  const allowed = paceAllowed(i.target, i.minutes, i.elapsedMs);
  if (i.running) return on && i.growth < i.target && i.growth >= allowed + paceStep(i.target, i.minutes) ? "pause" : "none";
  if (!i.paused) return "none";
  if (on && i.growth >= i.target) return "finish";
  return !on || i.growth <= allowed ? "resume" : "none";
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
