import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { readMT5State } from "./sync.functions";
import { sessionPassword, observeRemoteVersion, observeRemoteSettings } from "./controller-store";
import { customerLicense } from "./customer-id";
import { mt5StateSchema, type MT5State } from "./mt5-contract";
import { readSaved, writeSaved, savedKeys } from "./saved-data";

/** Wait before each retry after a failed reading: 1 s, 2 s, 5 s, then every 10 s. */
export const RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000] as const;
/** A reading that has not answered by now is abandoned so one stuck request can never stop the polling. */
export const READ_TIMEOUT_MS = 15_000;
/** MT5 must refuse the saved link this many readings in a row before the app asks for a new link code. */
export const LINK_REFUSALS_NEEDED = 3;

export function useMT5State(enabled: boolean, active: boolean, onSavedAt?: (savedAt: string) => void) {
  const savedAtRef = useRef(onSavedAt);
  savedAtRef.current = onSavedAt;
  const read = useServerFn(readMT5State);
  const [state, setState] = useState<MT5State | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  // True only when MT5 itself refused this customer's link; temporary failures never set it.
  const [linkLost, setLinkLost] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active || state?.config.botRunning === true || (state?.positions.length ?? 0) > 0;
  const mounted = useRef(false);
  const failures = useRef(0);
  const refusals = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    let request: Promise<boolean> | null = null;
    const current = () => mounted.current && inFlight.current === request;
    request = (async () => {
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          read({ data: { ...customerLicense.get(), password: sessionPassword.get() } }),
          new Promise<never>((_, reject) => { watchdog = setTimeout(() => reject(new Error("timeout")), READ_TIMEOUT_MS); }),
        ]);
        if (!current()) return false;
        // The last good reading stays on screen while reconnecting.
        if (!result.ok) {
          failures.current += 1;
          refusals.current = result.linkLost === true ? refusals.current + 1 : 0;
          setConnected(false); setLinkLost(refusals.current >= LINK_REFUSALS_NEEDED); setError(result.error);
          return false;
        }
        failures.current = 0; refusals.current = 0;
        setState(result.state); setConnected(true); setLinkLost(false); setError("");
        writeSaved(savedKeys.mt5(customerLicense.get().customerId), result.state);
        observeRemoteVersion(result.state.config.version ?? 0);
        observeRemoteSettings(result.state.config);
        if ("savedAt" in result && typeof result.savedAt === "string" && result.savedAt) savedAtRef.current?.(result.savedAt);
        return true;
      } catch {
        if (current()) { failures.current += 1; setConnected(false); setError("Reconnecting to MT5…"); }
        return false;
      } finally { clearTimeout(watchdog); if (inFlight.current === request) inFlight.current = null; }
    })();
    inFlight.current = request;
    return request;
  }, [read]);
  useEffect(() => {
    if (!enabled) { setConnected(false); setLinkLost(false); setState(null); return; }
    mounted.current = true;
    // Reopen: show this customer's last reading at once; the first poll below replaces it silently.
    const saved = mt5StateSchema.safeParse(readSaved(savedKeys.mt5(customerLicense.get().customerId)));
    if (saved.success) setState((now) => now ?? saved.data);
    failures.current = 0; refusals.current = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let waiting = false;
    const poll = async () => {
      waiting = false;
      const ok = await refresh();
      if (cancelled || waiting) return;
      const retry = RETRY_DELAYS_MS[Math.min(Math.max(failures.current, 1), RETRY_DELAYS_MS.length) - 1] ?? 10_000;
      waiting = true;
      timer = setTimeout(poll, ok ? (activeRef.current ? 300 : 1500) : retry);
    };
    // Coming back to the app or back online reconnects at once instead of waiting out a retry delay.
    const wake = () => {
      if (cancelled || document.visibilityState === "hidden" || !waiting) return;
      clearTimeout(timer);
      void poll();
    };
    void poll();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    return () => {
      cancelled = true; mounted.current = false; clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
    };
  }, [enabled, refresh]);
  return { state, error, connected, linkLost, refresh };
}
