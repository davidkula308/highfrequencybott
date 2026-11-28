import { useEffect, useState, useCallback } from "react";
import { pushRemoteConfig } from "./sync.functions";
import { DeliveryQueue } from "./delivery-queue";
import { submissionConfig, ACCOUNT_EDIT_FIELDS, type AccountEdits } from "./mt5-contract";

export type ThemeMode = "auto" | "dark" | "light";
export type ExecMode = "buy" | "sell" | "both" | "candle" | "winlose";
export type Outcome = "win" | "winlose";

export type Config = {
  execMode: ExecMode;
  outcome: Outcome;
  symbol: string;
  lot: number;
  entryPips: number;
  tradesPerWave: number;
  cooldownSec: number;
  holdSec: number;
  groupIntervalSec: number;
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
  closeAllNonce: number;
  version: number;
  updatedAt: string;
};

export type HistoryRow = { id: string; type: "deposit" | "withdrawal" | "reset"; amount: number; note: string; at: string };

export const DEFAULT_CONFIG: Config = {
  execMode: "both", outcome: "win", symbol: "XAUUSD", lot: 0.01, entryPips: 1.5, tradesPerWave: 6,
  cooldownSec: 5, holdSec: 20, groupIntervalSec: 3, profitMin: 0.6, profitMax: 1.6, startTime: "", continuity: "continuous", simTheme: "auto", ctrlTheme: "auto",
  logoText: "exness", logoBg: "#FFDE02", logoFg: "#000000", logoImage: "", accountName: "Abdul Hakim",
  company: "Exness Technologies Limited", login: "134683126", server: "Exness-MT5Real", email: "", phone: "",
  balance: 2466.33, charge: 0, historyDeposit: 0, swap: 0, commission: 0, botRunning: false, growthTarget: 0, growthBase: 0, closeAllNonce: 0, version: 1,
  updatedAt: new Date(0).toISOString(),
};

const KEY = "hfcb.config.v1";
const HKEY = "hfcb.history.v1";
const listeners = new Set<() => void>();
let current: Config | null = null;

function load(): Config {
  if (current) return current;
  try { current = { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { current = { ...DEFAULT_CONFIG }; }
  return current ?? { ...DEFAULT_CONFIG };
}

const SKEY = "hfcb.session.pw";
export const sessionPassword = { get: () => sessionStorage.getItem(SKEY) || "", set: (p: string) => sessionStorage.setItem(SKEY, p) };
export const syncStatus = { state: "idle" as "idle" | "saving" | "saved" | "error", delivered: "off" as "sent" | "failed" | "off", listeners: new Set<() => void>() };
function setSync(st: typeof syncStatus.state) { syncStatus.state = st; syncStatus.listeners.forEach((l) => l()); }
const edits: Partial<AccountEdits> = {};
const queue = new DeliveryQueue<ReturnType<typeof submissionConfig>>(async (config) => {
  try {
    const payload = { ...config };
    for (const key of ACCOUNT_EDIT_FIELDS) if (edits[key] !== payload[key]) delete payload[key];
    const r = await pushRemoteConfig({ data: { password: sessionPassword.get(), config: JSON.stringify(payload) } });
    const delivered = "delivered" in r ? r.delivered : "failed";
    if (config.version === load().version) {
      syncStatus.delivered = delivered;
      setSync(r.ok && delivered === "sent" ? "saved" : "error");
    }
    if (r.ok) for (const key of ACCOUNT_EDIT_FIELDS) {
      if (edits[key] === config[key]) delete edits[key];
    }
    return { ok: r.ok, delivered };
  } catch { syncStatus.delivered = "failed"; setSync("error"); return { ok: false, delivered: "failed" }; }
});

/** Replace local config with the online copy (used after unlocking). */
export function hydrateConfig(remote: Partial<Config>) {
  current = { ...DEFAULT_CONFIG, ...load(), ...remote };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** Observe MT5's revision without treating fetched account totals as controller edits. */
export function observeRemoteVersion(version: number) {
  if (!Number.isFinite(version) || version <= load().version) return;
  current = { ...load(), version };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** Publishes the config: saved on this device and pushed online for the simulator to read. */
export function publishConfig(patch: Partial<Config>, immediate = false) {
  const next = { ...load(), ...patch, version: load().version + 1, updatedAt: new Date().toISOString() };
  current = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
  for (const key of ACCOUNT_EDIT_FIELDS) if (patch[key] !== undefined) edits[key] = patch[key];
  setSync("saving");
  return queue.submit(submissionConfig(next, edits), immediate || "botRunning" in patch || "closeAllNonce" in patch);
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
  try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; }
}
export function addHistory(r: Omit<HistoryRow, "id" | "at">) {
  const rows = [{ ...r, id: crypto.randomUUID(), at: new Date().toISOString() }, ...getHistory()];
  localStorage.setItem(HKEY, JSON.stringify(rows.slice(0, 100)));
  return rows;
}
export function useSyncStatus() {
  const [st, setSt] = useState(syncStatus.state);
  useEffect(() => { const l = () => setSt(syncStatus.state); syncStatus.listeners.add(l); return () => { syncStatus.listeners.delete(l); }; }, []);
  return st;
}
