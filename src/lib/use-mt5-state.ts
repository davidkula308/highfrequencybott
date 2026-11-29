import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { readMT5State } from "./sync.functions";
import { sessionPassword, observeRemoteVersion } from "./controller-store";
import { customerLicense } from "./customer-id";
import type { MT5State } from "./mt5-contract";

export function useMT5State(enabled: boolean, active: boolean) {
  const read = useServerFn(readMT5State);
  const [state, setState] = useState<MT5State | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active || state?.config.botRunning === true || (state?.positions.length ?? 0) > 0;
  const mounted = useRef(false);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const request = (async () => {
      try {
        const result = await read({ data: { ...customerLicense.get(), password: sessionPassword.get() } });
        if (!mounted.current) return false;
        if (!result.ok) { setConnected(false); setError(result.error); return false; }
        setState(result.state); setConnected(true); setError("");
        observeRemoteVersion(result.state.config.version ?? 0);
        return true;
      } catch {
        if (mounted.current) { setConnected(false); setError("Connection lost — reconnecting"); }
        return false;
      } finally { inFlight.current = null; }
    })();
    inFlight.current = request;
    return request;
  }, [read]);
  useEffect(() => {
    if (!enabled) { setConnected(false); setState(null); return; }
    mounted.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const poll = async () => {
      const ok = await refresh();
      if (!cancelled) timer = setTimeout(poll, ok && activeRef.current ? 300 : 1500);
    };
    void poll();
    return () => { cancelled = true; mounted.current = false; clearTimeout(timer); };
  }, [enabled, refresh]);
  return { state, error, connected, refresh };
}