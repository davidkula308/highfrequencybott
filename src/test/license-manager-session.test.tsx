import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { manage } = vi.hoisted(() => ({ manage: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => manage }));
vi.mock("@/lib/license.functions", () => ({ manageLicenses: vi.fn() }));
import { LicenseManager } from "@/components/hft/LicenseManager";

beforeEach(() => {
  manage.mockReset().mockResolvedValue({ ok: true, licenses: "[]" });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function unlock() {
  fireEvent.change(screen.getByLabelText("License manager identifier"), { target: { value: "TEST-MANAGER" } });
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  await screen.findByRole("button", { name: "Generate" });
}

describe("license-manager access is never remembered", () => {
  it("submits the customer label when generating a license", async () => {
    render(<LicenseManager onClose={() => {}} />);
    await unlock();
    fireEvent.change(screen.getByLabelText("Customer name / note"), { target: { value: "Customer North" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(manage).toHaveBeenCalledTimes(2));
    const request = manage.mock.calls[1]?.[0] as { data: { action: string } } | undefined;
    expect(request).toBeDefined();
    expect(JSON.parse(request?.data.action ?? "{}")).toMatchObject({ op: "create", label: "Customer North" });
  });

  it("requires a fresh identifier on reopening and never writes manager credentials to storage", async () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const view = render(<LicenseManager onClose={() => {}} />);
    await unlock();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByLabelText("License manager identifier")).toHaveValue("");
    view.unmount();
    render(<LicenseManager onClose={() => {}} />);
    expect(screen.getByLabelText("License manager identifier")).toHaveValue("");
    expect(writes).not.toHaveBeenCalled();
  });

  it("clears manager access when the app enters the background", async () => {
    render(<LicenseManager onClose={() => {}} />);
    await unlock();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByLabelText("License manager identifier")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
  });

  it("does not restore authorization from a response that arrives after locking", async () => {
    let complete: ((value: { ok: boolean; licenses: string }) => void) | undefined;
    manage.mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    render(<LicenseManager onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("License manager identifier"), { target: { value: "TEST-MANAGER" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    fireEvent(window, new Event("pagehide"));
    await act(async () => { complete?.({ ok: true, licenses: "[]" }); });
    expect(screen.getByLabelText("License manager identifier")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
  });

  it("locks when a previously accepted identifier is rejected by the server", async () => {
    render(<LicenseManager onClose={() => {}} />);
    await unlock();
    manage.mockResolvedValueOnce({ ok: false, error: "Invalid manager identifier" });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(screen.getByLabelText("License manager identifier")).toHaveValue(""));
  });
});