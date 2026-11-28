import { z } from "zod";
import type { Config } from "./controller-store";

export const MT5_RECEIVER = "https://metatraderrr.lovable.app/api/public/remote-config";
export const ACCOUNT_EDIT_FIELDS = ["balance", "charge", "historyDeposit"] as const;
export type AccountEdits = Pick<Config, typeof ACCOUNT_EDIT_FIELDS[number]>;

/** Financial totals are commands only when explicitly edited, never a routine setting. */
export function submissionConfig(config: Config, edits: Partial<AccountEdits> = {}) {
  const { balance, charge, historyDeposit, ctrlTheme, ...settings } = config;
  void balance; void charge; void historyDeposit; void ctrlTheme;
  return { ...settings, ...edits };
}

export function startSettings(config: Config, draft: Config, balance: number) {
  return {
    botRunning: true, startTime: "", growthBase: balance,
    symbol: config.symbol, lot: Math.max(0.01, draft.lot),
    tradesPerWave: Math.min(100, Math.max(1, Math.round(draft.tradesPerWave))),
    holdSec: Math.max(1, draft.holdSec), cooldownSec: Math.max(0, draft.cooldownSec),
    groupIntervalSec: Math.max(0, draft.groupIntervalSec),
    profitMin: Math.max(0, draft.profitMin), profitMax: Math.max(draft.profitMin, draft.profitMax),
    entryPips: Math.max(0, draft.entryPips), growthTarget: Math.max(0, draft.growthTarget),
    continuity: config.continuity,
  } satisfies Partial<Config>;
}

const finite = z.number().finite();
const positionSchema = z.object({
  ticket: z.union([z.string(), finite]), symbol: z.string(),
  type: z.enum(["buy", "sell", "BUY", "SELL"]), volume: finite,
  openPrice: finite, openTime: finite, profit: finite.optional(),
});
export const mt5StateSchema = z.object({
  ok: z.literal(true), serverTime: finite,
  account: z.object({
    name: z.string(), login: z.union([z.string(), finite]), server: z.string(),
    balance: finite, equity: finite, profit: finite, freeMargin: finite,
    deposit: finite, withdrawal: finite, closedProfit: finite,
  }),
  prices: z.array(z.object({ symbol: z.string(), bid: finite, ask: finite })),
  positions: z.array(positionSchema),
  config: z.object({ botRunning: z.boolean(), version: finite.optional() }),
});
export type MT5State = z.infer<typeof mt5StateSchema>;