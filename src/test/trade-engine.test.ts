import { describe, it, expect } from "vitest";
import { isWinner, pickSide } from "@/lib/trade-engine";

describe("trade rules", () => {
  it("WIN & LOSE closes 2 losses in every group of 6 by default", () => {
    const r = Array.from({ length: 12 }, (_, i) => isWinner("winlose", "both", i));
    expect(r).toEqual([true, true, false, true, true, false, true, true, false, true, true, false]);
  });
  it("the losses-per-group setting changes how many of each 6 trades lose", () => {
    for (const losses of [1, 2, 3, 4, 5]) {
      for (const start of [0, 6, 12]) {
        const group = Array.from({ length: 6 }, (_, i) => isWinner("winlose", "both", start + i, losses));
        expect(group.filter((win) => !win)).toHaveLength(losses);
      }
    }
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

import { paceAction, paceAllowed } from "@/lib/trade-engine";
import { submissionConfig } from "@/lib/mt5-contract";
import { DEFAULT_CONFIG } from "@/lib/controller-store";
describe("growth pacing over a chosen time", () => {
  const min = 60_000;
  const run = { target: 100, minutes: 30, running: true, paused: false };
  it("allows the target evenly across the chosen minutes", () => {
    expect(paceAllowed(100, 30, 15 * min)).toBe(50);
    expect(paceAllowed(100, 30, 90 * min)).toBe(100);
  });
  it("rests when profit runs ahead of the time and resumes when the time catches up", () => {
    expect(paceAction({ ...run, elapsedMs: 3 * min, growth: 40 })).toBe("pause");
    expect(paceAction({ ...run, elapsedMs: 15 * min, growth: 40 })).toBe("none");
    expect(paceAction({ ...run, running: false, paused: true, elapsedMs: 6 * min, growth: 40 })).toBe("none");
    expect(paceAction({ ...run, running: false, paused: true, elapsedMs: 12 * min, growth: 40 })).toBe("resume");
  });
  it("does not rest at the very start or when no time is chosen", () => {
    expect(paceAction({ ...run, elapsedMs: 0, growth: 0 })).toBe("none");
    expect(paceAction({ ...run, minutes: 0, elapsedMs: min, growth: 90 })).toBe("none");
  });
  it("never restarts a bot the customer stopped, and ends a rest once the target is reached", () => {
    expect(paceAction({ ...run, running: false, elapsedMs: 29 * min, growth: 10 })).toBe("none");
    expect(paceAction({ ...run, running: false, paused: true, elapsedMs: 5 * min, growth: 100 })).toBe("finish");
  });
  it("keeps pacing choices on this device, out of what MT5 receives", () => {
    const sent = submissionConfig({ ...DEFAULT_CONFIG, growthMinutes: 30, paceStartedAt: 5, pacePaused: true });
    for (const field of ["growthMinutes", "paceStartedAt", "pacePaused"]) expect(sent).not.toHaveProperty(field);
  });
});
