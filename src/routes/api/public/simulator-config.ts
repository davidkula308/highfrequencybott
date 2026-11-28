import { createFileRoute } from "@tanstack/react-router";
import { customerRowId } from "@/lib/customer-license";
import { normalizeCustomerId } from "@/lib/customer-id";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, x-customer-id", "Cache-Control": "no-store" };

/** Service-authenticated, customer-scoped fallback. There is deliberately no global feed. */
export const Route = createFileRoute("/api/public/simulator-config")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async ({ request }) => {
        const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
        const customerId = normalizeCustomerId(request.headers.get("X-Customer-ID"));
        if (!token) return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });
        if (!customerId) return Response.json({ error: "Customer ID required" }, { status: 400, headers: cors });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data: connection } = await db.from("controller_state").select("push_key").eq("id", "default").single();
        const expected = process.env["REMOTE_CONTROL_KEY"] || connection?.push_key;
        const { sha } = await import("@/lib/license.server");
        if (!expected || (await sha(token)) !== (await sha(expected))) return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });
        const { data, error } = await db.from("controller_state").select("config, updated_at").eq("id", customerRowId(customerId)).maybeSingle();
        if (error) return Response.json({ error: "Unavailable" }, { status: 503, headers: cors });
        if (!data) return Response.json({ error: "Customer settings not found" }, { status: 404, headers: cors });
        const config = data.config && typeof data.config === "object" && !Array.isArray(data.config) ? data.config : {};
        return Response.json({ ...config, customerId, serverUpdatedAt: data.updated_at }, { headers: cors });
      },
    },
  },
});
