import { createFileRoute } from "@tanstack/react-router";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, x-customer-id", "Cache-Control": "no-store" };

/** Service-authenticated, customer-scoped fallback. No global account feed. */
export const Route = createFileRoute("/api/public/simulator-config")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async ({ request }) => {
        const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
        if (!token) return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data: connection } = await db.from("controller_state").select("push_key").eq("id", "default").single();
        const expected = process.env["REMOTE_CONTROL_KEY"] || connection?.push_key;
        const { sha } = await import("@/lib/license.server");
        if (!expected || (await sha(token)) !== (await sha(expected))) return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });
        const customerId = request.headers.get("X-Customer-Id")?.trim();
        if (!customerId) return Response.json({ error: "Customer ID required" }, { status: 400, headers: cors });
        const { data: customer } = await db.from("license_customers").select("id").eq("customer_id", customerId).maybeSingle();
        if (!customer) return Response.json({ error: "Customer not found" }, { status: 404, headers: cors });
        const { data: licenses } = await db.from("licenses").select("id, expires_at").eq("tenant_id", customer.id).eq("status", "active").in("app_id", ["all", "hfcb"]);
        if (!licenses?.some((l) => !l.expires_at || Date.parse(l.expires_at) > Date.now())) return Response.json({ error: "No active customer license" }, { status: 403, headers: cors });
        const { data, error } = await db.from("controller_state").select("config, updated_at").eq("id", `customer:${customer.id}`).eq("tenant_id", customer.id).maybeSingle();
        if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: cors });
        if (!data) return Response.json({ error: "Customer settings not found" }, { status: 404, headers: cors });
        return Response.json({ ...(data.config as object), serverUpdatedAt: data.updated_at }, { headers: cors });
      },
    },
  },
});
