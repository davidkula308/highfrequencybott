import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const never = () => new Promise<never>(() => {});
const mocks = vi.hoisted(() => ({ activate: vi.fn(), load: vi.fn(), read: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/license.functions", () => ({ activateLicense: mocks.activate, manageLicenses: vi.fn(), myLicense: vi.fn(async () => ({ ok: false })), removeMyLicense: vi.fn() }));
vi.mock("@/lib/sync.functions", () => ({ loadRemoteConfig: mocks.load, readMT5State: mocks.read, pushRemoteConfig: vi.fn(), changePassword: vi.fn(), lockCustomerSetup: vi.fn(), setPushTarget: vi.fn(), pairMT5Customer: vi.fn() }));
import { LicenseGate } from "@/components/hft/LicenseGate";
import { Controller } from "@/components/hft/Controller";
import { SAVED_DATA_KEY, clearSavedData, rememberCustomer, readSaved, writeSaved, savedKeys, whenSavedDataReady } from "@/lib/saved-data";
import { isFreshLaunch, launchDestination } from "@/lib/launch";

const reading = {
  ok: true, serverTime: 1,
  account: { name: "Saved customer", login: "1", server: "S", balance: 4321.5, equity: 4330.25, profit: 8.75, freeMargin: 4330.25, deposit: 0, withdrawal: 0, closedProfit: 0 },
  prices: [], positions: [], config: { botRunning: false, version: 3 },
};

afterEach(() => { cleanup(); clearSavedData(); localStorage.clear(); sessionStorage.clear(); });

describe("instant reopen", () => {
  it("renders Home with the saved data before the network answers", async () => {
    // What the previous session left on the device.
    const previous = new QueryClient();
    previous.setQueryData(savedKeys.setup("CUSTOMER-A"), { hasPairing: true });
    previous.setQueryData(savedKeys.mt5("CUSTOMER-A"), reading);
    localStorage.setItem(SAVED_DATA_KEY, JSON.stringify({ buster: "", timestamp: Date.now(), clientState: dehydrate(previous) }));
    localStorage.setItem("hfcb.license.key", "TEST-LICENSE");
    localStorage.setItem("hfcb.customer-id", "CUSTOMER-A");
    localStorage.setItem("hfcb.device-id", "DEVICE-A");
    localStorage.setItem("hfcb.last-customer", "CUSTOMER-A");
    // The network never answers during this test.
    mocks.activate.mockImplementation(never); mocks.load.mockImplementation(never); mocks.read.mockImplementation(never);

    render(<LicenseGate><Controller /></LicenseGate>);

    expect((await screen.findAllByText("4 321.50")).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "High Frequency Chess Bot" })).toBeInTheDocument();
    expect(screen.getAllByText("MT5 link saved").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Restoring|Checking|Connecting to MT5|Reconnecting/)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Enter password...")).not.toBeInTheDocument();
    expect(screen.queryByText("Device Activation Required")).not.toBeInTheDocument();
  });

  it("closes access when the server later rejects the saved license", async () => {
    localStorage.setItem("hfcb.license.key", "TEST-LICENSE");
    localStorage.setItem("hfcb.customer-id", "CUSTOMER-A");
    localStorage.setItem("hfcb.device-id", "DEVICE-A");
    mocks.activate.mockResolvedValue({ ok: false, code: "revoked", message: "This license was revoked." });
    render(<LicenseGate><div>app open</div></LicenseGate>);
    await screen.findByText("This license was revoked.");
    expect(screen.queryByText("app open")).not.toBeInTheDocument();
  });

  it("keeps saved data on a reopen and clears it only for a different customer", async () => {
    await whenSavedDataReady();
    rememberCustomer("CUSTOMER-A");
    writeSaved(savedKeys.mt5("CUSTOMER-A"), reading);
    rememberCustomer("CUSTOMER-A");
    expect(readSaved(savedKeys.mt5("CUSTOMER-A"))).toEqual(reading);
    rememberCustomer("CUSTOMER-B");
    expect(readSaved(savedKeys.mt5("CUSTOMER-A"))).toBeUndefined();
  });

  it("opens Home on a fresh launch but not on a reload, and leaves admin and license pages alone", () => {
    expect(isFreshLaunch()).toBe(true);
    expect(isFreshLaunch()).toBe(false);
    expect(launchDestination("/settings", true)).toBe("/");
    expect(launchDestination("/settings", false)).toBeNull();
    expect(launchDestination("/admin/licenses", true)).toBeNull();
    expect(launchDestination("/license", true)).toBeNull();
  });
});
