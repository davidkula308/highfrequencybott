import { createFileRoute } from "@tanstack/react-router";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };

// Customer config feed: no anonymous/global default-row fallback remains.
export const Route = createFileRoute("/api/public/simulator-config")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async () => Response.json({ ok: false, error: "Customer activation is required" }, { status: 405, headers: cors }),
      POST: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ ok: false, error: "Invalid request" }, { status: 400, headers: cors }); }
        try {
          const { customerRequestSchema, resolveCustomerScope } = await import("@/lib/customer-scope.server");
          const data = customerRequestSchema.parse(body);
          const { row } = await resolveCustomerScope(data);
          return Response.json({ ...(row.config as object), serverUpdatedAt: row.updated_at }, { headers: cors });
        } catch { return Response.json({ ok: false, error: "Customer activation or password rejected" }, { status: 403, headers: cors }); }
      },
    },
  },
});
