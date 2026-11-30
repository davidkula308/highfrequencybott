import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ activate: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/license.functions", () => ({ activateLicense: mocks.activate, manageLicenses: vi.fn() }));
vi.mock("@/lib/sync.functions", () => ({ loadRemoteConfig: vi.fn(), pushRemoteConfig: vi.fn(), changePassword: vi.fn(), lockCustomerSetup: vi.fn(), setPushTarget: vi.fn(), pairMT5Customer: vi.fn(), readMT5State: vi.fn(), checkPassword: vi.fn() }));
import { LicenseGate } from "@/components/hft/LicenseGate";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem("hfcb.license.key", "ABCD-EFGH-JKLM-NPQR");
  localStorage.setItem("hfcb.customer-id", "CUS-A");
  localStorage.setItem("hfcb.device-id", "DEV-AAAA-BBBB");
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe("an activated device stays activated", () => {
  it("stays open when the license server cannot be reached", async () => {
    mocks.activate.mockRejectedValue(new Error("offline"));
    render(<LicenseGate><div>app open</div></LicenseGate>);
    await screen.findByText("app open");
    expect(localStorage.getItem("hfcb.license.key")).toBe("ABCD-EFGH-JKLM-NPQR");
  });
  it("stays open when license verification is temporarily unavailable", async () => {
    mocks.activate.mockResolvedValue({ ok: false, code: "unavailable", message: "License verification is unavailable." });
    render(<LicenseGate><div>app open</div></LicenseGate>);
    await screen.findByText("app open");
  });
  it("locks when the license has expired", async () => {
    mocks.activate.mockResolvedValue({ ok: false, code: "expired", message: "This license has expired. Contact admin." });
    render(<LicenseGate><div>app open</div></LicenseGate>);
    await screen.findByText("This license has expired. Contact admin.");
    expect(screen.queryByText("app open")).not.toBeInTheDocument();
  });
  it("does not open for a first activation that could not be verified", async () => {
    localStorage.clear();
    localStorage.setItem("hfcb.device-id", "DEV-AAAA-BBBB");
    mocks.activate.mockRejectedValue(new Error("offline"));
    render(<LicenseGate><div>app open</div></LicenseGate>);
    await screen.findByText("Device Activation Required");
    expect(screen.queryByText("app open")).not.toBeInTheDocument();
  });
});
