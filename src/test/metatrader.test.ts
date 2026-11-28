import { describe, expect, it, vi } from "vitest";
import { linkOwner, remoteRequest, readAccount } from "@/lib/metatrader.server";
import { remoteSettingsSchema } from "@/lib/metatrader-contract";

const identity = { subject: "registered-test-owner", deviceId: "123e4567-e89b-42d3-a456-426614174000" };
const owner = { customerId: "OWNER-MAIN", scopeId: "owner", scopeToken: "test-scope", tenantId: "test-tenant" };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("MetaTrader owner integration", () => {
  it("links the reviewed central subject and registered device before owner requests", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response({ ok: true, tenantId: "test-tenant" }));
    expect(await linkOwner(identity, "fixture-key", fetcher)).toEqual({ ...identity, tenantId: "test-tenant" });
    const call = fetcher.mock.calls[0];
    expect(call?.[0]).toBe("https://metatradder.lovable.app/api/public/owner-link");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ reviewed: true, ...identity });
  });

  it("shows conflicts instead of replacing an existing owner mapping", async () => {
    await expect(linkOwner(identity, "fixture-key", async () => response({ ok: false }, 409))).rejects.toThrow("conflicts");
  });

  it("sends the exact owner account and tenant headers with an empty connection test", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response({ ok: true }));
    await remoteRequest(owner, "fixture-key", {}, fetcher);
    const call = fetcher.mock.calls[0];
    expect(call?.[0]).toBe("https://metatradder.lovable.app/api/public/remote-config");
    expect(call?.[1]?.headers).toEqual({ Authorization: "Bearer fixture-key", "Content-Type": "application/json", "X-Customer-ID": "OWNER-MAIN", "X-Account-ID": "00000000-0000-4000-8000-000000000001", "X-Ecosystem-Tenant": "test-tenant" });
    expect(call?.[1]?.body).toBe("{}");
  });

  it("rejects owner requests without the verified mapping", async () => {
    const fetcher = vi.fn(async () => response({ ok: true }));
    await expect(remoteRequest({ customerId: "OWNER-MAIN", scopeId: "owner", scopeToken: "test" }, "fixture-key", {}, fetcher)).rejects.toThrow("Link the registered owner");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("preserves non-owner identity instead of substituting the owner account", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response({ ok: true }));
    await remoteRequest({ customerId: "CUS-A", scopeId: "customer:A", scopeToken: "token-A" }, "fixture-key", {}, fetcher);
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ "X-Customer-ID": "CUS-A", "X-Controller-Scope": "customer:A", "X-Controller-Token": "token-A" });
    expect(fetcher.mock.calls[0]?.[1]?.headers).not.toHaveProperty("X-Account-ID");
  });

  it("reports a wrong key as 401 without returning provider contents", async () => {
    await expect(remoteRequest(owner, "wrong-fixture-key", {}, async () => response({ error: "sensitive provider details" }, 401))).rejects.toThrow("authorization failed (401)");
  });

  it("writes only a harmless changed setting and reads authoritative balance and positions back", async () => {
    let theme = "dark";
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") { theme = JSON.parse(String(init.body)).simTheme; return response({ ok: true }); }
      return response({ ok: true, config: { simTheme: theme }, account: { balance: 1234.56, equity: 1240.56, profit: 6 }, positions: [{ ticket: 10, symbol: "XAUUSD", profit: 6 }] });
    });
    await remoteRequest(owner, "fixture-key", { simTheme: "light", balance: 0, equity: 0 }, fetcher);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ simTheme: "light" });
    const snapshot = await readAccount(owner, "fixture-key", fetcher);
    expect(snapshot["simTheme"]).toBe("light");
    expect(snapshot["balance"]).toBe(1234.56);
    expect(snapshot["equity"]).toBe(1240.56);
    expect(snapshot["positions"]).toEqual([{ ticket: 10, symbol: "XAUUSD", profit: 6 }]);
  });

  it("never sends stale account or funding totals as writable settings", () => {
    expect(remoteSettingsSchema.parse({ balance: 50, equity: 60, profit: 10, historyDeposit: 500, deposit: 500, withdrawal: 10, botRunning: false })).toEqual({ botRunning: false });
  });

  it("overrides cross-customer write identity with the verified customer", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response({ ok: true }));
    await remoteRequest({ customerId: "CUS-A", scopeId: "customer:A", scopeToken: "token-A" }, "fixture-key", { simTheme: "light", customerId: "CUS-B" }, fetcher);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ simTheme: "light", customerId: "CUS-A", scopeId: "customer:A", isolationVersion: 1 });
  });
});