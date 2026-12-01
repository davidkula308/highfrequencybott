import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ activate: vi.fn(), details: vi.fn(), remove: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/license.functions", () => ({ activateLicense: mocks.activate, manageLicenses: vi.fn(), myLicense: mocks.details, removeMyLicense: mocks.remove }));
vi.mock("@/lib/sync.functions", () => ({ loadRemoteConfig: vi.fn(), pushRemoteConfig: vi.fn(), changePassword: vi.fn(), lockCustomerSetup: vi.fn(), setPushTarget: vi.fn(), pairMT5Customer: vi.fn(), readMT5State: vi.fn(), checkPassword: vi.fn() }));
import { LicenseGate } from "@/components/hft/LicenseGate";
import { MyLicense } from "@/components/hft/MyLicense";
import { maskLicenseKey } from "@/lib/customer-license";

const KEY = "ABCD-EFGH-JKLM-NPQR";
const WARNING = "After revoking this key, you won't be able to use it in the same device unless permitted by the license manager. Please confirm.";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem("hfcb.license.key", KEY);
  localStorage.setItem("hfcb.customer-id", "CUS-A");
  localStorage.setItem("hfcb.device-id", "DEV-AAAA-BBBB");
  mocks.activate.mockResolvedValue({ ok: true, code: "ok", message: "", customerId: "CUS-A" });
  mocks.details.mockResolvedValue({ ok: true, label: "John phone", createdAt: "2026-11-20T10:00:00Z", plan: "lifetime", expiresAt: null });
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe("my license", () => {
  it("shows the key hidden, partially or in full", () => {
    expect(maskLicenseKey(KEY, "full")).toBe(KEY);
    expect(maskLicenseKey(KEY, "partial")).toBe("ABCD-••••-••••-NPQR");
    expect(maskLicenseKey(KEY, "hidden")).toBe("••••-••••-••••-••••");
  });

  it("shows the label and lets the customer reveal the full key", async () => {
    render(<LicenseGate><MyLicense /></LicenseGate>);
    await screen.findByText("John phone");
    expect(screen.getByTestId("my-license-key")).toHaveTextContent("ABCD-••••-••••-NPQR");
    fireEvent.click(screen.getByRole("button", { name: "Full", exact: true }));
    expect(screen.getByTestId("my-license-key")).toHaveTextContent(KEY);
  });

  it("keeps the key when the customer cancels the warning", async () => {
    render(<LicenseGate><MyLicense /></LicenseGate>);
    fireEvent.click(await screen.findByRole("button", { name: "Remove this key from this device" }));
    expect(screen.getByText(WARNING)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(localStorage.getItem("hfcb.license.key")).toBe(KEY);
  });

  it("removes the key and returns to activation after the customer confirms", async () => {
    mocks.remove.mockResolvedValue({ ok: true });
    render(<LicenseGate><MyLicense /></LicenseGate>);
    fireEvent.click(await screen.findByRole("button", { name: "Remove this key from this device" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, I'm aware" }));
    await screen.findByText("Device Activation Required");
    expect(mocks.remove).toHaveBeenCalledWith({ data: { key: KEY, customerId: "CUS-A", deviceId: "DEV-AAAA-BBBB" } });
    expect(localStorage.getItem("hfcb.license.key")).toBeNull();
    expect(localStorage.getItem("hfcb.customer-id")).toBeNull();
    expect((screen.getByLabelText("License Key") as HTMLInputElement).value).toBe("");
  });

  it("keeps the device activated when the removal could not be confirmed", async () => {
    mocks.remove.mockResolvedValue({ ok: false });
    render(<LicenseGate><MyLicense /></LicenseGate>);
    fireEvent.click(await screen.findByRole("button", { name: "Remove this key from this device" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, I'm aware" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalled());
    expect(localStorage.getItem("hfcb.license.key")).toBe(KEY);
    expect(screen.queryByText("Device Activation Required")).not.toBeInTheDocument();
  });
});
