import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/controller-store";

const mocks = vi.hoisted(() => ({ load: vi.fn(), push: vi.fn(), hydrate: vi.fn(), setPassword: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/license.functions", () => ({ manageLicenses: vi.fn(), myLicense: vi.fn(async () => ({ ok: false })), removeMyLicense: vi.fn() }));
vi.mock("@/lib/sync.functions", () => ({ loadRemoteConfig: mocks.load, pushRemoteConfig: mocks.push, changePassword: vi.fn(), lockCustomerSetup: vi.fn(), setPushTarget: vi.fn(), pairMT5Customer: vi.fn() }));
vi.mock("@/lib/controller-store", async (original) => {
  const actual = await original<typeof import("@/lib/controller-store")>();
  return { ...actual, useConfig: () => ({ cfg: actual.DEFAULT_CONFIG, ready: true, update: mocks.push }), hydrateConfig: mocks.hydrate, sessionPassword: { get: () => "", set: mocks.setPassword } };
});
vi.mock("@/lib/use-mt5-state", () => ({ useMT5State: () => ({ state: null, connected: false, error: "", refresh: vi.fn() }) }));
import { Controller } from "@/components/hft/Controller";
import { clearSavedData } from "@/lib/saved-data";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem("hfcb.license.key", "TEST-LICENSE");
  localStorage.setItem("hfcb.customer-id", "CUSTOMER-A");
  localStorage.setItem("hfcb.device-id", "DEVICE-A");
});
afterEach(() => { cleanup(); clearSavedData(); localStorage.clear(); });

describe("returning customer setup", () => {
  it("restores saved configuration and pairing without another password or trade submission", async () => {
    const config = { ...DEFAULT_CONFIG, simTheme: "dark", lot: 0.07, accountName: "Saved customer" };
    mocks.load.mockResolvedValue({ ok: true, config: JSON.stringify(config), hasPairing: true });
    render(<Controller />);
    await screen.findByText("MT5 pairing saved");
    expect(mocks.load).toHaveBeenCalledWith({ data: { key: "TEST-LICENSE", customerId: "CUSTOMER-A", deviceId: "DEVICE-A", password: "" } });
    expect(mocks.hydrate).toHaveBeenCalledWith(config);
    expect(mocks.setPassword).toHaveBeenCalledWith("");
    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("Enter password...")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Pair this customer with MT5")).not.toBeInTheDocument();
  });

  it("keeps retrying a saved setup instead of asking for setup again when the server cannot be reached", async () => {
    mocks.load.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: false, temporary: true, error: "License verification unavailable" })
      .mockResolvedValue({ ok: true, config: JSON.stringify(DEFAULT_CONFIG), hasPairing: true });
    render(<Controller />);
    await screen.findByText(/Reconnecting to your saved setup/);
    expect(screen.queryByPlaceholderText("Enter password...")).not.toBeInTheDocument();
    await screen.findByText("MT5 pairing saved", {}, { timeout: 6000 });
    expect(mocks.load).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem("hfcb.license.key")).toBe("TEST-LICENSE");
  }, 10_000);

  it("keeps saved settings intact if remembered access cannot be verified", async () => {
    mocks.load.mockResolvedValue({ ok: false, error: "Unlock this customer once" });
    render(<Controller />);
    await waitFor(() => expect(screen.getByPlaceholderText("Enter password...")).toBeInTheDocument());
    expect(mocks.hydrate).not.toHaveBeenCalled();
    expect(localStorage.getItem("hfcb.customer-id")).toBe("CUSTOMER-A");
    expect(mocks.push).not.toHaveBeenCalled();
  });
});