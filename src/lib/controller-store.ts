import { useEffect, useState, useCallback } from "react";
import { pushRemoteConfig } from "./sync.functions";
import { DeliveryQueue } from "./delivery-queue";
import { submissionConfig, remoteSettingsSchema, ACCOUNT_EDIT_FIELDS, MT5_REPORTED_FIELDS, MT5_BUSY_MESSAGE, type AccountEdits } from "./mt5-contract";
import { SYMBOLS } from "./symbols";
import { customerId, customerLicense } from "./customer-id";
import { customerStorageKey, type LicenseCredentials } from "./customer-license";

export type ThemeMode = "auto" | "dark" | "light";
export type ExecMode = "buy" | "sell" | "both" | "candle" | "winlose";
export type Outcome = "win" | "winlose";
export type Market = "standard" | "deriv";

export type Config = {
  execMode: ExecMode;
  outcome: Outcome;
  lossesPerGroup: number;
  /** Which list the instrument is chosen from; kept on this device, MT5 only receives the symbol. */
  market: Market;
  symbol: string;
  lot: number;
  entryPips: number;
  tradesPerWave: number;
  cooldownSec: number;
  holdSec: number;
  groupIntervalSec: number;
  /** Unset until the customer chooses them or MT5 reports them, so defaults never overwrite MT5. */
  openStyle?: "rolling" | "batch";
  batchSize?: number;
  cooldownAfter?: number;
  cooldownAfterSec?: number;
  lossSec?: number;
  /** 0 = MT5's automatic timing. */
  profitSec?: number;
  profitMin: number;
  profitMax: number;
  startTime: string;
  continuity: "single" | "continuous";
  simTheme: ThemeMode;
  ctrlTheme: ThemeMode;
  logoText: string;
  logoBg: string;
  logoFg: string;
  logoImage: string;
  accountName: string;
  company: string;
  login: string;
  server: string;
  email: string;
  phone: string;
  balance: number;
  charge: number;
  historyDeposit: number;
  swap: number;
  commission: number;
  botRunning: boolean;
  growthTarget: number;
  growthBase: number;
  /** Pacing: minutes the growth target should take (0 = as fast as MT5 trades). Kept on this device only. */
  growthMinutes: number;
  paceStartedAt: number;
  pacePaused: boolean;
  closeAllNonce: number;
  version: number;
  updatedAt: string;
};

export type HistoryRow = { id: string; type: "deposit" | "withdrawal" | "reset"; amount: number; note: string; at: string };

export const DEFAULT_CONFIG: Config = {
  execMode: "both", outcome: "win", lossesPerGroup: 2, market: "standard", symbol: "XAUUSD", lot: 0.01, entryPips: 1.5, tradesPerWave: 6,
  cooldownSec: 5, holdSec: 20, groupIntervalSec: 3, profitMin: 0.6, profitMax: 1.6, startTime: "", continuity: "continuous", simTheme: "auto", ctrlTheme: "auto",
  logoText: "exness", logoBg: "#FFDE02", logoFg: "#000000", logoImage: "", accountName: "Abdul Hakim",
  company: "Exness Technologies Limited", login: "134683126", server: "Exness-MT5Real", email: "", phone: "",
  balance: 2466.33, charge: 0, historyDeposit: 0, swap: 0, commission: 0, botRunning: false, growthTarget: 0, growthBase: 0, growthMinutes: 0, paceStartedAt: 0, pacePaused: false, closeAllNonce: 0, version: 1,
  updatedAt: new Date(0).toISOString(),
};

const listeners = new Set<() => void>();
let current: Config | null = null;
let currentCustomer = "";

function storedConfig(id: string): Partial<Config> {
  if (!id) return {};
  try { return JSON.parse(localStorage.getItem(customerStorageKey("config", id)) || "{}") as Partial<Config>; }
  catch { return {}; }
}
function load(): Config {
  const id = customerId.get();
  if (current && currentCustomer === id) return current;
  currentCustomer = id;
  current = { ...DEFAULT_CONFIG, ...storedConfig(id) };
  return current;
}
function saveLocal(config: Config) {
  if (currentCustomer) localStorage.setItem(customerStorageKey("config", currentCustomer), JSON.stringify(config));
}

const SKEY = "hfcb.session.pw";
export const sessionPassword = { get: () => sessionStorage.getItem(SKEY) || "", set: (p: string) => sessionStorage.setItem(SKEY, p) };
export const syncStatus = { state: "idle" as "idle" | "saving" | "saved" | "error", delivered: "off" as "sent" | "failed" | "off", listeners: new Set<() => void>() };
function setSync(st: typeof syncStatus.state) { syncStatus.state = st; syncStatus.listeners.forEach((l) => l()); }
const edits: Partial<AccountEdits> = {};
let lastLocalEdit = 0;
let editsCustomer = "";

type Envelope = {
  config: ReturnType<typeof submissionConfig>;
  credentials: LicenseCredentials;
  password: string;
  customerId: string;
};
const queue = new DeliveryQueue<Envelope>(async ({ config, credentials, password, customerId: scopedCustomer }) => {
  try {
    const r = await pushRemoteConfig({ data: { ...credentials, password, config: JSON.stringify(config) } });
    lastLocalEdit = Date.now();
    if (scopedCustomer === customerId.get() && config.version === load().version) {
      syncStatus.delivered = r.delivered;
      setSync(r.ok && r.delivered === "sent" ? "saved" : "error");
    }
    // A phone clock behind the last save must not block every later command: move past the saved time.
    if ("savedAt" in r && typeof r.savedAt === "string" && scopedCustomer === customerId.get()) adoptSavedTime(r.savedAt);
    if (r.ok && editsCustomer === scopedCustomer) {
      for (const key of ACCOUNT_EDIT_FIELDS) if (edits[key] === config[key]) delete edits[key];
    }
    return { ok: r.ok, delivered: r.delivered, error: r.error, ...("temporary" in r && r.temporary === true ? { temporary: true } : {}) };
  } catch {
    if (scopedCustomer === customerId.get()) { syncStatus.delivered = "failed"; setSync("error"); }
    // The request never reached the server (no signal, phone waking up): safe to send again.
    return { ok: false, delivered: "failed", temporary: true, error: MT5_BUSY_MESSAGE };
  }
});

export function resetControllerSession() {
  queue.cancelAll();
  sessionPassword.set("");
  current = null;
  currentCustomer = "";
  for (const key of ACCOUNT_EDIT_FIELDS) delete edits[key];
  editsCustomer = "";
  syncStatus.delivered = "off";
  lastLocalEdit = 0;
  setSync("idle");
  listeners.forEach((l) => l());
}

export function mergeCustomerConfig(stored: Partial<Config>, remote: Partial<Config>): Config {
  return { ...DEFAULT_CONFIG, ...stored, ...remote, simTheme: remote.simTheme ?? stored.simTheme ?? DEFAULT_CONFIG.simTheme };
}

/** Replace local config with this customer's online copy, preserving its saved theme selection. */
export function hydrateConfig(remote: Partial<Config>) {
  const id = customerId.get();
  const stored = storedConfig(id);
  currentCustomer = id;
  current = mergeCustomerConfig(stored, remote);
  for (const key of ACCOUNT_EDIT_FIELDS) delete edits[key];
  editsCustomer = id;
  saveLocal(current);
  listeners.forEach((l) => l());
}

/** Observe MT5's revision without treating fetched account totals as controller edits. */
export function observeRemoteVersion(version: number) {
  if (!Number.isFinite(version) || version <= load().version) return;
  current = { ...load(), version };
  saveLocal(current);
  listeners.forEach((l) => l());
}

/** Adopt settings changed in MT5 or on another device; a local edit still being sent always wins. */
export function observeRemoteSettings(remote: { [K in typeof MT5_REPORTED_FIELDS[number]]?: Config[K] | undefined }) {
  if (!customerId.get() || syncStatus.state === "saving" || Date.now() - lastLocalEdit < 3000) return;
  const now = load();
  const changed: Record<string, unknown> = {};
  for (const key of MT5_REPORTED_FIELDS) if (remote[key] !== undefined && remote[key] !== now[key]) changed[key] = remote[key];
  if (!Object.keys(changed).length) return;
  current = { ...now, ...changed } as Config;
  saveLocal(current);
  listeners.forEach((l) => l());
}

/** A symbol outside the standard list is a Deriv index, so both devices show the same market. */
export function marketOf(symbol: string, chosen: Market): Market {
  return SYMBOLS.some((s) => s.code === symbol) ? chosen : "deriv";
}

const idle = () => Boolean(customerId.get()) && syncStatus.state !== "saving" && Date.now() - lastLocalEdit >= 3000;

/** True when another device saved this customer's settings after this device's copy; a local edit still being sent always wins. */
export function sharedSettingsNewer(savedAt: string | undefined) {
  if (!savedAt || !idle()) return false;
  const saved = Date.parse(savedAt);
  return Number.isFinite(saved) && saved > Date.parse(load().updatedAt);
}

/** Mirror settings saved by another device on the same customer. Commands and account totals are never copied: MT5 reports those. */
export function adoptSharedSettings(remote: unknown): Partial<Config> {
  const parsed = remoteSettingsSchema.strip().safeParse(remote);
  if (!parsed.success || !sharedSettingsNewer(parsed.data.updatedAt)) return {};
  const { balance: _b, charge: _c, historyDeposit: _h, botRunning: _r, closeAllNonce: _n, version, updatedAt, ...settings } = parsed.data;
  void _b; void _c; void _h; void _r; void _n;
  const now = load();
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) if (value !== undefined && value !== now[key as keyof Config]) changed[key] = value;
  if (typeof changed["symbol"] === "string") {
    const market: Market = SYMBOLS.some((s) => s.code === changed["symbol"]) ? "standard" : "deriv";
    if (market !== now.market) changed["market"] = market;
  }
  current = { ...now, ...changed, version: Math.max(now.version, version ?? 0), updatedAt: updatedAt ?? now.updatedAt } as Config;
  saveLocal(current);
  listeners.forEach((l) => l());
  return changed as Partial<Config>;
}

function adoptSavedTime(savedAt: string) {
  const saved = Date.parse(savedAt);
  const now = load();
  if (!Number.isFinite(saved) || saved < Date.parse(now.updatedAt)) return;
  current = { ...now, updatedAt: new Date(saved).toISOString() };
  saveLocal(current);
}

function nextUpdatedAt(previous: string) {
  const prior = Date.parse(previous);
  return new Date(Number.isFinite(prior) ? Math.max(Date.now(), prior + 1) : Date.now()).toISOString();
}

/** Publishes only to the activated customer's row and its paired MT5 account. */
export function publishConfig(patch: Partial<Config>, immediate = false) {
  const id = customerId.get();
  if (!id) return Promise.resolve({ ok: false, delivered: "failed" as const });
  const previous = load();
  lastLocalEdit = Date.now();
  const next = { ...previous, ...patch, version: previous.version + 1, updatedAt: nextUpdatedAt(previous.updatedAt) };
  current = next;
  saveLocal(next);
  listeners.forEach((l) => l());
  if (editsCustomer !== id) {
    for (const key of ACCOUNT_EDIT_FIELDS) delete edits[key];
    editsCustomer = id;
  }
  for (const key of ACCOUNT_EDIT_FIELDS) if (patch[key] !== undefined) edits[key] = patch[key];
  setSync("saving");
  return queue.submit({
    config: submissionConfig(next, edits, {
      ...(patch.botRunning !== undefined ? { botRunning: patch.botRunning } : {}),
      ...(patch.closeAllNonce !== undefined ? { closeAllNonce: patch.closeAllNonce } : {}),
    }),
    credentials: customerLicense.get(),
    password: sessionPassword.get(),
    customerId: id,
  }, immediate || "botRunning" in patch || "closeAllNonce" in patch);
}

export function useConfig() {
  const [cfg, setCfg] = useState<Config>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setCfg(load()); setReady(true);
    const l = () => setCfg(load());
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const update = useCallback((p: Partial<Config>, immediate = false) => publishConfig(p, immediate), []);
  return { cfg, update, ready };
}

export function getHistory(): HistoryRow[] {
  const id = customerId.get();
  if (!id) return [];
  try { return JSON.parse(localStorage.getItem(customerStorageKey("history", id)) || "[]"); } catch { return []; }
}
export function addHistory(r: Omit<HistoryRow, "id" | "at">) {
  const id = customerId.get();
  if (!id) return [];
  const rows = [{ ...r, id: crypto.randomUUID(), at: new Date().toISOString() }, ...getHistory()];
  localStorage.setItem(customerStorageKey("history", id), JSON.stringify(rows.slice(0, 100)));
  return rows;
}
export function useSyncStatus() {
  const [st, setSt] = useState(syncStatus.state);
  useEffect(() => { const l = () => setSt(syncStatus.state); syncStatus.listeners.add(l); return () => { syncStatus.listeners.delete(l); }; }, []);
  return st;
}
