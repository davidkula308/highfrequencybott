import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sync.functions", () => ({ pushRemoteConfig: vi.fn(async () => ({ ok: true, delivered: "off" })) }));
import { addHistory, DEFAULT_CONFIG, getHistory, hydrateConfig, publishConfig, sessionPassword, setControllerIdentity } from "@/lib/controller-store";
import { pushRemoteConfig } from "@/lib/sync.functions";

describe("Private controller activity", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it("A's deposit, trades, close-all, history and password never change B", async () => {
    setControllerIdentity("TEST-ALICE-KEY", "DEV-SAME-PHONE", "license:alice");
    sessionPassword.set("alice-lock");
    hydrateConfig({ balance: 1000 });
    publishConfig({ balance: 1200, botRunning: true, closeAllNonce: 9 });
    addHistory({ type: "deposit", amount: 200, note: "A deposit" });
    await vi.advanceTimersByTimeAsync(400);
    expect(pushRemoteConfig).toHaveBeenCalledWith({ data: expect.objectContaining({ licenseKey: "TEST-ALICE-KEY", deviceId: "DEV-SAME-PHONE", password: "alice-lock" }) });

    setControllerIdentity("TEST-BOB-KEY", "DEV-SAME-PHONE", "license:bob");
    expect(sessionPassword.get()).toBe("");
    expect(getHistory()).toEqual([]);
    const b = publishConfig({ symbol: "EURUSD" });
    expect(b.balance).toBe(DEFAULT_CONFIG.balance);
    expect(b.botRunning).toBe(false);
    expect(b.closeAllNonce).toBe(0);

    setControllerIdentity("TEST-ALICE-KEY", "DEV-SAME-PHONE", "license:alice");
    expect(sessionPassword.get()).toBe("alice-lock");
    expect(getHistory()[0]?.amount).toBe(200);
    expect(publishConfig({}).balance).toBe(1200);
  });

  it("does not inherit the old global data, or send pending A commands as B", async () => {
    localStorage.setItem("hfcb.config.v1", JSON.stringify({ balance: 999999, botRunning: true }));
    setControllerIdentity("TEST-ALICE-KEY", "DEV-SAME-PHONE", "license:alice");
    sessionPassword.set("alice-lock");
    expect(publishConfig({ balance: 100 }).botRunning).toBe(false);
    setControllerIdentity("TEST-BOB-KEY", "DEV-SAME-PHONE", "license:bob");
    await vi.advanceTimersByTimeAsync(500);
    expect(pushRemoteConfig).not.toHaveBeenCalled();
    hydrateConfig({});
    expect(publishConfig({}).balance).toBe(DEFAULT_CONFIG.balance);
  });
});