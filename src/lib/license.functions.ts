import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { checkLicense, manage, APP_ID, type ManageAction } from "./license.server";
import { licenseCredentialsSchema } from "./customer-license";

export const activateLicense = createServerFn({ method: "POST" })
  .inputValidator((d) => licenseCredentialsSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try { return await checkLicense(data.key, data.deviceId, APP_ID, data.customerId); }
    catch { return { ok: false as const, code: "unavailable", message: "License verification is unavailable. Check your connection and try again." }; }
  });

export const manageLicenses = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ identifier: z.string().min(1).max(100), action: z.string().max(4000) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const action: unknown = JSON.parse(data.action);
      const r = await manage(data.identifier, action as ManageAction);
      return r.ok ? { ok: true as const, licenses: JSON.stringify(r.licenses) } : r;
    } catch { return { ok: false as const, error: "Invalid license management request" }; }
  });
