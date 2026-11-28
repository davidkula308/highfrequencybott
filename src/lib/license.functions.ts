import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { deviceSchema, licenseCredentialsSchema } from "./customer-license";

const publicResult = (r: { ok: boolean; message: string; customerId: string; apps: string[]; plan: string; expiresAt: string | null }) => ({
  ok: r.ok, message: r.message, customerId: r.customerId, apps: r.apps, plan: r.plan, expiresAt: r.expiresAt,
});

export const activateLicense = createServerFn({ method: "POST" })
  .inputValidator((d) => licenseCredentialsSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { activateCustomer } = await import("./license.server");
    const result = await activateCustomer(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
    return publicResult(result);
  });

export const restoreLicense = createServerFn({ method: "POST" })
  .inputValidator((d) => deviceSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { restoreCustomer } = await import("./license.server");
      const result = await restoreCustomer(data.deviceId, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      return publicResult(result);
    } catch (error) {
      return publicResult({ ok: false, message: error instanceof Error ? error.message : "Activation required", customerId: "", apps: [], plan: "", expiresAt: null });
    }
  });

export const clearLicenseSession = createServerFn({ method: "POST" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  const { clearCustomerSession } = await import("./license.server");
  await clearCustomerSession(process.env["LICENSE_SESSION_SECRET"] ?? "");
  return { ok: true };
});
