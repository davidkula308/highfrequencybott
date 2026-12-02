import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/controller-store";
import { submissionConfig } from "@/lib/mt5-contract";

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), request: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn, inputValidator: () => ({ handler: (fn: unknown) => fn }) }),
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/lib/customer-scope.server", () => ({
  customerRequestSchema: { extend: () => ({ parse: (data: unknown) => data }) },
  resolveCustomerScope: mocks.resolve,
}));
vi.mock("@/lib/mt5.server", () => ({
  receiverCredentials: () => ({ url: "https://metatraderrr.lovable.app/api/public/remote-config", key: "test-key", accountToken: "test-account-token" }),
  receiverRequest: mocks.request,
}));
import { pushRemoteConfig } from "@/lib/sync.functions";

function snapshot(balance: number, botRunning = true) {
  return { ok: true, serverTime: 1000, account: { name: "Test", login: "123", server: "Test", balance, equity: balance, profit: 0, freeMargin: balance, deposit: 1000, withdrawal: 0, closedProfit: 0 }, prices: [], positions: [], config: { botRunning, version: 2 } };
}
const credentials = { key: "test-license", customerId: "CUS-A", deviceId: "test-device", password: "test-password" };
beforeEach(() => {
  vi.clearAllMocks();
  const query = {
    eq: () => query,
    select: async () => ({ data: [{ id: "customer:A" }], error: null }),
  };
  mocks.update.mockReturnValue(query);
  mocks.resolve.mockResolvedValue({
    owner: { customerId: "CUS-A", tenantId: "tenant-A" },
    row: { id: "customer:A", tenant_id: "tenant-A", config: {}, updated_at: "2026-11-29T00:00:00.000Z" },
    db: { from: () => ({ update: mocks.update }) },
  });
});

describe("customer account delivery", () => {
  it("delivers the explicitly edited balance without stopping active trades", async () => {
    mocks.request.mockResolvedValue(Response.json(snapshot(1200)));
    const config = submissionConfig(DEFAULT_CONFIG, { balance: 1200 });
    const result = await pushRemoteConfig({ data: { ...credentials, config: JSON.stringify(config) } });
    expect(result).toMatchObject({ ok: true, delivered: "sent" });
    expect(mocks.request.mock.calls[0]?.[1]).toMatchObject({ balance: 1200 });
    expect(mocks.request.mock.calls[0]?.[1]).not.toHaveProperty("botRunning");
    expect(mocks.request.mock.calls[0]?.[1]).not.toHaveProperty("charge");
  });
  it("rejects an acknowledgement that leaves the balance unchanged", async () => {
    mocks.request.mockResolvedValue(Response.json(snapshot(1000)));
    const result = await pushRemoteConfig({ data: { ...credentials, config: JSON.stringify(submissionConfig(DEFAULT_CONFIG, { balance: 1200 })) } });
    expect(result).toMatchObject({ ok: false, delivered: "failed" });
    expect(result.error).toContain("did not apply the requested balance");
  });
  it("sends an explicit Start without replaying financial totals", async () => {
    mocks.request.mockResolvedValue(Response.json(snapshot(1200)));
    const result = await pushRemoteConfig({ data: { ...credentials, config: JSON.stringify(submissionConfig(DEFAULT_CONFIG, {}, { botRunning: true })) } });
    expect(result).toMatchObject({ ok: true, delivered: "sent" });
    expect(mocks.request.mock.calls[0]?.[1]).toMatchObject({ botRunning: true });
    expect(mocks.request.mock.calls[0]?.[1]).not.toHaveProperty("balance");
  });
  it("does not accept a bare success response without authoritative account readback", async () => {
    mocks.request.mockResolvedValue(Response.json({ ok: true }));
    const result = await pushRemoteConfig({ data: { ...credentials, config: JSON.stringify(submissionConfig(DEFAULT_CONFIG, { balance: 1200 })) } });
    expect(result).toMatchObject({ ok: false, delivered: "failed" });
  });
});
import { submissionConfig as sc, tradeCharge } from "@/lib/mt5-contract";
import { DEFAULT_CONFIG as base } from "@/lib/controller-store";
describe("trades always close in profit", () => {
  it("never sends a swap or commission credit that would turn winning trades into losses", () => {
    const sent = sc({ ...base, swap: 2, commission: 1.5 });
    expect(sent.swap).toBe(0);
    expect(sent.commission).toBe(0);
  });
  it("keeps swap and commission charges", () => {
    expect(tradeCharge(-0.12)).toBe(-0.12);
    expect(sc({ ...base, swap: -0.3 }).swap).toBe(-0.3);
  });
});

describe("delivery while MT5 is busy or silent", () => {
  const send = () => pushRemoteConfig({ data: { ...credentials, config: JSON.stringify(submissionConfig(DEFAULT_CONFIG, {}, { botRunning: true })) } });
  afterEach(() => { vi.useRealTimers(); });
  it("sends the command again by itself when MT5 does not answer the first time", async () => {
    vi.useFakeTimers();
    mocks.request.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(Response.json({ ok: false, error: "Could not save settings; retry" }, { status: 503 })).mockResolvedValue(Response.json(snapshot(1200)));
    const pending = send();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toMatchObject({ ok: true, delivered: "sent" });
    expect(mocks.request).toHaveBeenCalledTimes(3);
  });
  it("reports a still-busy MT5 as temporary, never as a failed account update", async () => {
    vi.useFakeTimers();
    mocks.request.mockRejectedValue(new Error("timeout"));
    const pending = send();
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;
    expect(result).toMatchObject({ ok: false, delivered: "failed", temporary: true });
    expect(result.error).not.toContain("Could not confirm");
    expect(mocks.request).toHaveBeenCalledTimes(3);
  });
  it("does not resend settings MT5 refused", async () => {
    mocks.request.mockResolvedValue(Response.json({ ok: false, error: "Invalid settings", fields: ["lot"] }, { status: 400 }));
    expect(await send()).toMatchObject({ ok: false, temporary: false, error: "MT5 did not accept: lot" });
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });
});
