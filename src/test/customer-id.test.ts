import { describe, expect, it } from "vitest";
import { normalizeCustomerId } from "@/lib/customer-id";

describe("Customer ID", () => {
  it("accepts header-safe IDs and trims whitespace", () => {
    expect(normalizeCustomerId("  CUST-001 ")).toBe("CUST-001");
    expect(normalizeCustomerId("alice@example.com")).toBe("alice@example.com");
  });
  it("rejects empty, spaced, oversized or header-injecting values", () => {
    expect(normalizeCustomerId("")).toBeNull();
    expect(normalizeCustomerId("a b")).toBeNull();
    expect(normalizeCustomerId("x".repeat(101))).toBeNull();
    expect(normalizeCustomerId("id\r\nX-Evil: 1")).toBeNull();
    expect(normalizeCustomerId(undefined)).toBeNull();
  });
});
