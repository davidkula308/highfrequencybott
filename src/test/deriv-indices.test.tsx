import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowedLot, derivMinLot, parseDerivSymbols, searchDeriv, spreadPoints } from "@/lib/deriv";
import { DerivQuotes } from "@/components/hft/DerivQuotes";
import { startSettings, submissionConfig } from "@/lib/mt5-contract";
import { DEFAULT_CONFIG, adoptSharedSettings, hydrateConfig, marketOf, publishConfig, resetControllerSession, sharedSettingsNewer } from "@/lib/controller-store";

vi.mock("@/lib/sync.functions", () => ({ pushRemoteConfig: vi.fn(async () => ({ ok: true, delivered: "sent" })) }));

const feedRows = [
  { market: "synthetic_index", underlying_symbol: "R_75", underlying_symbol_name: "Volatility 75 Index", pip_size: 0.0001, exchange_is_open: 1 },
  { market: "synthetic_index", underlying_symbol: "BOOM1000", underlying_symbol_name: "Boom 1000 Index", pip_size: 0.001, exchange_is_open: 1 },
  { market: "forex", underlying_symbol: "frxEURUSD", underlying_symbol_name: "EUR/USD", pip_size: 0.00001 },
];

afterEach(() => { cleanup(); localStorage.clear(); });

describe("Deriv volatility indices", () => {
  it("lists only Deriv's synthetic indices, with price digits from the feed", () => {
    const list = parseDerivSymbols(feedRows);
    expect(list.map((s) => s.name)).toEqual(["Boom 1000 Index", "Volatility 75 Index"]);
    expect(list.find((s) => s.code === "R_75")?.digits).toBe(4);
    expect(searchDeriv(list, "vol 75").map((s) => s.code)).toEqual(["R_75"]);
  });
  it("reads the spread in points from live bid and ask", () => {
    expect(spreadPoints(41080.6836, 41088.6836, 0.0001)).toBe(80000);
    expect(spreadPoints(16355.33, 16355.493, 0.001)).toBe(163);
  });
  it("never trades an index below its minimum lot", () => {
    expect(derivMinLot("Volatility 50 Index")).toBe(4);
    expect(derivMinLot("Boom 1000 Index")).toBe(0.2);
    expect(allowedLot(0.01, 4)).toBe(4);
    expect(allowedLot(5, 4)).toBe(5);
    expect(startSettings({ ...DEFAULT_CONFIG, symbol: "Volatility 50 Index" }, { ...DEFAULT_CONFIG, lot: 0.01 }, 100, 4).lot).toBe(4);
  });
  it("keeps the market choice on this device, out of what MT5 receives", () => {
    expect(submissionConfig({ ...DEFAULT_CONFIG, market: "deriv" })).not.toHaveProperty("market");
  });
  it("shows live prices, spread and minimum lot, and selects the tapped index", () => {
    const pick = vi.fn();
    render(<DerivQuotes feed={{ symbols: parseDerivSymbols(feedRows), quotes: { R_75: { bid: 41080.6836, ask: 41088.6836, dir: 1 } }, status: "live" }} selected="" onSelect={pick} />);
    const row = screen.getByRole("button", { name: /Volatility 75 Index/ });
    expect(row).toHaveTextContent("Spread 80000 · Min lot 0.01");
    expect(row).toHaveTextContent("41080.6836");
    fireEvent.click(row);
    expect(pick).toHaveBeenCalledWith("Volatility 75 Index");
    fireEvent.change(screen.getByLabelText("Search Deriv indices"), { target: { value: "boom" } });
    expect(screen.queryByRole("button", { name: /Volatility 75 Index/ })).not.toBeInTheDocument();
  });
});

describe("devices on the same customer mirror each other", () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
    localStorage.setItem("hfcb.customer-id", "CUSTOMER-A"); localStorage.setItem("hfcb.license.key", "K"); localStorage.setItem("hfcb.device-id", "D");
    resetControllerSession();
    hydrateConfig({ symbol: "XAUUSD", lot: 0.01, updatedAt: "2026-12-07T09:00:00.000Z", version: 4 });
  });
  afterEach(() => { vi.useRealTimers(); });
  const other = { symbol: "Volatility 75 Index", lot: 0.05, lossesPerGroup: 3, balance: 999, botRunning: true, closeAllNonce: 9, version: 7, updatedAt: "2026-12-07T09:30:00.000Z", customerId: "CUSTOMER-A" };

  it("copies newer settings saved by the other device, but never its commands or account totals", () => {
    expect(sharedSettingsNewer(other.updatedAt)).toBe(true);
    const changed = adoptSharedSettings(other);
    expect(changed).toMatchObject({ symbol: "Volatility 75 Index", lot: 0.05, lossesPerGroup: 3, market: "deriv" });
    for (const field of ["balance", "botRunning", "closeAllNonce"]) expect(changed).not.toHaveProperty(field);
    expect(sharedSettingsNewer(other.updatedAt)).toBe(false);
    expect(marketOf("Volatility 75 Index", "standard")).toBe("deriv");
  });
  it("ignores an older copy and never overwrites an edit still being sent", () => {
    expect(adoptSharedSettings({ ...other, updatedAt: "2026-12-07T08:00:00.000Z" })).toEqual({});
    void publishConfig({ lot: 0.2 });
    expect(adoptSharedSettings({ ...other, updatedAt: "2026-12-07T11:00:00.000Z" })).toEqual({});
  });
});
