import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { licenseCredentialsSchema } from "./customer-license";

export const activateLicense = createServerFn({ method: "POST" })
  .inputValidator((d) => licenseCredentialsSchema.parse(d))
  .handler(async ({ data }) => {
    const { checkLicense, APP_ID } = await import("./license.server");
    const r = await checkLicense(data.key, data.deviceId, APP_ID, data.customerId);
    return { ok: r.ok, message: r.message, customerId: r.customerId ?? "", apps: r.apps ?? [] };
  });

export const manageLicenses = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ identifier: z.string().min(1).max(100), action: z.string().max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const { manage } = await import("./license.server");
    let action: unknown;
    try { action = JSON.parse(data.action); } catch { return { ok: false as const, error: "Invalid request" }; }
    const r = await manage(data.identifier, action);
    return r.ok ? { ok: true as const, licenses: JSON.stringify(r.licenses) } : r;
  });
