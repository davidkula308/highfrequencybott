import { z } from "zod";
import type { Config } from "./controller-store";

export const MT5_RECEIVER = "https://metatraderrr.lovable.app/api/public/remote-config";
export const MT5_PAIRING = "https://metatraderrr.lovable.app/api/public/account-pairing";
export const ACCOUNT_EDIT_FIELDS = ["balance", "charge", "historyDeposit"] as const;
export const EXECUTION_FIELDS = ["openStyle", "batchSize", "cooldownAfter", "cooldownAfterSec", "lossSec", "profitSec"] as const;
/** Settings MT5 reports back, so a change made in MT5 or on another device shows here too. */
export const MT5_REPORTED_FIELDS = [...EXECUTION_FIELDS, "continuity", "tradesPerWave", "lot", "symbol", "execMode", "outcome"] as const;
/** Growth pacing is decided in this app and never sent: MT5 only receives the resulting Start/Stop commands. */
export const PACING_FIELDS = ["growthMinutes", "paceStartedAt", "pacePaused"] as const;
/** Chosen in this app only; MT5's strict receiver must never see them. */
export const APP_ONLY_FIELDS = [...PACING_FIELDS, "market"] as const;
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
  openStyle: z.enum(["rolling", "batch"]).optional(),
  batchSize: z.number().int().min(1).max(50).optional(),
  cooldownAfter: z.number().int().min(0).max(1000).optional(),
  cooldownAfterSec: z.number().min(0).max(3600).optional(),
  lossSec: z.number().min(0).max(3600).optional(),
  profitSec: z.number().min(0).max(3600).optional(),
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
  const settings = Object.fromEntries(Object.entries(config).filter(([key]) => !["balance", "charge", "historyDeposit", "customerId", "botRunning", "closeAllNonce", ...APP_ONLY_FIELDS].includes(key))) as Omit<Config, typeof ACCOUNT_EDIT_FIELDS[number] | typeof APP_ONLY_FIELDS[number] | "botRunning" | "closeAllNonce">;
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

const within = (value: number, min: number, max: number, fallback: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback));

/** Execution settings the customer chose or MT5 reported; untouched ones are omitted so MT5 keeps its own saved values. */
export function executionSettings(config: Config, draft: Config = config) {
  const out: Partial<Pick<Config, typeof EXECUTION_FIELDS[number]>> = {};
  if (config.openStyle !== undefined) out.openStyle = config.openStyle;
  if (draft.batchSize !== undefined) out.batchSize = Math.round(within(draft.batchSize, 1, 50, 6));
  if (draft.cooldownAfter !== undefined) out.cooldownAfter = Math.round(within(draft.cooldownAfter, 0, 1000, 0));
  if (draft.cooldownAfterSec !== undefined) out.cooldownAfterSec = within(draft.cooldownAfterSec, 0, 3600, 7);
  if (draft.lossSec !== undefined) out.lossSec = within(draft.lossSec, 0, 3600, 0);
  // profitSec 0 is MT5's "automatic timing"; the saved choice, not a half-typed number, switches it.
  if (config.profitSec !== undefined) out.profitSec = config.profitSec > 0 ? within(draft.profitSec ?? config.profitSec, 0.1, 3600, config.profitSec) : 0;
  return out;
}

export function startSettings(config: Config, draft: Config, balance: number, minLot = 0.01) {
  return {
    ...executionSettings(config, draft),
    botRunning: true, startTime: "", growthBase: balance,
    symbol: config.symbol, lot: Math.max(minLot, draft.lot),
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
  config: z.object({
    botRunning: z.boolean(), version: finite.optional(),
    // Reported settings are optional extras: an unexpected value is ignored, never a failed reading.
    openStyle: z.enum(["rolling", "batch"]).optional().catch(undefined),
    batchSize: z.number().int().min(1).max(50).optional().catch(undefined),
    cooldownAfter: z.number().int().min(0).max(1000).optional().catch(undefined),
    cooldownAfterSec: z.number().min(0).max(3600).optional().catch(undefined),
    lossSec: z.number().min(0).max(3600).optional().catch(undefined),
    profitSec: z.number().min(0).max(3600).optional().catch(undefined),
    continuity: z.enum(["single", "continuous"]).optional().catch(undefined),
    tradesPerWave: z.number().int().min(1).max(100).optional().catch(undefined),
    lot: z.number().positive().max(100000).optional().catch(undefined),
    symbol: z.string().min(1).max(100).optional().catch(undefined),
    execMode: z.enum(["buy", "sell", "both", "candle", "winlose"]).optional().catch(undefined),
    outcome: z.enum(["win", "winlose"]).optional().catch(undefined),
  }),
});
export type MT5State = z.infer<typeof mt5StateSchema>;

/** Waits between attempts when MT5 is busy or does not answer; resending the same revision is harmless because MT5 ignores a revision it already has. */
export const DELIVERY_RETRY_WAITS_MS = [400, 1200] as const;
/** Waits before the app itself sends a command again after MT5 stayed busy through every server attempt. */
export const COMMAND_RETRY_WAITS_MS = [1500, 3000] as const;
export const MT5_BUSY_MESSAGE = "MT5 is busy right now. Nothing was lost — tap again in a moment.";
/** A busy or unreachable MT5 is retried; a refusal (bad settings, key or link) is reported at once. */
export function isRetryableDelivery(status: number) {
  return status >= 500 || status === 429 || status === 408;
}

const LINK_REFUSALS = ["customer_connection_expired", "customer_scope_denied", "customer_device_required"];

/** Only MT5's explicit refusal of this customer's link ends it; every other failure is temporary and retried. */
export function classifyMT5Failure(status: number, body: unknown) {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>)["error"] : undefined;
  const code = typeof raw === "string" ? raw : "";
  if (status === 401 && code === "customer_connection_required") return { linkLost: true, error: "MT5 no longer accepts this link. Pair this customer again with a new link code." };
  if (status === 403 && (LINK_REFUSALS.includes(code) || /^License (revoked|suspended|expired)/.test(code))) {
    return { linkLost: true, error: /^License/.test(code) ? "MT5 reports this license is no longer active." : "MT5 rejected this customer's link. Pair this customer again with a new link code." };
  }
  if (status === 401) return { linkLost: false, error: "MT5 refused the connection key" };
  if (status === 400) {
    const fields = body && typeof body === "object" ? (body as Record<string, unknown>)["fields"] : undefined;
    const names = Array.isArray(fields) ? fields.filter((f): f is string => typeof f === "string" && /^[A-Za-z]{1,40}$/.test(f)).slice(0, 5) : [];
    return { linkLost: false, error: names.length ? `MT5 did not accept: ${names.join(", ")}` : "MT5 did not accept these settings" };
  }
  return { linkLost: false, error: "Reconnecting to MT5…" };
}
