import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };

// Central license server for all apps.
// { action: "check", key, deviceId, appId } -> activate/verify (binds key to first device)
// { action: "manage", identifier, op: {...} } -> admin management (identifier is checked server-side)
export const Route = createFileRoute("/api/public/license")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        const { checkLicense, manage } = await import("@/lib/license.server");
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ ok: false, error: "bad json" }, { status: 400, headers: cors }); }
        const check = z.object({ action: z.literal("check"), key: z.string().min(4).max(64), deviceId: z.string().min(8).max(100), appId: z.string().min(1).max(50) }).safeParse(body);
        if (check.success) return Response.json(await checkLicense(check.data.key, check.data.deviceId, check.data.appId), { headers: cors });
        const m = z.object({ action: z.literal("manage"), identifier: z.string().min(1).max(100), op: z.record(z.string(), z.unknown()) }).safeParse(body);
        if (m.success) return Response.json(await manage(m.data.identifier, m.data.op as never), { headers: cors });
        return Response.json({ ok: false, error: "invalid request" }, { status: 400, headers: cors });
      },
    },
  },
});
