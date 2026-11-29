import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => read }));
vi.mock("@/lib/sync.functions", () => ({ readMT5State: vi.fn() }));
vi.mock("@/lib/controller-store", () => ({ sessionPassword: { get: () => "test-only-password" }, observeRemoteVersion: vi.fn() }));
vi.mock("@/lib/customer-id", () => ({ customerLicense: { get: () => ({ key: "test-license", customerId: "CUS-A", deviceId: "DEV-AAAA-BBBB" }) } }));
import { useMT5State } from "@/lib/use-mt5-state";

const state = { account: { balance: 1000, equity: 1000.6, profit: 0.6 }, config: { botRunning: true, version: 1 }, positions: [], prices: [] };
afterEach(() => { vi.useRealTimers(); read.mockReset(); });

describe("authenticated MT5 polling", () => {
  it("does not overlap requests and polls 300ms after each active response", async () => {
    vi.useFakeTimers();
    let finish: (value: unknown) => void = () => { throw new Error("No poll"); };
    read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, true));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); void result.current.refresh(); });
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith({ data: { key: "test-license", customerId: "CUS-A", deviceId: "DEV-AAAA-BBBB", password: "test-only-password" } });
    await act(async () => { finish({ ok: true, state }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(299); });
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.state?.account.balance).toBe(1000);
    unmount();
  });
  it("marks failures disconnected and reconnects without modifying account totals", async () => {
    vi.useFakeTimers();
    read.mockResolvedValueOnce({ ok: false, error: "Connection lost" }).mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, true));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.connected).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(result.current.connected).toBe(true);
    expect(result.current.state?.account.equity).toBe(1000.6);
    unmount();
  });
});