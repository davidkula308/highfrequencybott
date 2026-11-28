import { useEffect, useState, useCallback } from "react";
import { pushRemoteConfig } from "./sync.functions";
import { customerId } from "./customer-id";
import { customerStorageKey } from "./customer-license";
import { installationDeviceId } from "./device-id";
import { remoteSettingsSchema } from "./metatrader-contract";

export type ThemeMode = "auto" | "dark" | "light";
export type ExecMode = "buy" | "sell" | "both" | "candle" | "winlose";
export type Outcome = "win" | "winlose";
export type AccountCommand = "none" | "deposit" | "withdrawal" | "reset";

export type Config = {
  execMode: ExecMode;
  outcome: Outcome;
  symbol: string;
  lot: number;
  entryPips: number;
  tradesPerWave: number;
  cooldownSec: number;
  holdSec: number;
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
  equity: number;
  profit: number;
  positions: { ticket?: string | number; id?: string | number; symbol?: string; type?: string; side?: string; volume?: number; lot?: number; openPrice?: number; price?: number; profit?: number }[];
  prices: Record<string, number>;
  price?: number;
  deposit: number;
  withdrawal: number;
  charge: number;
  historyDeposit: number;
  swap: number;
  commission: number;
  botRunning: boolean;
  growthTarget: number;
  growthBase: number;
  closeAllNonce: number;
  accountCommand: AccountCommand;
  accountCommandAmount: number;
  accountCommandNote: string;
  accountCommandNonce: number;
  version: number;
  updatedAt: string;
};

export type HistoryRow = { id: string; type: "deposit" | "withdrawal" | "reset"; amount: number; note: string; at: string };

export const DEFAULT_CONFIG: Config = {
  execMode: "both", outcome: "win", symbol: "XAUUSD", lot: 0.01, entryPips: 1.5, tradesPerWave: 6,
  cooldownSec: 5, holdSec: 3, startTime: "", continuity: "continuous", simTheme: "auto", ctrlTheme: "auto",
  logoText: "exness", logoBg: "#FFDE02", logoFg: "#000000", logoImage: "", accountName: "",
  company: "Exness Technologies Limited", login: "", server: "Exness-MT5Real", email: "", phone: "",
  balance: 0, equity: 0, profit: 0, charge: 0, historyDeposit: 0, swap: 0, commission: 0,
  positions: [], prices: {}, deposit: 0, withdrawal: 0,
  botRunning: false, growthTarget: 0, growthBase: 0, closeAllNonce: 0,
  accountCommand: "none", accountCommandAmount: 0, accountCommandNote: "", accountCommandNonce: 0,
  version: 1, updatedAt: new Date(0).toISOString(),
};

const configKey = () => customerStorageKey("config", customerId.get());
const historyKey = () => customerStorageKey("history", customerId.get());
const listeners = new Set<() => void>();
let current: Config | null = null;
let currentCustomer = "";

function load(): Config {
  const id = customerId.get();
  if (current && currentCustomer === id) return current;
  currentCustomer = id;
  try {
    const stored = JSON.parse(JSON.stringify(remoteSettingsSchema.parse(JSON.parse(localStorage.getItem(configKey()) || "{}")))) as Partial<Config>;
    current = { ...DEFAULT_CONFIG, ...stored };
  }
  catch { current = { ...DEFAULT_CONFIG }; }
  return current ?? { ...DEFAULT_CONFIG };
}

const SKEY = "hfcb.session.pw";
export const sessionPassword = { get: () => sessionStorage.getItem(SKEY) || "", set: (p: string) => sessionStorage.setItem(SKEY, p) };
let pushTimer: ReturnType<typeof setTimeout> | undefined;
export const syncStatus = { state: "idle" as "idle" | "saving" | "saved" | "error", delivered: "off" as "sent" | "failed" | "off", error: "", lastReadAt: "", revision: 0, listeners: new Set<() => void>() };
function setSync(st: typeof syncStatus.state) { syncStatus.state = st; syncStatus.listeners.forEach((l) => l()); }
export function reportConnection(error: string) {
  syncStatus.error = error;
  syncStatus.delivered = error ? "failed" : "sent";
  if (!error) syncStatus.lastReadAt = new Date().toISOString();
  setSync(error ? "error" : "saved");
}
let pending: Partial<Config> = {};
let sending = false;

function schedulePush() {
  clearTimeout(pushTimer);
  const scopedCustomer = customerId.get();
  const password = sessionPassword.get();
  setSync("saving");
  pushTimer = setTimeout(async () => {
    if (sending) { schedulePush(); return; }
    if (!scopedCustomer || customerId.get() !== scopedCustomer) { setSync("error"); return; }
    const patch = pending;
    pending = {};
    sending = true;
    try {
      const r = await pushRemoteConfig({ data: { deviceId: installationDeviceId(), password, config: JSON.stringify(patch) } });
      if (customerId.get() !== scopedCustomer) return;
      if (r.ok && r.config) hydrateConfig(JSON.parse(r.config) as Partial<Config>);
      reportConnection(r.error);
    } catch { reportConnection("Could not reach MetaTrader"); }
    finally {
      sending = false;
      if (Object.keys(pending).length) schedulePush();
    }
  }, 100);
}

export function hydrateConfig(remote: Partial<Config>) {
  currentCustomer = customerId.get();
  current = { ...DEFAULT_CONFIG, ...remote, ...pending };
  localStorage.setItem(configKey(), JSON.stringify(remoteSettingsSchema.parse(current)));
  listeners.forEach((l) => l());
}

/** Saves remote commands/settings; MT5 remains the sole account and profit source of truth. */
export function publishConfig(patch: Partial<Config>) {
  syncStatus.revision += 1;
  pending = { ...pending, ...patch };
  const next = { ...load(), ...patch, version: load().version + 1, updatedAt: new Date().toISOString() };
  current = next;
  localStorage.setItem(configKey(), JSON.stringify(remoteSettingsSchema.parse(next)));
  listeners.forEach((l) => l());
  schedulePush();
  return next;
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
  const update = useCallback((p: Partial<Config>) => publishConfig(p), []);
  return { cfg, update, ready };
}

export function getHistory(): HistoryRow[] {
  try { return JSON.parse(localStorage.getItem(historyKey()) || "[]"); } catch { return []; }
}
export function useSyncStatus() {
  const [, redraw] = useState(0);
  useEffect(() => { const l = () => redraw((value) => value + 1); syncStatus.listeners.add(l); return () => { syncStatus.listeners.delete(l); }; }, []);
  return syncStatus.state;
}
