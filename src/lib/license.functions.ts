import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { checkLicense, manage, APP_ID, type ManageAction } from "./license.server";

export const activateLicense = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ key: z.string().min(4).max(64), deviceId: z.string().min(8).max(100) }).parse(d))
  .handler(async ({ data }) => checkLicense(data.key, data.deviceId, APP_ID));

export const manageLicenses = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ identifier: z.string().min(1).max(100), action: z.string().max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const r = await manage(data.identifier, JSON.parse(data.action) as ManageAction);
    return r.ok ? { ok: true as const, licenses: JSON.stringify(r.licenses) } : r;
  });
