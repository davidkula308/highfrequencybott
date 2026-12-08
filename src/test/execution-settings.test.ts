import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/lib/sync.functions", () => ({ pushRemoteConfig: mocks.push }));
import { DEFAULT_CONFIG, observeRemoteSettings, publishConfig, resetControllerSession, type Config } from "@/lib/controller-store";
import { classifyMT5Failure, executionSettings, mt5StateSchema, remoteSettingsSchema, startSettings, submissionConfig } from "@/lib/mt5-contract";

const stored = () => JSON.parse(localStorage.getItem("hfcb.config.customer.CUS-A") || "{}") as Partial<Config>;

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  resetControllerSession();
  mocks.push.mockReset();
  mocks.push.mockResolvedValue({ ok: true, delivered: "sent" });
  localStorage.setItem("hfcb.customer-id", "CUS-A");
});

describe("execution settings sent to MT5", () => {
  it("sends none of the new settings until the customer chooses them, so MT5 keeps its own", () => {
    expect(executionSettings(DEFAULT_CONFIG)).toEqual({});
    const sent = submissionConfig(DEFAULT_CONFIG);
    for (const field of ["openStyle", "batchSize", "cooldownAfter", "cooldownAfterSec", "lossSec", "profitSec"]) expect(sent).not.toHaveProperty(field);
  });
  it("Start submits the selected batch, cooldown and timing with the command", () => {
    const chosen: Config = { ...DEFAULT_CONFIG, openStyle: "batch", batchSize: 6, cooldownAfter: 7, cooldownAfterSec: 7, lossSec: 1, profitSec: 2, continuity: "continuous" };
    expect(startSettings(chosen, chosen, 1000)).toMatchObject({ openStyle: "batch", batchSize: 6, cooldownAfter: 7, cooldownAfterSec: 7, lossSec: 1, profitSec: 2, continuity: "continuous", botRunning: true });
  });
  it("keeps a single run single and its requested trade count", () => {
    const single: Config = { ...DEFAULT_CONFIG, continuity: "single", tradesPerWave: 9, openStyle: "batch", batchSize: 6 };
    expect(startSettings(single, single, 1000)).toMatchObject({ continuity: "single", tradesPerWave: 9 });
  });
  it("sends the rolling open-trade limit on Start and routine settings", () => {
    const rolling: Config = { ...DEFAULT_CONFIG, openStyle: "rolling", continuity: "continuous", tradesPerWave: 6, batchSize: 20 };
    expect(startSettings(rolling, rolling, 1000)).toMatchObject({ openStyle: "rolling", continuity: "continuous", tradesPerWave: 6, botRunning: true });
    const sent = submissionConfig(rolling);
    expect(sent.tradesPerWave).toBe(6);
    expect(sent).not.toHaveProperty("botRunning");
    expect(remoteSettingsSchema.safeParse(sent).success).toBe(true);
    expect(startSettings(rolling, { ...rolling, tradesPerWave: 9 }, 1000).tradesPerWave).toBe(9);
  });
  it("limits trades per batch to 1–50 whole trades", () => {
    expect(executionSettings({ ...DEFAULT_CONFIG, batchSize: 80 }).batchSize).toBe(50);
    expect(executionSettings({ ...DEFAULT_CONFIG, batchSize: 0 }).batchSize).toBe(1);
    expect(executionSettings({ ...DEFAULT_CONFIG, batchSize: 6.4 }).batchSize).toBe(6);
    expect(remoteSettingsSchema.safeParse({ batchSize: 51 }).success).toBe(false);
    expect(remoteSettingsSchema.safeParse({ openStyle: "batch", batchSize: 50, cooldownAfter: 0, cooldownAfterSec: 7, lossSec: 1, profitSec: 2 }).success).toBe(true);
  });
  it("automatic timing sends 0 profit seconds instead of a fixed hold", () => {
    expect(executionSettings({ ...DEFAULT_CONFIG, lossSec: 1, profitSec: 0 }, { ...DEFAULT_CONFIG, lossSec: 1, profitSec: 5 }).profitSec).toBe(0);
  });
});

describe("one execution state shared with MT5", () => {
  it("adopts settings changed in MT5 without sending anything back", () => {
    observeRemoteSettings({ openStyle: "batch", batchSize: 12, lot: 0.05 });
    expect(stored()).toMatchObject({ openStyle: "batch", batchSize: 12, lot: 0.05 });
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("never lets an MT5 reading undo an edit that is still being sent", () => {
    void publishConfig({ batchSize: 9 });
    observeRemoteSettings({ batchSize: 6 });
    expect(stored().batchSize).toBe(9);
  });
  it("keeps the reading when MT5 reports a setting it does not understand", () => {
    const reading = { ok: true, serverTime: 1, account: { name: "A", login: "1", server: "S", balance: 1, equity: 1, profit: 0, freeMargin: 1, deposit: 1, withdrawal: 0, closedProfit: 0 }, prices: [], positions: [], config: { botRunning: false, openStyle: "sideways", batchSize: 6 } };
    const parsed = mt5StateSchema.parse(reading);
    expect(parsed.config.openStyle).toBeUndefined();
    expect(parsed.config.batchSize).toBe(6);
  });
});

describe("saved MT5 link", () => {
  it.each([[502, null], [503, { error: "Could not load account; retry" }], [503, { error: "customer_service_unavailable" }], [503, { error: "customer_account_unavailable" }], [429, null], [500, null], [504, null]])("keeps the link on a temporary %s", (status, body) => {
    expect(classifyMT5Failure(status, body).linkLost).toBe(false);
  });
  it.each([[401, "customer_connection_required"], [403, "customer_connection_expired"], [403, "customer_scope_denied"], [403, "customer_device_required"], [403, "License revoked by admin"], [403, "License suspended"], [403, "License expired"]])("asks for a new link only when MT5 answers %s %s", (status, error) => {
    expect(classifyMT5Failure(status, { error }).linkLost).toBe(true);
  });
  it("does not drop the link when only the service key is refused", () => {
    expect(classifyMT5Failure(401, { ok: false }).linkLost).toBe(false);
  });
});
