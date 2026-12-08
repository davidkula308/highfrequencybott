import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ load: vi.fn(), push: vi.fn(), mt5: { linkLost: false } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/license.functions", () => ({ manageLicenses: vi.fn(), myLicense: vi.fn(async () => ({ ok: false })), removeMyLicense: vi.fn() }));
vi.mock("@/lib/sync.functions", () => ({ loadRemoteConfig: mocks.load, pushRemoteConfig: vi.fn(), changePassword: vi.fn(), lockCustomerSetup: vi.fn(), setPushTarget: vi.fn(), pairMT5Customer: vi.fn() }));
vi.mock("@/lib/controller-store", async (original) => {
  const actual = await original<typeof import("@/lib/controller-store")>();
  return { ...actual, useConfig: () => ({ cfg: actual.DEFAULT_CONFIG, ready: true, update: mocks.push }), hydrateConfig: vi.fn(), sessionPassword: { get: () => "", set: vi.fn() } };
});
vi.mock("@/lib/use-mt5-state", () => ({ useMT5State: () => ({ state: null, connected: false, linkLost: mocks.mt5.linkLost, error: "MT5 no longer accepts this link.", refresh: vi.fn() }) }));
import { Controller } from "@/components/hft/Controller";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mt5.linkLost = false;
  mocks.push.mockResolvedValue({ ok: true, delivered: "sent" });
  mocks.load.mockResolvedValue({ ok: true, config: "{}", hasPairing: true });
  localStorage.setItem("hfcb.license.key", "TEST-LICENSE");
  localStorage.setItem("hfcb.customer-id", "CUSTOMER-A");
  localStorage.setItem("hfcb.device-id", "DEVICE-A");
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe("Execution settings", () => {
  it("sends the chosen rolling cap without starting or stopping the bot", async () => {
    render(<Controller />);
    await screen.findByText("MT5 pairing saved");
    const count = screen.getByLabelText("Maximum open trades in rolling");
    expect(count).toHaveValue(6);
    fireEvent.change(count, { target: { value: "9" } });
    fireEvent.blur(count);
    expect(mocks.push).toHaveBeenLastCalledWith({ tradesPerWave: 9 });
    fireEvent.change(count, { target: { value: "101" } });
    fireEvent.blur(count);
    expect(mocks.push).toHaveBeenLastCalledWith({ tradesPerWave: 100 });
    expect(count).toHaveValue(100);
  });
  it("sends only the setting the customer changed", async () => {
    render(<Controller />);
    fireEvent.click(await screen.findByRole("button", { name: /BATCH/ }));
    expect(mocks.push).toHaveBeenLastCalledWith({ openStyle: "batch" });
    const size = screen.getByLabelText("Trades per batch");
    expect(size).toHaveValue(6);
    fireEvent.change(size, { target: { value: "80" } });
    fireEvent.blur(size);
    expect(mocks.push).toHaveBeenLastCalledWith({ batchSize: 50 });
    const after = screen.getByLabelText("Cooldown after opened trades");
    expect(after).toHaveValue(0);
    fireEvent.change(after, { target: { value: "7" } });
    fireEvent.blur(after);
    expect(mocks.push).toHaveBeenLastCalledWith({ cooldownAfter: 7 });
    expect(screen.getByLabelText("Cooldown duration seconds")).toHaveValue(7);
  });
  it("keeps the saved link on screen while reconnecting and asks for a code only when MT5 refuses it", async () => {
    const { unmount } = render(<Controller />);
    await screen.findByText("MT5 pairing saved");
    expect(screen.queryByLabelText("Pair this customer with MT5")).not.toBeInTheDocument();
    unmount();
    mocks.mt5.linkLost = true;
    render(<Controller />);
    expect(await screen.findByLabelText("Pair this customer with MT5")).toBeInTheDocument();
  });
});
