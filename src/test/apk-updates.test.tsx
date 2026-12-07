import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APK_PATH, fetchLatestApk, onlineUpdateUrl } from "@/lib/apk-updates";
import { InstallButton } from "@/components/hft/InstallButton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

describe("APK updates", () => {
  it("fetches the current online APK without cached data", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes));
    const blob = await fetchLatestApk("https://highfrequencybott.lovable.app", fetcher);
    const call = fetcher.mock.calls[0];
    if (!call) throw new Error("No update request");
    expect(new URL(String(call[0])).pathname).toBe(APK_PATH);
    expect(call[1]?.cache).toBe("no-store");
    expect(blob.size).toBe(7);
    expect(blob.type).toBe("application/vnd.android.package-archive");
  });

  it("rejects a missing APK rather than offering an error page for installation", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("missing", { status: 404 }));
    await expect(fetchLatestApk("https://highfrequencybott.lovable.app", fetcher)).rejects.toThrow("APK unavailable");
  });

  it("rejects an HTML response even when the server returns success", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("<html>sign in</html>"));
    await expect(fetchLatestApk("https://highfrequencybott.lovable.app", fetcher)).rejects.toThrow("did not return an Android APK");
  });

  it("opens published updates without clearing customer activation storage", () => {
    localStorage.setItem("hfcb.customer-id", "CUSTOMER-A");
    const url = new URL(onlineUpdateUrl());
    expect(url.origin).toBe("https://highfrequencybott.lovable.app");
    expect(url.searchParams.has("update")).toBe(true);
    expect(localStorage.getItem("hfcb.customer-id")).toBe("CUSTOMER-A");
    localStorage.removeItem("hfcb.customer-id");
  });

  it("fetches updates then offers a user-triggered installation download", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes)));
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:latest-apk") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    render(<InstallButton />);
    fireEvent.click(screen.getByRole("button", { name: "Fetch Updates" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Install APK Update" })).toHaveAttribute("href", "blob:latest-apk"));
    expect(screen.getByRole("link", { name: "Install APK Update" })).toHaveAttribute("download", "hf-chess-bot.apk");
  });

  it("fetches the latest APK when the app is refreshed", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(bytes));
    vi.stubGlobal("fetch", fetcher);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:update") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const view = render(<InstallButton />);
    expect(fetcher).not.toHaveBeenCalled();
    view.rerender(<InstallButton fetchSignal={1} />);
    expect(await screen.findByText("Install APK Update")).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
