import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => read }));
vi.mock("@/lib/sync.functions", () => ({ readMT5State: vi.fn() }));
vi.mock("@/lib/controller-store", () => ({ sessionPassword: { get: () => "test-only-password" }, observeRemoteVersion: vi.fn(), observeRemoteSettings: vi.fn() }));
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
  it("keeps the last reading through 503s and timeouts, retrying after 1s, 2s, 5s then 10s", async () => {
    vi.useFakeTimers();
    read.mockResolvedValueOnce({ ok: true, state })
      .mockResolvedValueOnce({ ok: false, linkLost: false, error: "Reconnecting to MT5…" })
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ ok: false, linkLost: false, error: "Reconnecting to MT5…" })
      .mockResolvedValueOnce({ ok: false, linkLost: false, error: "Reconnecting to MT5…" })
      .mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, true));
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(read).toHaveBeenCalledTimes(2);
    for (const [wait, calls] of [[999, 2], [1, 3], [1999, 3], [1, 4], [4999, 4], [1, 5], [9999, 5], [1, 6]] as const) {
      await act(async () => { await vi.advanceTimersByTimeAsync(wait); });
      expect(read).toHaveBeenCalledTimes(calls);
      if (calls < 6) { expect(result.current.linkLost).toBe(false); expect(result.current.state?.account.balance).toBe(1000); }
    }
    expect(result.current.connected).toBe(true);
    unmount();
  });
  it("asks for a new link only after MT5 refuses the saved one three readings in a row", async () => {
    vi.useFakeTimers();
    const refused = { ok: false, linkLost: true, error: "MT5 no longer accepts this link. Pair this customer again with a new link code." };
    read.mockResolvedValue(refused);
    const { result, unmount } = renderHook(() => useMT5State(true, false));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.linkLost).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current.linkLost).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(read).toHaveBeenCalledTimes(3);
    expect(result.current.linkLost).toBe(true);
    unmount();
  });
  it("keeps the link and reconnects by itself after a single refusal", async () => {
    vi.useFakeTimers();
    read.mockResolvedValueOnce({ ok: false, linkLost: true, error: "refused" }).mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, false));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.linkLost).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current.connected).toBe(true);
    expect(result.current.linkLost).toBe(false);
    unmount();
  });
  it("abandons a reading that never answers and keeps polling", async () => {
    vi.useFakeTimers();
    read.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, false));
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(result.current.connected).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.connected).toBe(true);
    unmount();
  });
  it("reconnects at once when the customer comes back to the app", async () => {
    vi.useFakeTimers();
    read.mockResolvedValueOnce({ ok: false, linkLost: false, error: "Reconnecting to MT5…" }).mockResolvedValue({ ok: true, state });
    const { result, unmount } = renderHook(() => useMT5State(true, false));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.connected).toBe(false);
    await act(async () => { window.dispatchEvent(new Event("online")); await Promise.resolve(); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.connected).toBe(true);
    unmount();
  });
});
