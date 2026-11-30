import { describe, expect, it } from "vitest";
import { normalizeLicenseKey, orderLicenseCredentials } from "@/lib/customer-license";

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
  it("swaps a key and Customer ID typed in each other's boxes", () => {
    expect(orderLicenseCredentials("CUS-73CFC7A4F34E4961B1C127E9FE609B6D", "c8u4-ktg4-e7hh-el5z"))
      .toEqual({ key: "C8U4-KTG4-E7HH-EL5Z", customerId: "CUS-73CFC7A4F34E4961B1C127E9FE609B6D" });
  });
  it("leaves a key and Customer ID in the right boxes alone", () => {
    expect(orderLicenseCredentials("C8U4-KTG4-E7HH-EL5Z", "CUS-73CFC7A4F34E4961B1C127E9FE609B6D"))
      .toEqual({ key: "C8U4-KTG4-E7HH-EL5Z", customerId: "CUS-73CFC7A4F34E4961B1C127E9FE609B6D" });
  });
});
