import { describe, expect, it } from "vitest";
import { normalizeLicenseKey } from "@/lib/customer-license";

describe("license key entry", () => {
  it("accepts a key that was pasted twice", () => {
    expect(normalizeLicenseKey("ABCD-EFGH-JKLM-NPQRABCD-EFGH-JKLM-NPQR")).toBe("ABCD-EFGH-JKLM-NPQR");
  });
  it("accepts lower case, spaces and missing dashes", () => {
    expect(normalizeLicenseKey("  abcd efgh jklmnpqr \n")).toBe("ABCD-EFGH-JKLM-NPQR");
  });
  it("leaves a correct or partly typed key as typed", () => {
    expect(normalizeLicenseKey("ABCD-EFGH-JKLM-NPQR")).toBe("ABCD-EFGH-JKLM-NPQR");
    expect(normalizeLicenseKey("ABCD-EF")).toBe("ABCD-EF");
  });
  it("does not merge two different keys into one", () => {
    expect(normalizeLicenseKey("ABCD-EFGH-JKLM-NPQRZZZZ-EFGH-JKLM-NPQR")).toBe("ABCD-EFGH-JKLM-NPQRZZZZ-EFGH-JKLM-NPQR");
  });
});
