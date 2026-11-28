import { afterEach, describe, expect, it, vi } from "vitest";
import { receiverCredentials, receiverRequest } from "@/lib/mt5.server";
import { MT5_RECEIVER } from "@/lib/mt5-contract";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("server-only MT5 credentials", () => {
  it("uses the backend credential consistently when it is configured", () => {
    vi.stubEnv("REMOTE_CONTROL_KEY", "test-backend-value");
    expect(receiverCredentials({ push_url: MT5_RECEIVER, push_key: "test-saved-value" })?.key).toBe("test-backend-value");
  });
  it("uses the saved credential only when no backend credential exists", () => {
    vi.stubEnv("REMOTE_CONTROL_KEY", "");
    expect(receiverCredentials({ push_url: MT5_RECEIVER, push_key: "test-saved-value" })?.key).toBe("test-saved-value");
  });
  it("never sends a credential to a different address", () => {
    vi.stubEnv("REMOTE_CONTROL_KEY", "test-backend-value");
    expect(receiverCredentials({ push_url: "https://example.com/receiver", push_key: "" })).toBeNull();
  });
  it("uses authenticated GET for readings and POST for commands without following redirects", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal("fetch", fetch);
    const target = { url: MT5_RECEIVER, key: "test-only-value" };
    await receiverRequest(target);
    expect(fetch).toHaveBeenLastCalledWith(MT5_RECEIVER, expect.objectContaining({ method: "GET", redirect: "manual", headers: expect.objectContaining({ Authorization: "Bearer test-only-value" }) }));
    await receiverRequest(target, { botRunning: true, lot: 0.03 });
    expect(fetch).toHaveBeenLastCalledWith(MT5_RECEIVER, expect.objectContaining({ method: "POST", body: '{"botRunning":true,"lot":0.03}' }));
  });
});