import { describe, expect, it } from "vitest";
import { manageActionSchema, MAX_LICENSE_DEVICES } from "@/lib/customer-license";

const id = "3f2b8c1e-5d47-4a9b-8e21-7c6f0a1b2d3e";

describe("devices per license key", () => {
  it("lets the manager allow a key on more devices, up to the limit", () => {
    expect(manageActionSchema.safeParse({ op: "setMaxDevices", id, devices: 2 }).success).toBe(true);
    expect(manageActionSchema.safeParse({ op: "setMaxDevices", id, devices: MAX_LICENSE_DEVICES }).success).toBe(true);
    expect(manageActionSchema.safeParse({ op: "setMaxDevices", id, devices: MAX_LICENSE_DEVICES + 1 }).success).toBe(false);
  });

  it("never allows a key on zero devices", () => {
    expect(manageActionSchema.safeParse({ op: "setMaxDevices", id, devices: 0 }).success).toBe(false);
    expect(manageActionSchema.safeParse({ op: "create", appId: "all", label: "", plan: "lifetime", devices: 0 }).success).toBe(false);
  });

  it("issues a key for a chosen number of devices, one when not chosen", () => {
    expect(manageActionSchema.safeParse({ op: "create", appId: "all", label: "Two phones", plan: "lifetime", devices: 2 }).success).toBe(true);
    expect(manageActionSchema.safeParse({ op: "create", appId: "all", label: "", plan: "lifetime" }).success).toBe(true);
  });
});
