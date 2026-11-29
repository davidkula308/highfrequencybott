import { describe, it, expect } from "vitest";
import { isWinner, pickSide } from "@/lib/trade-engine";

describe("trade rules", () => {
  it("3W:1L makes exactly 1 loser in every 4 trades, never two losses in a row", () => {
    const r = Array.from({ length: 12 }, (_, i) => isWinner("winlose", "both", i));
    expect(r).toEqual([true, true, true, false, true, true, true, false, true, true, true, false]);
  });
  it("100% win never loses", () => {
    expect([0, 1, 2, 3, 4].every((i) => isWinner("win", "both", i))).toBe(true);
  });
  it("buy only always buys", () => {
    expect(pickSide("buy", -5)).toBe("BUY");
  });
});

import { growthReached as gr } from "@/lib/trade-engine";
describe("account growth target", () => {
  it("stops once balance grows by +$100", () => { expect(gr(100, 1000, 1100)).toBe(true); expect(gr(100, 1000, 1099.99)).toBe(false); });
  it("never stops when target is 0", () => { expect(gr(0, 1000, 5000)).toBe(false); });
});

import { holdMs, scalpProfit } from "@/lib/trade-engine";
describe("fast trades", () => {
  it("no trade lasts more than 3 seconds", () => {
    for (let i = 0; i < 200; i++) expect(holdMs(10)).toBeLessThanOrEqual(3000);
  });
  it("small lots close at 0.something profit", () => {
    for (let i = 0; i < 200; i++) { const p = scalpProfit(0.01); expect(p).toBeGreaterThan(0); expect(p).toBeLessThan(1); }
  });
});
