import { z } from "zod";

export const CONNECTED_APPS = [
  { id: "remote", name: "High Frequency Bot" },
  { id: "mt5", name: "MetaTrader" },
  { id: "binance", name: "Binance" },
  { id: "exness", name: "Exness" },
] as const;

/** Raw credentials are accepted only by activation. They are never returned to the browser. */
export const licenseCredentialsSchema = z.object({
  key: z.string().trim().min(4).max(128),
  customerId: z.string().trim().min(1).max(100),
  deviceId: z.uuid(),
});
export type LicenseCredentials = z.infer<typeof licenseCredentialsSchema>;
export const deviceSchema = z.object({ deviceId: z.uuid() });

export function customerRowId(customerId: string) {
  return `customer:${encodeURIComponent(customerId.trim())}`;
}

export function customerStorageKey(kind: "config" | "history", id: string) {
  if (!id.trim()) throw new Error("Activate a customer account first");
  return `hfcb.${kind}.customer.${encodeURIComponent(id.trim())}`;
}
