import { z } from "zod";

export const CONNECTED_APPS = [
  { id: "hfcb", name: "High Frequency Bot" },
  { id: "mt5", name: "MetaTrader" },
  { id: "binance", name: "Binance" },
  { id: "exness", name: "Exness" },
] as const;

/** Tidies a typed or pasted key: stray spaces, missing dashes, lower case, or the same key pasted more than once. */
export function normalizeLicenseKey(raw: string) {
  const typed = raw.trim().toUpperCase();
  const chars = typed.replace(/[^A-Z0-9]/g, "");
  if (chars.length >= 16 && chars.length % 16 === 0) {
    const one = chars.slice(0, 16);
    if (one.repeat(chars.length / 16) === chars) return one.match(/.{4}/g)!.join("-");
  }
  return typed;
}

/** A failure to reach the service, never a rejection: a set-up device keeps its setup and retries. */
export class TemporaryFailure extends Error {}

const KEY_SHAPE = /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/;

/** Puts the key and Customer ID the right way round when they were typed in each other's boxes. */
export function orderLicenseCredentials(key: string, customerId: string) {
  const k = normalizeLicenseKey(key);
  const id = customerId.trim();
  const idAsKey = normalizeLicenseKey(id);
  if (!KEY_SHAPE.test(k) && KEY_SHAPE.test(idAsKey)) return { key: idAsKey, customerId: key.trim().toUpperCase() };
  return { key: k, customerId: id };
}

export const licenseCredentialsSchema = z.object({
  key: z.string().trim().min(4).max(64),
  customerId: z.string().trim().min(1).max(100),
  deviceId: z.string().trim().min(8).max(100),
});
export type LicenseCredentials = z.infer<typeof licenseCredentialsSchema>;

/** The most devices one key may be allowed on. */
export const MAX_LICENSE_DEVICES = 50;

export const manageActionSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z.object({
    op: z.literal("create"),
    appId: z.enum(["all", "hfcb", "mt5", "binance", "exness"]),
    label: z.string().max(200),
    plan: z.enum(["lifetime", "30days", "custom"]),
    days: z.number().int().min(1).max(36500).optional(),
    customerId: z.string().trim().max(100).optional(),
    devices: z.number().int().min(1).max(MAX_LICENSE_DEVICES).optional(),
  }),
  z.object({ op: z.literal("assignCustomer"), id: z.uuid(), customerId: z.string().trim().min(1).max(100) }),
  z.object({ op: z.literal("setStatus"), id: z.uuid(), status: z.enum(["active", "suspended", "revoked"]) }),
  z.object({ op: z.literal("setPlan"), id: z.uuid(), plan: z.enum(["lifetime", "30days", "custom"]), days: z.number().int().min(1).max(36500).optional() }),
  z.object({ op: z.literal("resetDevice"), id: z.uuid(), deviceId: z.string().trim().max(100).optional() }),
  z.object({ op: z.literal("setMaxDevices"), id: z.uuid(), devices: z.number().int().min(1).max(MAX_LICENSE_DEVICES) }),
  z.object({ op: z.literal("removeDevice"), id: z.uuid(), deviceId: z.string().trim().min(1).max(100) }),
  z.object({ op: z.literal("delete"), id: z.uuid() }),
  z.object({ op: z.literal("changeIdentifier"), next: z.string().min(4).max(100) }),
]);

export function customerStorageKey(kind: "config" | "history", id: string) {
  if (!id.trim()) throw new Error("Activate a customer account first");
  return `hfcb.${kind}.customer.${encodeURIComponent(id.trim())}`;
}

export type KeyView = "hidden" | "partial" | "full";
/** How the customer's own key is shown: fully, first and last block only, or not at all. */
export function maskLicenseKey(key: string, view: KeyView) {
  if (view === "full") return key;
  const blocks = key.split("-");
  return blocks.map((b, i) => view === "partial" && (i === 0 || i === blocks.length - 1) ? b : "•".repeat(b.length)).join("-");
}
