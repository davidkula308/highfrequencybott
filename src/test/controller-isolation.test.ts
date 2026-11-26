import { describe, expect, it } from "vitest";
import { confirmsIsolation, controllerScope, privateStorageKey } from "@/lib/controller-isolation";

const alice = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", app_id: "hfcb", status: "active", device_id: "DEV-SAME-PHONE", expires_at: null };
const bob = { ...alice, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };

describe("Customer isolation", () => {
  it("keeps different customers separate even when their phones have the same device fingerprint", () => {
    expect(controllerScope(alice, "DEV-SAME-PHONE")).toBe("license:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(controllerScope(bob, "DEV-SAME-PHONE")).toBe("license:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  });
  it("denies another device, suspended licenses, expired licenses and unbound licenses", () => {
    expect(controllerScope(alice, "DEV-OTHER-PHONE")).toBeNull();
    expect(controllerScope({ ...alice, status: "suspended" }, "DEV-SAME-PHONE")).toBeNull();
    expect(controllerScope({ ...alice, expires_at: "2026-01-01T00:00:00Z" }, "DEV-SAME-PHONE", Date.UTC(2026, 10, 26))).toBeNull();
    expect(controllerScope({ ...alice, device_id: null }, "DEV-SAME-PHONE")).toBeNull();
  });
  it("uses private storage for deposits, settings, history and passwords, never the shared namespace", () => {
    expect(privateStorageKey("license:alice", "history")).not.toBe(privateStorageKey("license:bob", "history"));
    expect(privateStorageKey("license:alice", "password")).not.toBe(privateStorageKey("license:bob", "password"));
    expect(() => privateStorageKey("default", "config")).toThrow();
  });
  it("refuses old global receivers and acknowledgements for another customer", () => {
    expect(confirmsIsolation({ ok: true }, "license:alice")).toBe(false);
    expect(confirmsIsolation({ ok: true, isolationVersion: 1, scopeId: "license:bob" }, "license:alice")).toBe(false);
    expect(confirmsIsolation({ ok: true, isolationVersion: 1, scopeId: "license:alice" }, "license:alice")).toBe(true);
  });
});