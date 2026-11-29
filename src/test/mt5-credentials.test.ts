import { afterEach, describe, expect, it, vi } from "vitest";
import { receiverCredentials, receiverRequest } from "@/lib/mt5.server";
import { MT5_RECEIVER } from "@/lib/mt5-contract";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("server-only customer MT5 credentials", () => {
  it("uses the backend link key and the customer account token", () => {
    vi.stubEnv("METATRADER_LINK_KEY", "test-service-key");
    expect(receiverCredentials({ push_url: MT5_RECEIVER, connection_token: "customer-A-token" })).toEqual({ url: MT5_RECEIVER, key: "test-service-key", accountToken: "customer-A-token" });
  });
  it("has no global fallback when the customer token is missing", () => {
    vi.stubEnv("METATRADER_LINK_KEY", "test-service-key");
    expect(receiverCredentials({ push_url: MT5_RECEIVER, connection_token: "" })).toBeNull();
  });
  it("has no connection when the backend link key is missing", () => {
    vi.stubEnv("METATRADER_LINK_KEY", "");
    expect(receiverCredentials({ push_url: MT5_RECEIVER, connection_token: "customer-A-token" })).toBeNull();
  });
  it("never sends credentials to a different address", () => {
    vi.stubEnv("METATRADER_LINK_KEY", "test-service-key");
    expect(receiverCredentials({ push_url: "https://example.com/receiver", connection_token: "customer-A-token" })).toBeNull();
  });
  it("forwards the same customer token on every GET and POST without following redirects", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    const target = { url: MT5_RECEIVER, key: "test-service-key", accountToken: "customer-A-token" };
    await receiverRequest(target);
    expect(fetch).toHaveBeenLastCalledWith(MT5_RECEIVER, expect.objectContaining({
      method: "GET", redirect: "manual",
      headers: expect.objectContaining({ Authorization: "Bearer test-service-key", "X-Account-Token": "customer-A-token" }),
    }));
    await receiverRequest(target, { botRunning: true, lot: 0.03, continuity: "continuous", profitMin: 0.6, profitMax: 1.6, updatedAt: "2026-11-29T06:00:00.000Z" });
    expect(fetch).toHaveBeenLastCalledWith(MT5_RECEIVER, expect.objectContaining({
      method: "POST",
      body: '{"botRunning":true,"lot":0.03,"continuity":"continuous","profitMin":0.6,"profitMax":1.6,"updatedAt":"2026-11-29T06:00:00.000Z"}',
      headers: expect.objectContaining({ Authorization: "Bearer test-service-key", "X-Account-Token": "customer-A-token" }),
    }));
  });
});
