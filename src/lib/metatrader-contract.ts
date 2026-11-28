import { z } from "zod";

export const METATRADER_BASE_URL = "https://metatradder.lovable.app";
export const OWNER_CUSTOMER_ID = "OWNER-MAIN";
export const OWNER_ACCOUNT_ID = "00000000-0000-4000-8000-000000000001";

/** Only explicit controls may be written; account totals always come from MT5. */
export const remoteSettingsSchema = z.object({
  execMode: z.enum(["buy", "sell", "both", "candle", "winlose"]).optional(),
  outcome: z.enum(["win", "winlose"]).optional(),
  symbol: z.string().max(100).optional(), lot: z.number().positive().optional(),
  entryPips: z.number().nonnegative().optional(), tradesPerWave: z.number().int().min(1).max(100).optional(),
  cooldownSec: z.number().nonnegative().optional(), holdSec: z.number().positive().optional(),
  startTime: z.string().max(20).optional(), continuity: z.enum(["single", "continuous"]).optional(),
  simTheme: z.enum(["auto", "dark", "light"]).optional(), ctrlTheme: z.enum(["auto", "dark", "light"]).optional(),
  logoText: z.string().max(200).optional(), logoBg: z.string().max(100).optional(), logoFg: z.string().max(100).optional(),
  logoImage: z.string().max(700000).optional(), accountName: z.string().max(200).optional(),
  company: z.string().max(200).optional(), login: z.string().max(100).optional(), server: z.string().max(200).optional(),
  email: z.string().max(200).optional(), phone: z.string().max(100).optional(),
  charge: z.number().finite().optional(), swap: z.number().finite().optional(), commission: z.number().finite().optional(),
  botRunning: z.boolean().optional(), growthTarget: z.number().nonnegative().optional(), growthBase: z.number().finite().optional(),
  closeAllNonce: z.number().int().nonnegative().optional(),
  accountCommand: z.enum(["none", "deposit", "withdrawal", "reset"]).optional(),
  accountCommandAmount: z.number().nonnegative().optional(), accountCommandNote: z.string().max(1000).optional(),
  accountCommandNonce: z.number().int().nonnegative().optional(),
});

export const ownerIdentitySchema = z.object({ subject: z.string().trim().min(1).max(200), deviceId: z.uuid() });
export const ownerMappingSchema = ownerIdentitySchema.extend({ tenantId: z.string().min(1).max(200) });

const positionSchema = z.object({
  ticket: z.union([z.string(), z.number()]).optional(), id: z.union([z.string(), z.number()]).optional(),
  symbol: z.string().optional(), type: z.string().optional(), side: z.string().optional(),
  volume: z.number().optional(), lot: z.number().optional(), openPrice: z.number().optional(),
  price: z.number().optional(), profit: z.number().optional(),
});

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function accountSnapshot(raw: unknown) {
  const root = record(raw);
  const data = record(root["data"] ?? root["state"] ?? root);
  const remote = record(data["remote"]);
  const config = record(data["config"] ?? data["remoteConfig"] ?? remote["config"]);
  const account = record(data["account"]);
  const totals = record(data["totals"] ?? data["metrics"]);
  const merged = { ...config, ...account, ...totals, ...data };
  const settings = remoteSettingsSchema.parse(config);
  const result: Record<string, unknown> = { ...settings };
  for (const name of ["balance", "equity", "profit", "deposit", "withdrawal", "fundingTotal", "closedProfit", "floatingProfit"]) {
    const value = merged[name];
    if (typeof value === "number" && Number.isFinite(value)) result[name] = value;
  }
  if (typeof account["name"] === "string") result["accountName"] = account["name"];
  if (typeof account["login"] === "string") result["login"] = account["login"];
  for (const name of ["login", "server"]) if (typeof account[name] === "string") result[name] = account[name];
  const positions = data["positions"] ?? data["openPositions"];
  if (Array.isArray(positions)) result["positions"] = positions.flatMap((p) => { const parsed = positionSchema.safeParse(p); return parsed.success ? [parsed.data] : []; });
  const price = merged["price"];
  if (typeof price === "number" && Number.isFinite(price)) result["price"] = price;
  const prices = record(data["prices"] ?? data["quotes"]);
  result["prices"] = Object.fromEntries(Object.entries(prices).flatMap(([symbol, entry]) => {
    if (typeof entry === "number" && Number.isFinite(entry)) return [[symbol, entry]];
    const quote = record(entry);
    const value = quote["bid"] ?? quote["price"];
    return typeof value === "number" && Number.isFinite(value) ? [[symbol, value]] : [];
  }));
  if (typeof result["balance"] !== "number" || typeof result["equity"] !== "number") throw new Error("MetaTrader did not return an authoritative account snapshot");
  return result;
}