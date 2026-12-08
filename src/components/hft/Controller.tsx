import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useMT5State } from "@/lib/use-mt5-state";
import { startSettings, COMMAND_RETRY_WAITS_MS, ACCOUNT_EDIT_FIELDS, MT5_REPORTED_FIELDS } from "@/lib/mt5-contract";
import { Button } from "@/components/ui/button";
import { SYMBOLS, BROKERS } from "@/lib/symbols";
import { allowedLot, DEFAULT_MIN_LOT } from "@/lib/deriv";
import { useDerivQuotes } from "@/lib/use-deriv-quotes";
import { DerivQuotes } from "./DerivQuotes";
import { useConfig, addHistory, hydrateConfig, adoptSharedSettings, sharedSettingsNewer, marketOf, resetControllerSession, sessionPassword, useSyncStatus, type Config, type ThemeMode } from "@/lib/controller-store";
import { customerLicense, customerId } from "@/lib/customer-id";
import { loadRemoteConfig, changePassword, lockCustomerSetup } from "@/lib/sync.functions";
import { readSaved, writeSaved, dropSaved, whenSavedDataReady, savedKeys, type SavedSetup } from "@/lib/saved-data";
import { SimulatorLink } from "./SimulatorLink";
import { InstallButton } from "./InstallButton";
import logo from "@/assets/logo.png";
import { growthReached, clampLosses, paceAction, paceAllowed } from "@/lib/trade-engine";
import { LicenseManager } from "./LicenseManager";
import { MyLicense } from "./MyLicense";

const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/,/g, " ");
const APP_VERSION = "v3.0.0";

function Opt({ on, title, sub, onClick }: { on: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`opt ${on ? "opt-on" : ""}`}>
      <div className="font-bold">{title}</div>
      <div className={`text-sm ${on ? "" : "text-muted-foreground"}`}>{sub}</div>
    </button>
  );
}
function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 mt-4 font-medium text-muted-foreground">{children}</div>;
}
function Stat({ label, value, tone }: { label: string; value: string; tone?: "primary" }) {
  return (
    <div className="rounded-xl border border-border bg-muted px-4 py-3">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`font-mono text-xl ${tone === "primary" ? "text-primary" : ""}`}>{value}</div>
    </div>
  );
}
function ThemePicker({ value, onChange, darkSub, lightSub }: { value: ThemeMode; onChange: (t: ThemeMode) => void; darkSub: string; lightSub: string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Opt on={value === "auto"} title="📱 Auto" sub="Device Theme" onClick={() => onChange("auto")} />
      <Opt on={value === "dark"} title="🌙 Dark" sub={darkSub} onClick={() => onChange("dark")} />
      <Opt on={value === "light"} title="☀️ Light" sub={lightSub} onClick={() => onChange("light")} />
    </div>
  );
}

export function Controller() {
  const { cfg, update, ready } = useConfig();
  const losses = clampLosses(cfg.lossesPerGroup);
  const [locked, setLocked] = useState(true);
  const [otaSignal, setOtaSignal] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const [pairingSaved, setPairingSaved] = useState(false);
  const [licOpen, setLicOpen] = useState(false);
  const sync = useSyncStatus();
  const loadFn = useServerFn(loadRemoteConfig);
  const changeFn = useServerFn(changePassword);
  const lockFn = useServerFn(lockCustomerSetup);
  const [unlockPw, setUnlockPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("Deposit-USDT(SOL)");
  const [draft, setDraft] = useState<Config>(cfg);
  const [checking, setChecking] = useState(false);
  const [commands, setCommands] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const accountDirty = useRef(new Set<string>());
  // Another device on the same customer saved newer settings: copy them here so both screens match.
  const mirroring = useRef(false);
  const mirror = (savedAt: string) => {
    if (mirroring.current || !sharedSettingsNewer(savedAt)) return;
    mirroring.current = true;
    void (async () => {
      try {
        const r = await loadFn({ data: { ...customerLicense.get(), password: "" } });
        if (r.ok) { const changed = adoptSharedSettings(JSON.parse(r.config || "{}")); if (Object.keys(changed).length) setDraft((d) => ({ ...d, ...changed })); }
      } catch { /* the next reading tries again */ } finally { mirroring.current = false; }
    })();
  };
  const { state: mt5, connected, linkLost, error: connectionError, refresh } = useMT5State(!locked, cfg.botRunning, mirror);
  const market = marketOf(cfg.symbol, cfg.market);
  const deriv = useDerivQuotes(!locked && market === "deriv");
  const derivSym = deriv.symbols.find((s) => s.name === cfg.symbol);
  const derivQuote = derivSym ? deriv.quotes[derivSym.code] : undefined;
  const sym = SYMBOLS.find((s) => s.code === cfg.symbol) ?? derivSym ?? { digits: 2, pip: 0.01 };
  const minLot = derivSym?.minLot ?? DEFAULT_MIN_LOT;
  const quote = mt5?.prices.find((p) => p.symbol === cfg.symbol) ?? derivQuote;
  const live = quote?.bid ?? null;
  const sim = quote?.ask ?? null;
  const positions = mt5?.positions ?? [];
  const floating = mt5?.account.profit ?? 0;
  const balance = mt5?.account.balance;
  const equity = mt5?.account.equity;
  const actualRunning = mt5?.config.botRunning ?? false;
  const value = (n: number | undefined) => n === undefined ? "…" : fmt(n);
  const stoppingForGrowth = useRef(false);

  useEffect(() => { if (ready) setDraft(cfg); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // A setting changed in MT5 (or on another device) replaces only that one field being edited here.
  const reported = useRef<Record<string, unknown>>({});
  useEffect(() => {
    const changed: Record<string, unknown> = {};
    for (const key of MT5_REPORTED_FIELDS) if (reported.current[key] !== cfg[key]) { changed[key] = cfg[key]; reported.current[key] = cfg[key]; }
    if (Object.keys(changed).length) setDraft((d) => ({ ...d, ...changed }) as Config);
  }, [cfg]);

  useEffect(() => {
    let cancelled = false;
    // A saved setup is never dropped because the server could not be reached: keep retrying.
    // Only a real answer from the server (unlock needed, license rejected) shows the unlock form.
    const restore = async () => {
      // Reopen: a setup this device already unlocked shows at once with its saved data, then is
      // re-verified in the background; the server still decides whether access continues.
      await whenSavedDataReady();
      if (cancelled) return;
      const id = customerId.get();
      const saved = readSaved<SavedSetup>(savedKeys.setup(id));
      if (saved) { setPairingSaved(saved.hasPairing === true); setLocked(false); setRestoring(false); }
      for (let wait = 1000; !cancelled; wait = Math.min(wait * 2, 15_000)) {
        let retry = false;
        try {
          const result = await loadFn({ data: { ...customerLicense.get(), password: "" } });
          if (cancelled) return;
          if (result.ok) {
            const remote = JSON.parse(result.config || "{}") as Partial<Config>;
            hydrateConfig(remote); setDraft((d) => ({ ...d, ...remote }));
            sessionPassword.set(""); setPairingSaved(result.hasPairing); setLocked(false);
            writeSaved<SavedSetup>(savedKeys.setup(id), { hasPairing: result.hasPairing });
            break;
          }
          retry = result.temporary === true;
          if (!retry) { dropSaved(savedKeys.setup(id)); dropSaved(savedKeys.mt5(id)); setLocked(true); }
        } catch { retry = true; }
        if (!retry || cancelled) break;
        setReconnecting(true);
        await new Promise((done) => setTimeout(done, wait));
      }
      if (!cancelled) setRestoring(false);
    };
    void restore();
    return () => { cancelled = true; };
  }, [loadFn]);

  async function command(patch: Partial<Config>, message: string) {
    setCommands((n) => n + 1);
    try {
      // A busy or silent MT5 is not a failure: the same command is sent again by itself before anything is shown.
      for (let attempt = 0; ; attempt++) {
        const result = await update(patch, true);
        if (result.ok && result.delivered === "sent") { if (message) toast.success(message); await refresh(); return true; }
        const wait = "temporary" in result && result.temporary === true ? COMMAND_RETRY_WAITS_MS[attempt] : undefined;
        if (wait === undefined) {
          toast.error("error" in result && typeof result.error === "string" && result.error ? result.error : "MT5 did not acknowledge this command. Check the connection.");
          return false;
        }
        await new Promise((done) => setTimeout(done, wait));
      }
    } finally { setCommands((n) => n - 1); }
  }

  useEffect(() => {
    if (!connected || balance === undefined || !actualRunning || stoppingForGrowth.current || !growthReached(cfg.growthTarget, cfg.growthBase, balance)) return;
    stoppingForGrowth.current = true;
    void command({ botRunning: false, pacePaused: false }, `Target reached: +$${fmt(balance - cfg.growthBase)} — MT5 acknowledged Stop`).finally(() => { stoppingForGrowth.current = false; });
  }, [connected, balance, actualRunning, cfg.growthTarget, cfg.growthBase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Growth pacing: rest (Stop) when growth is ahead of the chosen time, resume (Start) when the schedule catches up.
  const pacingOn = cfg.growthTarget > 0 && cfg.growthMinutes > 0;
  const paceWatch = (pacingOn && actualRunning) || cfg.pacePaused;
  const [paceTick, setPaceTick] = useState(0);
  const pacing = useRef(false);
  useEffect(() => {
    if (!paceWatch) return;
    const timer = setInterval(() => setPaceTick((n) => n + 1), 2000);
    return () => clearInterval(timer);
  }, [paceWatch]);
  useEffect(() => {
    if (!connected || balance === undefined || pacing.current || stoppingForGrowth.current) return;
    const action = paceAction({ target: cfg.growthTarget, minutes: cfg.growthMinutes, elapsedMs: Date.now() - cfg.paceStartedAt, growth: balance - cfg.growthBase, running: actualRunning, paused: cfg.pacePaused });
    if (action === "none") return;
    if (action === "finish") { void update({ pacePaused: false }); toast.success(`Target reached: +$${fmt(balance - cfg.growthBase)}`); return; }
    pacing.current = true;
    void command(action === "pause" ? { botRunning: false, pacePaused: true } : { botRunning: true, pacePaused: false }, "").finally(() => { pacing.current = false; });
  }, [paceTick, connected, balance, actualRunning, cfg.growthTarget, cfg.growthMinutes, cfg.paceStartedAt, cfg.growthBase, cfg.pacePaused]); // eslint-disable-line react-hooks/exhaustive-deps

  // Controller theme
  useEffect(() => {
    const apply = () => {
      const dark = cfg.ctrlTheme === "dark" || (cfg.ctrlTheme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [cfg.ctrlTheme]);

  const set = <K extends keyof Config>(k: K, v: Config[K]) => {
    if (ACCOUNT_EDIT_FIELDS.some((field) => field === k)) accountDirty.current.add(k);
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const live1 = <K extends keyof Config>(k: K, v: Config[K]) => { void update({ [k]: v } as Partial<Config>); setDraft((d) => ({ ...d, [k]: v })); };

  const customTiming = (cfg.profitSec ?? 0) > 0;
  const batch = cfg.openStyle === "batch";
  const num = (v: number, min: number, max: number, fallback: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : fallback));

  const statusTone = actualRunning ? "border-primary bg-primary-soft text-primary" : "border-success bg-success-soft text-success";

  if (restoring) return <div className="flex min-h-screen items-center justify-center text-muted-foreground" role="status">{reconnecting ? "Reconnecting to your saved setup… Check your internet connection." : "Restoring your setup…"}</div>;

  if (locked) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <form className="panel w-full max-w-sm space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setUnlocking(true);
          try {
            const r = await loadFn({ data: { ...customerLicense.get(), password: unlockPw } });
            if (!r.ok) { toast.error(r.error || "Wrong password or license"); return; }
            sessionPassword.set(unlockPw);
            const remote = JSON.parse(r.config || "{}") as Partial<Config>;
            if (Object.keys(remote).length) { hydrateConfig(remote); setDraft((d) => ({ ...d, ...remote })); }
            writeSaved<SavedSetup>(savedKeys.setup(customerId.get()), { hasPairing: r.hasPairing });
            setPairingSaved(r.hasPairing); setLocked(false); setUnlockPw("");
          } catch { toast.error("Could not reach the server"); } finally { setUnlocking(false); }
        }}>
          <img src={logo} alt="" className="mx-auto h-16 w-16 rounded-2xl" />
          <div className="text-center text-xl font-bold">🔒 Controller Locked</div>
          <input type="password" className="field" placeholder="Enter password..." value={unlockPw} onChange={(e) => setUnlockPw(e.target.value)} autoFocus />
          <button className="btn-primary w-full py-3" disabled={unlocking}>{unlocking ? "Checking…" : "Unlock"}</button>
        </form>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pb-16">
      {/* Header */}
      <section className="panel">
        <div className="flex items-center gap-4">
          <img src={logo} alt="High Frequency Chess Bot logo" className="h-14 w-14 rounded-xl" />
          <div>
            <h1 className="text-2xl font-black leading-tight">High Frequency Chess Bot</h1>
            <p className="text-muted-foreground">Real-Time HFT Bot & Profile Sync</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <span className={`chip ${statusTone}`}><span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-current" />{actualRunning ? "BOT RUNNING" : "BOT IDLE"}</span>
          <button className="chip" onClick={() => live1("ctrlTheme", cfg.ctrlTheme === "auto" ? "dark" : cfg.ctrlTheme === "dark" ? "light" : "auto")}>🌗 {(cfg.ctrlTheme[0] ?? "").toUpperCase() + cfg.ctrlTheme.slice(1)}</button>
          <button className="chip border-primary bg-primary-soft text-primary" onClick={() => document.getElementById("ota")?.scrollIntoView({ behavior: "smooth" })}>⬇️ Pull OTA</button>
          <span className={`chip text-sm ${sync === "error" ? "border-destructive text-destructive" : "text-muted-foreground"}`}>{sync === "saving" ? "⏳ Sending…" : sync === "error" ? "⚠️ Not acknowledged" : sync === "saved" ? "☁️ MT5 acknowledged" : "☁️ Awaiting delivery"}</span>
          <span className="chip font-mono text-sm">{customerId.get()}</span>
          <Button variant="outline" disabled={unlocking} onClick={async () => {
            setUnlocking(true);
            try { await lockFn(); const id = customerId.get(); dropSaved(savedKeys.setup(id)); dropSaved(savedKeys.mt5(id)); resetControllerSession(); setLocked(true); }
            catch { toast.error("Could not clear saved access. Check your connection and retry."); }
            finally { setUnlocking(false); }
          }}>🔒 Lock</Button>
        </div>
      </section>

      {/* Bot */}
      <section className="panel">
        <h2 className="text-2xl font-bold">⚡ High-Frequency Chasing Bot</h2>
        <p role="status" className={`mt-2 text-sm ${connected ? "text-success" : linkLost ? "text-destructive" : "text-muted-foreground"}`}>{connected ? "MT5 connected" : linkLost ? connectionError : mt5 ? (connectionError ? "Reconnecting… showing the last received values" : "MT5 link saved") : connectionError || "Connecting to MT5…"}</p>
        <p className="mt-1 text-muted-foreground">Real market prices + spread-tight entry (~{cfg.entryPips} pips from live price) that steps immediately to live Bid/Ask for fast blue scalps.</p>
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted p-4">
          <div><div className="text-sm text-muted-foreground">Live Spot Price</div><div className="font-mono text-lg">{live == null ? "…" : fmt(live, sym.digits)}</div></div>
          <div><div className="text-sm text-muted-foreground">Prices</div><div className="font-mono text-lg text-primary">{sim == null ? "…" : fmt(sim, sym.digits)}</div></div>
          <div><div className="text-sm text-muted-foreground">Price Offset</div><div className="font-mono text-lg">{live == null || sim == null ? "…" : `${Math.round((sim - live) / sym.pip)} pips`}</div></div>
        </div>

        <Label>Bot Execution Mode</Label>
        <div className="grid grid-cols-2 gap-2">
          <Opt on={cfg.execMode === "buy"} title="BUY ONLY" sub="Spread-tight below Bid" onClick={() => live1("execMode", "buy")} />
          <Opt on={cfg.execMode === "sell"} title="SELL ONLY" sub="Spread-tight above Ask" onClick={() => live1("execMode", "sell")} />
          <Opt on={cfg.execMode === "both"} title="BOTH SIDES" sub="Random Buy or Sell" onClick={() => live1("execMode", "both")} />
          <Opt on={cfg.execMode === "candle"} title="AUTO CANDLE" sub="Match green/red bar" onClick={() => live1("execMode", "candle")} />
          <div className="col-span-2"><Opt on={cfg.execMode === "winlose"} title={`WIN & LOSE (${6 - losses}W : ${losses}L)`} sub={`${losses} small ${losses === 1 ? "loss" : "losses"} in every 6 trades (Realistic Net Profit)`} onClick={() => live1("execMode", "winlose")} /></div>
        </div>

        <Label>Bot Outcome Realism (Win / Loss Ratio)</Label>
        <div className="grid grid-cols-2 gap-2">
          <Opt on={cfg.outcome === "win"} title="100% WIN ONLY" sub="Every trade closes in blue profit" onClick={() => live1("outcome", "win")} />
          <Opt on={cfg.outcome === "winlose"} title={`WIN & LOSE (${6 - losses}W : ${losses}L)`} sub={`${losses} small ${losses === 1 ? "loss" : "losses"} in every 6 trades`} onClick={() => live1("outcome", "winlose")} />
        </div>

        <Label>Losses in Every 6 Trades (WIN &amp; LOSE)</Label>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((v) => <button key={v} aria-pressed={losses === v} aria-label={`${v} losses in every 6 trades`} className={`chip ${losses === v ? "border-primary bg-primary-soft text-primary" : ""}`} onClick={() => live1("lossesPerGroup", v)}>{v}</button>)}
        </div>

        <Label>Instrument Symbol</Label>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <Opt on={market === "standard"} title="CURRENT PAIRS" sub="Gold, crypto and forex" onClick={() => { void update({ market: "standard", ...(SYMBOLS.some((s) => s.code === cfg.symbol) ? {} : { symbol: "XAUUSD" }) }); }} />
          <Opt on={market === "deriv"} title="DERIV VOLATILITY" sub="Live Deriv indices" onClick={() => live1("market", "deriv")} />
        </div>
        {market === "standard" ? (
          <select className="field" value={cfg.symbol} onChange={(e) => live1("symbol", e.target.value)}>
            {SYMBOLS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
          </select>
        ) : (
          <DerivQuotes feed={deriv} selected={cfg.symbol} onSelect={(name) => {
            const min = deriv.symbols.find((s) => s.name === name)?.minLot ?? DEFAULT_MIN_LOT;
            const lot = allowedLot(draft.lot, min);
            setDraft((d) => ({ ...d, lot }));
            void update({ market: "deriv", symbol: name, ...(lot !== cfg.lot ? { lot } : {}) });
          }} />
        )}

        <Label>Lot Volume per Trade{market === "deriv" && derivSym ? ` (minimum ${minLot} for ${derivSym.name})` : ""}</Label>
        <input aria-label="Lot volume per trade" type="number" step="any" min={minLot} className="field" value={draft.lot} onChange={(e) => set("lot", +e.target.value)} onBlur={() => { const lot = allowedLot(draft.lot, minLot); setDraft((d) => ({ ...d, lot })); void update({ lot }); }} />
        <Label>Entry Distance (Pips)</Label>
        <input type="number" step="0.1" min="0" className="field" value={draft.entryPips} onChange={(e) => set("entryPips", +e.target.value)} onBlur={() => update({ entryPips: draft.entryPips })} />
        <div className="grid grid-cols-2 gap-2">
          <div><Label>{cfg.continuity === "single" ? "Single Run Trade Count" : "Maximum Open Trades in Rolling (1–100)"}</Label><input aria-label={cfg.continuity === "single" ? "Single run trade count" : "Maximum open trades in rolling"} type="number" min="1" max="100" step="1" className="field" value={draft.tradesPerWave} onChange={(e) => set("tradesPerWave", +e.target.value)} onBlur={() => { const count = Math.round(num(draft.tradesPerWave, 1, 100, 6)); setDraft((d) => ({ ...d, tradesPerWave: count })); void update({ tradesPerWave: count }); }} /></div>
          <div><Label>Cooldown (sec)</Label><input type="number" min="0" className="field" value={draft.cooldownSec} onChange={(e) => set("cooldownSec", +e.target.value)} onBlur={() => update({ cooldownSec: Math.max(0, draft.cooldownSec) })} /></div>
          <div><Label>Single Run Hold (sec)</Label><input type="number" min="1" className="field" value={draft.holdSec} onChange={(e) => set("holdSec", +e.target.value)} onBlur={() => update({ holdSec: Math.max(1, draft.holdSec) })} /></div>
          <div><Label>Start At (optional)</Label><input type="time" className="field" value={draft.startTime} onChange={(e) => live1("startTime", e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Pair Interval (sec)</Label><input aria-label="Pair interval seconds" type="number" min="0" step="0.1" className="field" value={draft.groupIntervalSec} onChange={(e) => set("groupIntervalSec", +e.target.value)} onBlur={() => update({ groupIntervalSec: Math.max(0, draft.groupIntervalSec) })} /></div>
          <div><Label>Min Profit / 0.01 Lot ($)</Label><input aria-label="Minimum profit per 0.01 lot" type="number" min="0" step="0.1" className="field" value={draft.profitMin} onChange={(e) => set("profitMin", +e.target.value)} onBlur={() => update({ profitMin: Math.max(0, draft.profitMin), profitMax: Math.max(draft.profitMin, draft.profitMax) })} /></div>
          <div><Label>Max Profit / 0.01 Lot ($)</Label><input aria-label="Maximum profit per 0.01 lot" type="number" min={draft.profitMin} step="0.1" className="field" value={draft.profitMax} onChange={(e) => set("profitMax", +e.target.value)} onBlur={() => update({ profitMax: Math.max(draft.profitMin, draft.profitMax) })} /></div>
        </div>
        <Label>Wave Continuity</Label>
        <select className="field" value={cfg.continuity} onChange={(e) => live1("continuity", e.target.value as Config["continuity"])}>
          <option value="continuous">Continuous HFT Waves</option>
          <option value="single">Single Wave Only</option>
        </select>
        <p className="mt-2 text-sm text-muted-foreground">Rolling limit: replace trades as they close, keeping no more than the chosen count open at once. MT5 must support this limit to enforce it. Single runs use the count, hold time and cadence above; Batch uses its separate size below.</p>

        <h3 className="mt-6 text-xl font-bold">Execution settings</h3>
        <p className="mt-1 text-sm text-muted-foreground">Shared with MetaTrader 5 Admin: a change made in either place controls the same account.</p>
        <Label>Opening Mode</Label>
        <div className="grid grid-cols-2 gap-2">
          <Opt on={!batch} title="ROLLING" sub="Replace closed trades, up to your limit" onClick={() => live1("openStyle", "rolling")} />
          <Opt on={batch} title="BATCH" sub="Open together, wait to close" onClick={() => live1("openStyle", "batch")} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2"><Label>Trades per Batch (1–50)</Label><input aria-label="Trades per batch" type="number" min="1" max="50" step="1" className="field" value={draft.batchSize ?? 6} onChange={(e) => set("batchSize", +e.target.value)} onBlur={() => update({ batchSize: Math.round(num(draft.batchSize ?? 6, 1, 50, 6)) })} /></div>
          <div><Label>Cooldown After N Trades (0 = off)</Label><input aria-label="Cooldown after opened trades" type="number" min="0" max="1000" step="1" className="field" value={draft.cooldownAfter ?? 0} onChange={(e) => set("cooldownAfter", +e.target.value)} onBlur={() => update({ cooldownAfter: Math.round(num(draft.cooldownAfter ?? 0, 0, 1000, 0)) })} /></div>
          <div><Label>Cooldown Duration (sec)</Label><input aria-label="Cooldown duration seconds" type="number" min="0" max="3600" step="0.5" className="field" value={draft.cooldownAfterSec ?? 7} onChange={(e) => set("cooldownAfterSec", +e.target.value)} onBlur={() => update({ cooldownAfterSec: num(draft.cooldownAfterSec ?? 7, 0, 3600, 7) })} /></div>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">The cooldown pauses new entries only; open trades keep moving and closing.</p>
        <Label>Trade Timing</Label>
        <div className="grid grid-cols-2 gap-2">
          <Opt on={!customTiming} title="AUTOMATIC" sub="MT5 chooses the timing" onClick={() => live1("profitSec", 0)} />
          <Opt on={customTiming} title="CUSTOM" sub="Set loss and profit seconds" onClick={() => {
            const next = { lossSec: num(draft.lossSec ?? 1, 0, 3600, 1), profitSec: (draft.profitSec ?? 0) > 0 ? num(draft.profitSec ?? 2, 0.1, 3600, 2) : 2 };
            void update(next); setDraft((d) => ({ ...d, ...next }));
          }} />
        </div>
        {customTiming && <div className="grid grid-cols-2 gap-2">
          <div><Label>Seconds in Loss</Label><input aria-label="Seconds in loss" type="number" min="0" max="3600" step="0.1" className="field" value={draft.lossSec ?? 0} onChange={(e) => set("lossSec", +e.target.value)} onBlur={() => update({ lossSec: num(draft.lossSec ?? 0, 0, 3600, 0) })} /></div>
          <div><Label>Seconds in Profit Before Closing</Label><input aria-label="Seconds in profit before closing" type="number" min="0.1" max="3600" step="0.1" className="field" value={draft.profitSec ?? 2} onChange={(e) => set("profitSec", +e.target.value)} onBlur={() => update({ profitSec: num(draft.profitSec ?? 2, 0.1, 3600, 2) })} /></div>
        </div>}

        <Label>🎯 Expected Account Growth ($, 0 = no limit)</Label>
        <div className="flex flex-wrap gap-2">
          {[100, 200, 500].map((v) => <button key={v} className={`chip ${cfg.growthTarget === v ? "border-primary bg-primary-soft text-primary" : ""}`} onClick={() => live1("growthTarget", v)}>+${v}</button>)}
          <button className="chip" onClick={() => live1("growthTarget", 0)}>Off</button>
        </div>
        <input type="number" min="0" step="1" className="field mt-2" value={draft.growthTarget} onChange={(e) => set("growthTarget", +e.target.value)} onBlur={() => update({ growthTarget: Math.max(0, draft.growthTarget || 0) })} />
        <Label>⏱ Reach the Target In (slower, steadier growth)</Label>
        <div className="flex flex-wrap gap-2">
          {[15, 30, 45].map((m) => <button key={m} aria-pressed={cfg.growthMinutes === m} className={`chip ${cfg.growthMinutes === m ? "border-primary bg-primary-soft text-primary" : ""}`} onClick={() => live1("growthMinutes", m)}>{m} min</button>)}
          <button className={`chip ${cfg.growthMinutes === 0 ? "border-primary bg-primary-soft text-primary" : ""}`} aria-pressed={cfg.growthMinutes === 0} onClick={() => live1("growthMinutes", 0)}>Off</button>
        </div>
        <input aria-label="Custom minutes to reach the target" type="number" min="0" max="1440" step="1" placeholder="Custom minutes" className="field mt-2" value={draft.growthMinutes || ""} onChange={(e) => set("growthMinutes", +e.target.value)} onBlur={() => update({ growthMinutes: Math.round(num(draft.growthMinutes, 0, 1440, 0)) })} />
        <p className="mt-2 text-sm text-muted-foreground">The bot rests whenever profit runs ahead of this time and resumes by itself, so the target is reached at about the time you chose. Keep this app open while it runs.</p>
        <Label>⏸ Rest Between Trades</Label>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Rest After This Many Trades (0 = off)</Label><input aria-label="Rest after this many trades" type="number" min="0" max="1000" step="1" className="field" value={draft.cooldownAfter ?? 0} onChange={(e) => set("cooldownAfter", +e.target.value)} onBlur={() => update({ cooldownAfter: Math.round(num(draft.cooldownAfter ?? 0, 0, 1000, 0)) })} /></div>
          <div><Label>Rest For (sec)</Label><input aria-label="Rest length seconds" type="number" min="0" max="3600" step="0.5" className="field" value={draft.cooldownAfterSec ?? 7} onChange={(e) => set("cooldownAfterSec", +e.target.value)} onBlur={() => update({ cooldownAfterSec: num(draft.cooldownAfterSec ?? 7, 0, 3600, 7) })} /></div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted p-4 text-sm">
          <div><div className="text-muted-foreground">Account</div><div className="font-mono">{mt5?.account.login ?? "…"} · {mt5?.account.name ?? "…"}</div></div>
          <div><div className="text-muted-foreground">Balance</div><div className="font-mono">${value(balance)}</div></div>
          <div><div className="text-muted-foreground">Equity</div><div className="font-mono">${value(equity)}</div></div>
          <div><div className="text-muted-foreground">Current Profit</div><div className={`font-mono ${floating >= 0 ? "text-primary" : "text-destructive"}`}>{floating >= 0 ? "+" : "-"}${fmt(Math.abs(floating))}</div></div>
          {cfg.growthTarget > 0 && (() => { const g = ((actualRunning || cfg.pacePaused) && balance !== undefined ? balance - cfg.growthBase : 0); return (
            <div className="col-span-2"><div className="text-muted-foreground">Growth progress: {g >= 0 ? "+" : "-"}${fmt(Math.abs(g))} / +${fmt(cfg.growthTarget)}</div>
              <div className="mt-1 h-2 rounded-full bg-border"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, (g / cfg.growthTarget) * 100))}%` }} /></div></div>); })()}
          {pacingOn && (actualRunning || cfg.pacePaused) && <div className="col-span-2 text-muted-foreground" role="status">{cfg.pacePaused ? "⏸ Resting to keep to your time — resumes by itself" : "▶ Trading on schedule"} · {Math.min(cfg.growthMinutes, Math.floor((Date.now() - cfg.paceStartedAt) / 60_000))} of {cfg.growthMinutes} min · on-schedule profit +${fmt(paceAllowed(cfg.growthTarget, cfg.growthMinutes, Date.now() - cfg.paceStartedAt))}</div>}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Button className="h-auto whitespace-normal py-3" disabled={commands > 0 || actualRunning || !connected || balance === undefined} onClick={() => { if (balance !== undefined) void command({ ...startSettings(cfg, draft, balance, minLot), growthMinutes: Math.round(num(draft.growthMinutes, 0, 1440, 0)), paceStartedAt: Date.now(), pacePaused: false }, "MT5 acknowledged Start"); }}>▶ Start HFT Bot</Button>
          <Button variant="secondary" className="h-auto whitespace-normal py-3" onClick={() => { void command({ botRunning: false, pacePaused: false }, "MT5 acknowledged Stop"); }}>⏹ Stop Bot</Button>
          <Button className="btn-success h-auto whitespace-normal py-3" onClick={() => { void command({ closeAllNonce: cfg.closeAllNonce + 1 }, "MT5 acknowledged Close All"); }}>💰 Close All Profit</Button>
        </div>

        <div className="mt-4 flex items-start justify-between gap-2">
          <h3 className="text-xl font-bold">Live Positions ({positions.length})</h3>
          <div className="text-right text-sm text-muted-foreground">Closed P/L: ${value(mt5?.account.closedProfit)}</div>
        </div>
        {positions.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No open positions. Tap "Start HFT Bot" to launch a wave.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {positions.map((p) => {
              const pl = p.profit;
              return (
                <li key={p.ticket} className="flex items-center justify-between px-3 py-2 font-mono text-sm">
                  <span><b className={p.type.toLowerCase() === "buy" ? "text-primary" : "text-destructive"}>{p.type.toLowerCase()} {p.volume}</b> {p.symbol} @ {fmt(p.openPrice, sym.digits)}</span>
                  <span className={pl === undefined || pl >= 0 ? "text-primary" : "text-destructive"}>{value(pl)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Account */}
      <section className="panel">
        <h2 className="text-2xl font-bold">🎨 Logo, Account & Balance</h2>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Stat label="Balance" value={value(balance)} />
          <Stat label="Equity" value={value(equity)} />
          <Stat label="Floating P/L" value={mt5 ? fmt(floating) : "…"} tone="primary" />
          <Stat label="Free Margin" value={value(mt5?.account.freeMargin)} />
        </div>
        <Label>🎨 Theme (All Pages)</Label>
        <ThemePicker value={cfg.simTheme} onChange={(t) => live1("simTheme", t)} darkSub="Black MT5 UI" lightSub="White MT5 UI" />
        <Label>🖥️ Controller Dashboard Theme</Label>
        <ThemePicker value={cfg.ctrlTheme} onChange={(t) => live1("ctrlTheme", t)} darkSub="Dark Panel" lightSub="Light Panel" />

        <Label>💵 Deposit, Withdrawal & Reset to $0.00 (MT5 History)</Label>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <button className="w-full rounded-xl border border-destructive bg-destructive-soft py-2 font-bold text-destructive" onClick={async () => { if (confirm("Reset account balance to $0.00?")) { if (await command({ balance: 0 }, "MT5 acknowledged account reset")) { setDraft((d) => ({ ...d, balance: 0 })); addHistory({ type: "reset", amount: 0, note: "Reset" }); } } }}>⟲ Reset Account Size to $0.00</button>
          <div className="grid grid-cols-2 gap-2">
            <input className="field" inputMode="decimal" placeholder="Amount (e.g. 97.5)" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <input className="field" placeholder="Deposit-USDT(SOL)" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["deposit", "withdrawal"] as const).map((t) => (
              <button key={t} className={`${t === "deposit" ? "btn-primary" : "btn-danger"} py-3`} onClick={async () => {
                const a = parseFloat(amount);
                if (!(a > 0)) { toast.error("Enter a valid amount"); return; }
                if (!connected || balance === undefined || !mt5) { toast.error("Wait for the MT5 account reading"); return; }
                if (t === "withdrawal" && a > balance) { toast.error("Not enough balance"); return; }
                const bal = +(balance + (t === "deposit" ? a : -a)).toFixed(2);
                if (!(await command({ balance: bal, ...(t === "deposit" ? { historyDeposit: +(mt5.account.deposit + a).toFixed(2) } : {}) }, `MT5 acknowledged ${t}`))) return;
                setDraft((d) => ({ ...d, balance: bal }));
                addHistory({ type: t, amount: a, note }); setAmount("");
                toast.success(`${t === "deposit" ? "Deposited" : "Withdrew"} $${fmt(a)}`);
              }}>{t === "deposit" ? "➕ Deposit" : "➖ Withdrawal"}</button>
            ))}
          </div>
        </div>

        <Label>Left Menu Logo (Preset, Text, Colors or Custom Image)</Label>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex gap-2">
            <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-foreground/30 text-sm font-bold" style={{ background: draft.logoBg, color: draft.logoFg }}>
              {draft.logoImage ? <img src={draft.logoImage} alt="Broker logo" className="h-full w-full object-contain" /> : draft.logoText}
            </div>
            <select className="field" value="" onChange={(e) => { const b = BROKERS.find((x) => x.name === e.target.value); if (b) setDraft((d) => ({ ...d, logoText: b.text, logoBg: b.bg, logoFg: b.fg, logoImage: "", company: b.company, server: b.server })); }}>
              <option value="">-- Choose Broker Preset --</option>
              {BROKERS.map((b) => <option key={b.name}>{b.name}</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            <input className="field" value={draft.logoText} onChange={(e) => set("logoText", e.target.value)} placeholder="Logo text" />
            <input type="color" aria-label="Logo background" className="h-12 w-14 shrink-0 rounded-md border border-border" value={draft.logoBg} onChange={(e) => set("logoBg", e.target.value)} />
            <input type="color" aria-label="Logo text colour" className="h-12 w-14 shrink-0 rounded-md border border-border" value={draft.logoFg} onChange={(e) => set("logoFg", e.target.value)} />
          </div>
          <div className="flex gap-2">
            <input className="field" placeholder="Paste image URL or data" value={draft.logoImage.startsWith("data:") ? "(uploaded image)" : draft.logoImage} onChange={(e) => set("logoImage", e.target.value)} />
            <button className="chip shrink-0" onClick={async () => { try { set("logoImage", (await navigator.clipboard.readText()).trim()); } catch { toast.error("Clipboard not available"); } }}>📋 Paste</button>
            <button className="chip shrink-0" onClick={() => fileRef.current?.click()}>🖼️ Upload</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 500_000) { toast.error("Image must be under 500 KB"); return; } const r = new FileReader(); r.onload = () => set("logoImage", String(r.result)); r.readAsDataURL(f); }} />
          </div>
          <button className="chip text-destructive" aria-label="Remove logo image" onClick={() => set("logoImage", "")}>✕</button>
        </div>

        <Label>Account Name</Label>
        <input className="field" value={draft.accountName} onChange={(e) => set("accountName", e.target.value)} />
        <Label>Broker Company Name</Label>
        <input className="field" value={draft.company} onChange={(e) => set("company", e.target.value)} />
        <Label>Account Login & Server</Label>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" value={draft.login} onChange={(e) => set("login", e.target.value)} />
          <input className="field" value={draft.server} onChange={(e) => set("server", e.target.value)} placeholder="e.g. Exness-MT5Real" />
        </div>
        <Label>Account Email & Phone</Label>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="email" placeholder="Email" value={draft.email} onChange={(e) => set("email", e.target.value)} />
          <input className="field" placeholder="Phone" value={draft.phone} onChange={(e) => set("phone", e.target.value)} />
        </div>
        <Label>Balance (USD)</Label>
        <input className="field" type="number" step="0.01" value={draft.balance} onChange={(e) => set("balance", +e.target.value)} />
        <Label>Withdrawal Total (USD)</Label>
        <input className="field" type="number" value={draft.charge} onChange={(e) => set("charge", +e.target.value)} />
        <Label>History Deposit Row</Label>
        <input className="field" type="number" value={draft.historyDeposit} onChange={(e) => set("historyDeposit", +e.target.value)} />
        <Label>History Swap / Commission</Label>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="number" value={draft.swap} max="0" aria-label="History swap" onChange={(e) => set("swap", Math.min(0, +e.target.value))} />
          <input className="field" type="number" value={draft.commission} max="0" aria-label="History commission" onChange={(e) => set("commission", Math.min(0, +e.target.value))} />
        </div>
        <button className="btn-primary mt-4 w-full py-3" onClick={async () => {
          const { accountName, company, login, server, email, phone, balance, charge, historyDeposit, swap, commission, logoText, logoBg, logoFg, logoImage } = draft;
          const totals = { balance, charge, historyDeposit };
          const explicitTotals: Partial<Config> = {};
          for (const field of ACCOUNT_EDIT_FIELDS) if (accountDirty.current.has(field)) explicitTotals[field] = totals[field];
          if (await command({ accountName, company, login, server, email, phone, swap, commission, logoText, logoBg, logoFg, logoImage, ...explicitTotals }, "MT5 acknowledged changes")) accountDirty.current.clear();
        }}>💾 Save Changes</button>

        <hr className="my-5 border-border" />
        <Label>🔐 Change Controller Lock Password</Label>
        <div className="flex gap-2">
          <input type="password" className="field" placeholder="Enter new password..." value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          <button className="chip shrink-0" onClick={async () => { if (newPw.length < 4) { toast.error("At least 4 characters"); return; } const r = await changeFn({ data: { ...customerLicense.get(), password: sessionPassword.get(), next: newPw } }); if (!r.ok) { toast.error("Could not update password"); return; } sessionPassword.set(newPw); setNewPw(""); toast.success("Password updated"); }}>Update</button>
        </div>
        
      </section>

      <MyLicense />

      <section className="panel">
        <button className="btn-primary w-full py-3" onClick={() => setLicOpen(true)}>🛡️ License Management</button>
      </section>
      {licOpen && <LicenseManager onClose={() => setLicOpen(false)} />}

      <SimulatorLink saved={pairingSaved} linkLost={linkLost} connected={connected} retrying={connectionError !== ""} onPaired={() => { void refresh(); }} />

      <section id="ota" className="panel">
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-success" />
          <span className="font-bold text-muted-foreground">Current Version:</span>
          <span className="rounded-md border border-primary bg-primary-soft px-2 font-mono">{APP_VERSION}</span>
          <span className="font-mono text-primary">sync #{cfg.version}</span>
        </div>
        <p className="mt-1 font-mono text-sm text-muted-foreground">Last sync {new Date(cfg.updatedAt).getTime() ? new Date(cfg.updatedAt).toLocaleString() : "never"}</p>
        <button className="btn-primary mt-4 w-full py-3 text-lg" disabled={checking} onClick={async () => {
          setChecking(true); setOtaSignal((n) => n + 1);
          try { if (await refresh()) toast.success(`MT5 readings refreshed (${APP_VERSION}) — fetching app updates`); else toast.error("MT5 readings unavailable"); }
          finally { setChecking(false); }
        }}>{checking ? "Checking…" : "⬇️ CHECK & PULL OTA UPDATES"}</button>
        <button type="button" className="chip mt-3 w-full justify-center py-3" onClick={() => window.location.reload()}>🔄 Reload App to Latest Version</button>
      </section>

      <InstallButton fetchSignal={otaSignal} />
    </main>
  );
}
