import { describe, expect, it } from "vitest";
import { tenantAllowed, tenantHeaders } from "@/lib/tenant-guard";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
describe("central customer identity", () => {
  it("customer B cannot use customer A's private account", () => { expect(tenantAllowed(A, B)).toBe("deny"); });
  it("customer A keeps access to their own account", () => { expect(tenantAllowed(A, A)).toBe("ok"); });
  it("existing data is kept and claimed by its first verified owner", () => { expect(tenantAllowed(null, A)).toBe("claim"); });
  it("without a verified customer there is no fallback account", () => { expect(tenantAllowed(null, null)).toBe("deny"); expect(tenantAllowed(A, "")).toBe("deny"); });
  it("every trading request carries the customer header", () => { expect(tenantHeaders(A)).toEqual({ "X-Ecosystem-Tenant": A }); expect(() => tenantHeaders("")).toThrow(); });
});
