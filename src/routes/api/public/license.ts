import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { licenseCredentialsSchema } from "@/lib/customer-license";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };

// Central license server for all apps. Manager permissions remain identifier-protected.
export const Route = createFileRoute("/api/public/license")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        const { checkLicense, manage } = await import("@/lib/license.server");
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ ok: false, error: "bad json" }, { status: 400, headers: cors }); }
        const check = z.object({ action: z.literal("check"), appId: z.string().min(1).max(50) }).extend(licenseCredentialsSchema.shape).safeParse(body);
        if (check.success) return Response.json(await checkLicense(check.data.key, check.data.deviceId, check.data.appId, check.data.customerId), { headers: cors });
        const m = z.object({ action: z.literal("manage"), identifier: z.string().min(1).max(100), op: z.record(z.string(), z.unknown()) }).safeParse(body);
        if (m.success) return Response.json(await manage(m.data.identifier, m.data.op), { headers: cors });
        return Response.json({ ok: false, error: "invalid request" }, { status: 400, headers: cors });
      },
    },
  },
});
