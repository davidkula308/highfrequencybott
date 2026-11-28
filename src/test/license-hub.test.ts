import { describe, expect, it, vi } from "vitest";
import { assertInstallationSession, verifyHubLicense } from "@/lib/license.server";
import { customerRowId } from "@/lib/customer-license";
import { deliverConfig, simulatorReceiver } from "@/lib/sync.functions";

const credentials = {
  key: "TEST-LICENSE-KEY",
  customerId: "CUS-CUSTOMER-A",
  deviceId: "123e4567-e89b-42d3-a456-426614174000",
};
const connection = { push_url: "https://metatraderrr.lovable.app/api/public/remote-config", push_key: "saved-service-key", connection_token: "scope-token" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("Exness central licensing", () => {
  it("activates a matching Customer ID with the persistent device and remote app identity", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse({ ok: true, customerId: credentials.customerId, apps: ["remote"], message: "Used in this app alone" }));
    const result = await verifyHubLicense(credentials, "activate", "test-hub-key", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.message).toBe("Used in this app alone");
    expect(result).not.toHaveProperty("key");
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://exnessbroker.lovable.app/api/public/licenses");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer test-hub-key" });
    expect(JSON.parse(String(init?.body))).toEqual({ action: "activate", key: credentials.key, customerId: credentials.customerId, device: credentials.deviceId, app: "remote" });
  });

  it("denies activation when the hub returns a different Customer ID", async () => {
    const fetcher = async () => jsonResponse({ ok: true, customerId: "CUS-CUSTOMER-B" });
    const result = await verifyHubLicense(credentials, "activate", "test-hub-key", fetcher as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Customer ID does not match this license");
  });

  it("binds a remembered session to its original installation", () => {
    expect(assertInstallationSession(credentials, credentials.deviceId)).toEqual(credentials);
    expect(() => assertInstallationSession(credentials, "123e4567-e89b-42d3-a456-426614174999")).toThrow("different installation");
  });

  it("uses action check for a remembered session", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse({ ok: true, customerId: credentials.customerId }));
    const result = await verifyHubLicense(credentials, "check", "test-hub-key", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).action).toBe("check");
  });

  it.each([
    ["revoked", "License revoked"],
    ["suspended", "License suspended"],
    ["expired", "License expired"],
  ])("denies %s access returned by the hub", async (_state, message) => {
    const fetcher = async () => jsonResponse({ ok: false, message }, 403);
    const result = await verifyHubLicense(credentials, "check", "test-hub-key", fetcher as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.message).toBe(message);
  });

  it("fails closed when verification is unavailable", async () => {
    const fetcher = async () => { throw new Error("offline"); };
    const result = await verifyHubLicense(credentials, "check", "test-hub-key", fetcher as typeof fetch);
    expect(result.ok).toBe(false);
  });
});

describe("Customer isolation on Simulator calls", () => {
  it("overrides a cross-customer body ID with the server-verified ID and matches the header", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse({ ok: true }));
    const result = await deliverConfig({ botRunning: true, customerId: "CUS-CUSTOMER-B" }, "CUS-CUSTOMER-A", customerRowId("CUS-CUSTOMER-A"), "scope-token", connection, "remote-key", fetcher as typeof fetch);
    expect(result).toBe("sent");
    const [, init] = fetcher.mock.calls[0]!;
    const headers = init?.headers as Record<string, string>;
    const body = JSON.parse(String(init?.body));
    expect(headers["X-Customer-ID"]).toBe("CUS-CUSTOMER-A");
    expect(body.customerId).toBe("CUS-CUSTOMER-A");
    expect(body.scopeId).toBe(customerRowId("CUS-CUSTOMER-A"));
  });

  it("gives different customers different configuration rows", () => {
    expect(customerRowId("CUS-CUSTOMER-A")).not.toBe(customerRowId("CUS-CUSTOMER-B"));
  });

  it("never sends the service key to an untrusted receiver", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse({ ok: true }));
    const result = await deliverConfig({}, "CUS-CUSTOMER-A", "scope", "token", { ...connection, push_url: "https://attacker.example/remote-config" }, "remote-key", fetcher as typeof fetch);
    expect(result).toBe("failed");
    expect(fetcher).not.toHaveBeenCalled();
    expect(simulatorReceiver(connection.push_url)).toBe(connection.push_url);
  });
});
