import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), clear: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getSession: mocks.get, updateSession: mocks.update, clearSession: mocks.clear }));
import { forgetCustomerSetup, hasRememberedSetup, rememberCustomerSetup, setupMatches, type SetupBinding } from "@/lib/customer-setup.server";

const secret = "test-only-customer-setup-secret-at-least-32-characters";
const binding: SetupBinding = { customerId: "CUSTOMER-A", tenantId: "tenant-A", licenseId: "license-A", deviceId: "device-A", passwordHash: "hashed-controller-password" };
beforeEach(() => { vi.clearAllMocks(); mocks.get.mockResolvedValue({ data: binding }); vi.stubEnv("NODE_ENV", "production"); });
afterEach(() => vi.unstubAllEnvs());

describe("one-time customer setup", () => {
  it("restores the same customer's setup without a stored controller password", async () => {
    await expect(hasRememberedSetup(binding, secret)).resolves.toBe(true);
    await rememberCustomerSetup(binding, secret);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ name: "hfcb-customer-setup", cookie: { httpOnly: true, secure: true, sameSite: "strict", path: "/" } }), binding);
    expect(mocks.update.mock.calls[0]?.[1]).not.toHaveProperty("password");
    expect(mocks.update.mock.calls[0]?.[1]).not.toHaveProperty("identifier");
  });

  it.each(["customerId", "tenantId", "licenseId", "deviceId", "passwordHash"] as const)("rejects saved access when %s changes", (field) => {
    expect(setupMatches(binding, { ...binding, [field]: "changed" })).toBe(false);
  });

  it("rejects missing, invalid, or undecipherable remembered access", async () => {
    await expect(hasRememberedSetup(binding, "")).resolves.toBe(false);
    mocks.get.mockRejectedValueOnce(new Error("Invalid encrypted session"));
    await expect(hasRememberedSetup(binding, secret)).resolves.toBe(false);
  });

  it("explicit Lock clears only the remembered customer cookie", async () => {
    await forgetCustomerSetup(secret);
    expect(mocks.clear).toHaveBeenCalledWith(expect.objectContaining({ name: "hfcb-customer-setup" }));
  });
});