/** Deriv's public market-data feed: no login, read straight from the browser. */
export const DERIV_FEED = "wss://api.derivws.com/trading/v1/options/ws/public";

export type DerivSymbol = { code: string; name: string; pip: number; digits: number; minLot: number; open: boolean };
export type DerivQuote = { bid: number; ask: number; dir: 1 | -1 | 0 };

/** Deriv MT5 minimum volumes. The public feed does not publish them, so they follow Deriv's trading specifications (checked Oct 2026). */
const MIN_LOTS: Record<string, number> = {
  "Volatility 10 Index": 0.5, "Volatility 25 Index": 0.5, "Volatility 50 Index": 4, "Volatility 75 Index": 0.01, "Volatility 100 Index": 1,
  "Volatility 10 (1s) Index": 0.5, "Volatility 25 (1s) Index": 0.005, "Volatility 50 (1s) Index": 0.005, "Volatility 75 (1s) Index": 0.05,
  "Volatility 100 (1s) Index": 1, "Volatility 150 (1s) Index": 1, "Volatility 250 (1s) Index": 10,
  "Boom 300 Index": 0.5, "Crash 300 Index": 0.5, "Jump 100 Index": 0.1,
};
const FAMILY_MIN_LOTS: [RegExp, number][] = [[/^(Boom|Crash) /, 0.2], [/^Step Index/, 0.1]];
export const DEFAULT_MIN_LOT = 0.01;

export function derivMinLot(name: string) {
  return MIN_LOTS[name] ?? FAMILY_MIN_LOTS.find(([family]) => family.test(name))?.[1] ?? DEFAULT_MIN_LOT;
}

/** A lot below the instrument's minimum is raised to it, never sent as is. */
export function allowedLot(lot: number, minLot: number) {
  return Math.max(minLot, Number.isFinite(lot) ? lot : minLot);
}

/** Spread in points, as MT5 shows it. */
export function spreadPoints(bid: number, ask: number, pip: number) {
  return pip > 0 ? Math.max(0, Math.round((ask - bid) / pip)) : 0;
}

function field(row: Record<string, unknown>, ...names: string[]) {
  for (const name of names) { const value = row[name]; if (typeof value === "string" && value) return value; }
  return "";
}

/** Keeps only Deriv's synthetic (volatility-family) indices from the feed's symbol list. */
export function parseDerivSymbols(raw: unknown): DerivSymbol[] {
  if (!Array.isArray(raw)) return [];
  const out: DerivSymbol[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (row["market"] !== "synthetic_index") continue;
    const code = field(row, "underlying_symbol", "symbol");
    const name = field(row, "underlying_symbol_name", "display_name");
    const size = row["pip_size"] ?? row["pip"];
    const pip = typeof size === "number" && size > 0 && size < 1 ? size : 0.01;
    if (!code || !name) continue;
    out.push({ code, name, pip, digits: Math.max(0, Math.round(-Math.log10(pip))), minLot: derivMinLot(name), open: row["exchange_is_open"] !== 0 && row["is_trading_suspended"] !== 1 });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

export function searchDeriv(list: DerivSymbol[], text: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? list.filter((s) => words.every((w) => s.name.toLowerCase().includes(w) || s.code.toLowerCase().includes(w))) : list;
}
