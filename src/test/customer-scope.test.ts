import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  session: vi.fn(),
  defaultReads: { count: 0 },
  rows: [
    { id: "customer:tenant-A", tenant_id: "tenant-A", license_id: "license-A", config: { simTheme: "dark", customerId: "CUS-A" }, password_hash: "hash:pw", updated_at: "2026-11-29T00:00:00.000Z", push_url: "https://metatraderrr.lovable.app/api/public/remote-config", push_key: "", connection_token: "token-A" },
    { id: "customer:tenant-B", tenant_id: "tenant-B", license_id: "license-B", config: { simTheme: "light", customerId: "CUS-B" }, password_hash: "hash:pw", updated_at: "2026-11-29T00:00:00.000Z", push_url: "https://metatraderrr.lovable.app/api/public/remote-config", push_key: "", connection_token: "token-B" },
  ],
}));

vi.mock("@/lib/license.server", () => ({ authorizeCustomer: mocks.authorize, sha: async (value: string) => `hash:${value}` }));
vi.mock("@tanstack/react-start/server", () => ({ getSession: mocks.session }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: (field: string, value: string) => ({
          maybeSingle: async () => ({ data: field === "tenant_id" ? mocks.rows.find((row) => row.tenant_id === value) ?? null : null, error: null }),
          single: async () => { mocks.defaultReads.count += 1; return { data: { password_hash: "hash:pw" }, error: null }; },
        }),
      }),
    }),
  },
}));

import { resolveCustomerScope } from "@/lib/customer-scope.server";

const request = (customerId: string) => ({ key: `key-${customerId}`, customerId, deviceId: `device-${customerId}`, password: "pw" });
beforeEach(() => {
  vi.stubEnv("CUSTOMER_SETUP_SESSION_SECRET", "test-only-setup-secret-with-at-least-32-characters");
  mocks.session.mockResolvedValue({ data: {} });
  mocks.defaultReads.count = 0;
  mocks.authorize.mockImplementation(({ customerId }: { customerId: string }) => Promise.resolve({ customerId, tenantId: `tenant-${customerId}`, licenseId: `license-${customerId}` }));
});

describe("server-resolved customer scope", () => {
  it("keeps A/B configuration and account tokens separate", async () => {
    const a = await resolveCustomerScope(request("A"));
    const b = await resolveCustomerScope(request("B"));
    expect(a.row.config).toMatchObject({ customerId: "CUS-A", simTheme: "dark" });
    expect(b.row.config).toMatchObject({ customerId: "CUS-B", simTheme: "light" });
    expect(a.row.connection_token).toBe("token-A");
    expect(b.row.connection_token).toBe("token-B");
    expect(mocks.defaultReads.count).toBe(0);
  });
  it("rejects a missing customer token without reading the default row", async () => {
    const row = mocks.rows[0];
    if (!row) throw new Error("Missing customer fixture");
    row.connection_token = "";
    await expect(resolveCustomerScope(request("A"))).rejects.toThrow("pairing is missing");
    expect(mocks.defaultReads.count).toBe(0);
    row.connection_token = "token-A";
  });
  it("allows config loading before pairing without allowing MT5 access", async () => {
    const row = mocks.rows[0];
    if (!row) throw new Error("Missing customer fixture");
    row.connection_token = "";
    await expect(resolveCustomerScope(request("A"), false, false)).resolves.toMatchObject({ row: { id: "customer:tenant-A", connection_token: "" } });
    await expect(resolveCustomerScope(request("A"))).rejects.toThrow("pairing is missing");
    row.connection_token = "token-A";
  });
  it("rejects a wrong password for only the resolved customer", async () => {
    await expect(resolveCustomerScope({ ...request("A"), password: "wrong" })).rejects.toThrow("Wrong controller password");
    await expect(resolveCustomerScope(request("B"))).resolves.toMatchObject({ row: { id: "customer:tenant-B" } });
  });
  it("blocks access when license verification fails or is revoked", async () => {
    mocks.authorize.mockRejectedValueOnce(new Error("This license is not active. Contact admin."));
    await expect(resolveCustomerScope(request("A"))).rejects.toThrow("not active");
    expect(mocks.defaultReads.count).toBe(0);
  });
  it("restores remembered access only after current license verification", async () => {
    mocks.session.mockResolvedValue({ data: { customerId: "A", tenantId: "tenant-A", licenseId: "license-A", deviceId: "device-A", passwordHash: "hash:pw" } });
    await expect(resolveCustomerScope({ ...request("A"), password: "" })).resolves.toMatchObject({ row: { connection_token: "token-A", config: { simTheme: "dark" } } });
    await expect(resolveCustomerScope({ ...request("B"), password: "" })).rejects.toThrow("Unlock this customer once");
    mocks.authorize.mockRejectedValueOnce(new Error("License suspended"));
    await expect(resolveCustomerScope({ ...request("A"), password: "" })).rejects.toThrow("License suspended");
  });
});
