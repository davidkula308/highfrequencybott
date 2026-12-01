import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { readMT5State } from "./sync.functions";
import { sessionPassword, observeRemoteVersion, observeRemoteSettings } from "./controller-store";
import { customerLicense } from "./customer-id";
import type { MT5State } from "./mt5-contract";

/** Wait before each retry after a failed reading: 1 s, 2 s, 5 s, then every 10 s. */
export const RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000] as const;

export function useMT5State(enabled: boolean, active: boolean) {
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
  const inFlight = useRef<Promise<boolean> | null>(null);
  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const request = (async () => {
      try {
        const result = await read({ data: { ...customerLicense.get(), password: sessionPassword.get() } });
        if (!mounted.current) return false;
        // The last good reading stays on screen while reconnecting.
        if (!result.ok) { failures.current += 1; setConnected(false); setLinkLost(result.linkLost === true); setError(result.error); return false; }
        failures.current = 0;
        setState(result.state); setConnected(true); setLinkLost(false); setError("");
        observeRemoteVersion(result.state.config.version ?? 0);
        observeRemoteSettings(result.state.config);
        return true;
      } catch {
        if (mounted.current) { failures.current += 1; setConnected(false); setError("Reconnecting to MT5…"); }
        return false;
      } finally { inFlight.current = null; }
    })();
    inFlight.current = request;
    return request;
  }, [read]);
  useEffect(() => {
    if (!enabled) { setConnected(false); setLinkLost(false); setState(null); return; }
    mounted.current = true;
    failures.current = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const poll = async () => {
      const ok = await refresh();
      if (cancelled) return;
      const retry = RETRY_DELAYS_MS[Math.min(Math.max(failures.current, 1), RETRY_DELAYS_MS.length) - 1] ?? 10_000;
      timer = setTimeout(poll, ok ? (activeRef.current ? 300 : 1500) : retry);
    };
    void poll();
    return () => { cancelled = true; mounted.current = false; clearTimeout(timer); };
  }, [enabled, refresh]);
  return { state, error, connected, linkLost, refresh };
}
