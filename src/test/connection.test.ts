import { afterEach, describe, expect, it, vi } from "vitest";
import { DeliveryQueue, type DeliveryResult } from "@/lib/delivery-queue";
import { DEFAULT_CONFIG, mergeCustomerConfig } from "@/lib/controller-store";
import { accountEditMismatch, startSettings, submissionConfig, mt5StateSchema, isStaleSubmission, nextRevision, configSubmissionSchema } from "@/lib/mt5-contract";

const accepted: DeliveryResult = { ok: true, delivered: "sent" };
afterEach(() => vi.useRealTimers());

describe("MT5 commands", () => {
  it.each(["Start", "Stop", "Close All"])("sends %s immediately instead of waiting 400ms", async (command) => {
    vi.useFakeTimers();
    const send = vi.fn(async () => accepted);
    const queue = new DeliveryQueue<string>(send);
    void queue.submit("old settings");
    const result = queue.submit(command, true);
    expect(send).toHaveBeenCalledExactlyOnceWith(command);
    await expect(result).resolves.toEqual(accepted);
    await vi.advanceTimersByTimeAsync(400);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("keeps ordinary settings debounced for 400ms", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => accepted);
    const queue = new DeliveryQueue<string>(send);
    void queue.submit("old");
    void queue.submit("latest");
    await vi.advanceTimersByTimeAsync(399);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledExactlyOnceWith("latest");
  });
  it("finishes the older in-flight request before Stop and cancels older queued settings", async () => {
    vi.useFakeTimers();
    let finish: (r: DeliveryResult) => void = () => { throw new Error("No request"); };
    const send = vi.fn((data: string) => data === "in-flight" ? new Promise<DeliveryResult>((resolve) => { finish = resolve; }) : Promise.resolve(accepted));
    const queue = new DeliveryQueue(send);
    const first = queue.submit("in-flight", true);
    void queue.submit("obsolete");
    await vi.advanceTimersByTimeAsync(400);
    const stop = queue.submit("Stop", true);
    expect(send).toHaveBeenCalledTimes(1);
    finish(accepted);
    await first; await stop;
    expect(send.mock.calls.map(([d]) => d)).toEqual(["in-flight", "Stop"]);
  });
  it("does not report success before acknowledgement", async () => {
    let acknowledge: (r: DeliveryResult) => void = () => { throw new Error("No request"); };
    const queue = new DeliveryQueue(() => new Promise<DeliveryResult>((r) => { acknowledge = r; }));
    let completed = false;
    const result = queue.submit("Start", true).then((r) => { completed = r.ok && r.delivered === "sent"; });
    await Promise.resolve(); expect(completed).toBe(false);
    acknowledge(accepted); await result; expect(completed).toBe(true);
  });
});

describe("saved MT5 configuration", () => {
  it("defaults hold to 20 seconds", () => expect(DEFAULT_CONFIG.holdSec).toBe(20));
  it("defaults pair interval to 3 seconds", () => expect(DEFAULT_CONFIG.groupIntervalSec).toBe(3));
  it("defaults minimum profit per 0.01 lot to 0.6", () => expect(DEFAULT_CONFIG.profitMin).toBe(0.6));
  it("defaults maximum profit per 0.01 lot to 1.6", () => expect(DEFAULT_CONFIG.profitMax).toBe(1.6));
  it("starts with the latest selected lot and preserves trading settings while clearing scheduled start", () => {
    const cfg = { ...DEFAULT_CONFIG, symbol: "EURUSD", continuity: "single" as const, startTime: "23:59" };
    const draft = { ...cfg, lot: 0.03, tradesPerWave: 6, holdSec: 20, cooldownSec: 8 };
    expect(startSettings(cfg, draft, 1050)).toMatchObject({ lot: 0.03, symbol: "EURUSD", tradesPerWave: 6, holdSec: 20, cooldownSec: 8, continuity: "single", botRunning: true, startTime: "", growthBase: 1050 });
  });
  it("omits balance and deposit totals from normal submissions", () => {
    const submission = submissionConfig({ ...DEFAULT_CONFIG, balance: 9999, historyDeposit: 8000, charge: 7000 });
    expect(submission).not.toHaveProperty("balance");
    expect(submission).not.toHaveProperty("historyDeposit");
    expect(submission).not.toHaveProperty("charge");
  });
  it("preserves explicit account edits only", () => {
    const submission = submissionConfig(DEFAULT_CONFIG, { balance: 1200 });
    expect(submission.balance).toBe(1200);
    expect(submission).not.toHaveProperty("historyDeposit");
  });
  it("does not stop or restart trades when saving a balance or ordinary settings", () => {
    for (const botRunning of [true, false]) {
      const submission = submissionConfig({ ...DEFAULT_CONFIG, botRunning, closeAllNonce: 7 }, { balance: 1200 });
      expect(submission.balance).toBe(1200);
      expect(submission).not.toHaveProperty("botRunning");
      expect(submission).not.toHaveProperty("closeAllNonce");
    }
  });
  it("includes explicit Start, Stop and Close All commands", () => {
    expect(submissionConfig(DEFAULT_CONFIG, {}, { botRunning: true }).botRunning).toBe(true);
    expect(submissionConfig(DEFAULT_CONFIG, {}, { botRunning: false }).botRunning).toBe(false);
    expect(submissionConfig(DEFAULT_CONFIG, {}, { closeAllNonce: 8 }).closeAllNonce).toBe(8);
  });
  it("requires MT5 to return the requested balance, not just an accepted HTTP response", () => {
    const state = mt5StateSchema.parse({ ok: true, serverTime: 1000, account: { name: "Test", login: "123", server: "Test", balance: 1200, equity: 1200, profit: 0, freeMargin: 1200, deposit: 1000, withdrawal: 50, closedProfit: 250 }, prices: [], positions: [], config: { botRunning: false } });
    expect(accountEditMismatch({ balance: 1200 }, state)).toBeNull();
    expect(accountEditMismatch({ balance: 1300 }, state)).toBe("balance");
    expect(accountEditMismatch({ charge: 50, historyDeposit: 1000 }, state)).toBeNull();
    expect(accountEditMismatch({ charge: 1000 }, state)).toBe("charge");
    expect(accountEditMismatch({}, state)).toBeNull();
  });
  it("accepts a restarted version counter only for a newer timestamp and keeps MT5 revisions monotonic", () => {
    const previous = { version: 80, updatedAt: "2026-11-29T06:00:00.000Z" };
    expect(isStaleSubmission(previous, "2026-11-29T06:00:01.000Z")).toBe(false);
    expect(nextRevision(previous, 2)).toBe(81);
  });
  it("rejects an older retry even when its version counter is larger", () => {
    const previous = { version: 2, updatedAt: "2026-11-29T06:00:01.000Z" };
    expect(isStaleSubmission(previous, "2026-11-29T06:00:00.000Z")).toBe(true);
  });
  it("preserves a customer's dark selection when a loaded snapshot omits simTheme", () => {
    expect(mergeCustomerConfig({ simTheme: "dark" }, { version: 4 }).simTheme).toBe("dark");
    expect(mergeCustomerConfig({ simTheme: "dark" }, { simTheme: "light" }).simTheme).toBe("light");
  });
  it("sends the customer's simTheme with settings revisions", () => {
    expect(submissionConfig({ ...DEFAULT_CONFIG, simTheme: "dark" }).simTheme).toBe("dark");
  });
  it("keeps the server-owned customer marker out of valid browser settings submissions", () => {
    const hydrated = mergeCustomerConfig({}, { customerId: "CUS-A" } as Partial<typeof DEFAULT_CONFIG>);
    const submission = submissionConfig(hydrated);
    expect(submission).not.toHaveProperty("customerId");
    expect(configSubmissionSchema.safeParse(submission).success).toBe(true);
  });
  it("reads exact authoritative account totals instead of adding local profits", () => {
    const result = mt5StateSchema.parse({ ok: true, serverTime: 1000, account: { name: "Test", login: "123", server: "Test", balance: 1200, equity: 1200.7, profit: 0.7, freeMargin: 1200.5, deposit: 1000, withdrawal: 0, closedProfit: 200 }, prices: [{ symbol: "XAUUSD", bid: 2500.01, ask: 2500.03 }], positions: [{ ticket: 1, type: "buy", symbol: "XAUUSD", volume: 0.01, openPrice: 2500, openTime: 1000, profit: 0.7 }], config: { botRunning: true } });
    expect(result.account.balance).toBe(1200);
    expect(result.account.equity).toBe(1200.7);
    expect(result.positions[0]?.profit).toBe(0.7);
  });
});