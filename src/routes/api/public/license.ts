import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { appIdSchema, licenseCredentialsSchema } from "@/lib/customer-license";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };

export const Route = createFileRoute("/api/public/license")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ ok: false, error: "bad json" }, { status: 400, headers: cors }); }
        const { checkLicense, manage } = await import("@/lib/license.server");
        const check = licenseCredentialsSchema.extend({ action: z.literal("check"), appId: appIdSchema }).safeParse(body);
        try {
          if (check.success) {
            const { key, deviceId, appId, customerId } = check.data;
            const r = await checkLicense(key, deviceId, appId, customerId);
            return Response.json({ ok: r.ok, code: r.code, message: r.message, customerId: r.customerId ?? "", apps: r.apps ?? [], plan: r.plan ?? "", expiresAt: r.expiresAt ?? null }, { headers: cors });
          }
          const m = z.object({ action: z.literal("manage"), identifier: z.string().min(1).max(100), op: z.unknown() }).safeParse(body);
          if (m.success) {
            const r = await manage(m.data.identifier, m.data.op);
            return Response.json(r, { status: r.ok ? 200 : 403, headers: cors });
          }
          return Response.json({ ok: false, error: "License key, admin-issued Customer ID, device ID and recognized app ID are required." }, { status: 400, headers: cors });
        } catch { return Response.json({ ok: false, error: "License service unavailable" }, { status: 503, headers: cors }); }
      },
    },
  },
});
