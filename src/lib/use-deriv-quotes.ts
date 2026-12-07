import { useEffect, useState } from "react";
import { DERIV_FEED, parseDerivSymbols, type DerivQuote, type DerivSymbol } from "./deriv";

export type DerivFeed = { symbols: DerivSymbol[]; quotes: Record<string, DerivQuote>; status: "loading" | "live" | "offline" };
const TICK_CHUNK = 40;
const IDLE: DerivFeed = { symbols: [], quotes: {}, status: "loading" };

/** Live Deriv index list and prices; reconnects by itself and only runs while the volatility market is shown. */
export function useDerivQuotes(enabled: boolean): DerivFeed {
  const [feed, setFeed] = useState<DerivFeed>(IDLE);
  useEffect(() => {
    if (!enabled) return;
    let closed = false;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let symbols: DerivSymbol[] = [];
    const quotes: Record<string, DerivQuote> = {};
    let dirty = false;
    // Dozens of indices tick every second: repaint twice a second, not on every tick.
    const flush = setInterval(() => { if (dirty) { dirty = false; setFeed({ symbols, quotes: { ...quotes }, status: "live" }); } }, 500);
    const connect = () => {
      if (closed) return;
      socket = new WebSocket(DERIV_FEED);
      socket.onopen = () => socket?.send(JSON.stringify({ active_symbols: "brief" }));
      socket.onmessage = (event) => {
        let message: Record<string, unknown>;
        try { message = JSON.parse(String(event.data)) as Record<string, unknown>; } catch { return; }
        if (message["msg_type"] === "active_symbols") {
          symbols = parseDerivSymbols(message["active_symbols"]);
          attempt = 0; dirty = true;
          // Deriv accepts at most 50 symbols per price request.
          const codes = symbols.map((s) => s.code);
          for (let i = 0; i < codes.length; i += TICK_CHUNK) socket?.send(JSON.stringify({ ticks: codes.slice(i, i + TICK_CHUNK), subscribe: 1 }));
        } else if (message["msg_type"] === "tick" && message["tick"] && typeof message["tick"] === "object") {
          const tick = message["tick"] as Record<string, unknown>;
          const code = tick["symbol"], bid = tick["bid"], ask = tick["ask"];
          if (typeof code !== "string" || typeof bid !== "number" || typeof ask !== "number") return;
          const before = quotes[code];
          quotes[code] = { bid, ask, dir: !before || bid === before.bid ? before?.dir ?? 0 : bid > before.bid ? 1 : -1 };
          dirty = true;
        }
      };
      socket.onclose = () => {
        if (closed) return;
        setFeed((now) => ({ ...now, status: "offline" }));
        retry = setTimeout(connect, Math.min(10_000, 1000 * 2 ** attempt++));
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => { closed = true; clearInterval(flush); clearTimeout(retry); socket?.close(); };
  }, [enabled]);
  return enabled ? feed : IDLE;
}
