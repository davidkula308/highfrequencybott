import { z } from "zod";
import type { Config } from "./controller-store";

export const MT5_RECEIVER = "https://metatraderrr.lovable.app/api/public/remote-config";
export const MT5_PAIRING = "https://metatraderrr.lovable.app/api/public/account-pairing";
export const ACCOUNT_EDIT_FIELDS = ["balance", "charge", "historyDeposit"] as const;
export type AccountEdits = Pick<Config, typeof ACCOUNT_EDIT_FIELDS[number]>;

const finite = z.number().finite();
const theme = z.enum(["auto", "dark", "light"]);

/** Explicit controller settings only; authoritative balances and positions always come from MT5. */
export const remoteSettingsSchema = z.object({
  execMode: z.enum(["buy", "sell", "both", "candle", "winlose"]).optional(),
  outcome: z.enum(["win", "winlose"]).optional(),
  lossesPerGroup: z.number().int().min(1).max(5).optional(),
  symbol: z.string().min(1).max(100).optional(),
  lot: z.number().positive().max(100000).optional(),
  entryPips: z.number().nonnegative().max(100000).optional(),
  tradesPerWave: z.number().int().min(1).max(100).optional(),
  cooldownSec: z.number().nonnegative().max(86400).optional(),
  holdSec: z.number().positive().max(86400).optional(),
  groupIntervalSec: z.number().nonnegative().max(3600).optional(),
  profitMin: z.number().nonnegative().max(1000000).optional(),
  profitMax: z.number().nonnegative().max(1000000).optional(),
  startTime: z.string().max(20).optional(),
  continuity: z.enum(["single", "continuous"]).optional(),
  simTheme: theme.optional(),
  ctrlTheme: theme.optional(),
  logoText: z.string().max(200).optional(),
  logoBg: z.string().max(100).optional(),
  logoFg: z.string().max(100).optional(),
  logoImage: z.string().max(700000).optional(),
  accountName: z.string().max(200).optional(),
  company: z.string().max(200).optional(),
  login: z.string().max(100).optional(),
  server: z.string().max(200).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(100).optional(),
  balance: finite.optional(),
  charge: finite.optional(),
  historyDeposit: finite.optional(),
  swap: finite.optional(),
  commission: finite.optional(),
  botRunning: z.boolean().optional(),
  growthTarget: z.number().nonnegative().max(1000000000).optional(),
  growthBase: finite.optional(),
  closeAllNonce: z.number().int().nonnegative().optional(),
  version: z.number().int().positive().optional(),
  updatedAt: z.string().datetime().optional(),
}).strict();

export const configSubmissionSchema = remoteSettingsSchema.extend({
  version: z.number().int().positive(),
  updatedAt: z.string().datetime(),
}).refine((value) => value.profitMin === undefined || value.profitMax === undefined || value.profitMax >= value.profitMin, {
  message: "Maximum profit must not be below minimum profit",
});

/** Financial totals are commands only when explicitly edited, never a routine setting. */
export function submissionConfig(config: Config, edits: Partial<AccountEdits> = {}, commands: Pick<Partial<Config>, "botRunning" | "closeAllNonce"> = {}) {
  const settings = Object.fromEntries(Object.entries(config).filter(([key]) => !["balance", "charge", "historyDeposit", "customerId", "botRunning", "closeAllNonce"].includes(key))) as Omit<Config, typeof ACCOUNT_EDIT_FIELDS[number] | "botRunning" | "closeAllNonce">;
  return { ...settings, swap: tradeCharge(config.swap), commission: tradeCharge(config.commission), ...edits, ...commands };
}

/** MT5 subtracts per-trade swap/commission from each trade's price move, so a credit shows winning trades as losses; send charges only. */
export function tradeCharge(value: number) {
  return Number.isFinite(value) && value < 0 ? value : 0;
}

/** A transport acknowledgement alone does not prove an explicit account edit was applied. */
export function accountEditMismatch(settings: Record<string, unknown>, state: MT5State) {
  const actual = { balance: state.account.balance, charge: state.account.withdrawal, historyDeposit: state.account.deposit };
  for (const field of ACCOUNT_EDIT_FIELDS) {
    const requested = settings[field];
    if (typeof requested === "number" && Math.abs(requested - actual[field]) >= 0.01) return field;
  }
  return null;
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
    continuity: config.continuity, simTheme: config.simTheme,
  } satisfies Partial<Config>;
}

export function nextRevision(previous: Record<string, unknown>, submittedVersion: number) {
  const prior = previous["version"];
  return Math.max(submittedVersion, (typeof prior === "number" && Number.isFinite(prior) ? Math.floor(prior) : 0) + 1);
}

/** updatedAt, not a restartable integer counter, determines whether a write is stale. */
export function isStaleSubmission(previous: Record<string, unknown>, updatedAt: string) {
  if (typeof previous["updatedAt"] !== "string") return false;
  const previousTime = Date.parse(previous["updatedAt"]);
  return Number.isFinite(previousTime) && Date.parse(updatedAt) <= previousTime;
}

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
