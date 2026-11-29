import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: { ok: false, code: "revoked", message: "This license is not active. Contact admin." }, error: null }),
  },
}));

import { authorizeCustomer } from "@/lib/license.server";

describe("license invalidation", () => {
  it("rejects a revoked license before any customer state can be resolved", async () => {
    await expect(authorizeCustomer({ key: "TEST-REVOKED-KEY", customerId: "CUS-A", deviceId: "DEV-AAAA-BBBB" })).rejects.toThrow("not active");
  });
});
