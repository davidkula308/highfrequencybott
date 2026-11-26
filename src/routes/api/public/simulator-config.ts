import { createFileRoute } from "@tanstack/react-router";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization", "Cache-Control": "no-store" };

// Private read-only feed: a customer's pairing token can only read its own scope.
export const Route = createFileRoute("/api/public/simulator-config")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async ({ request }) => {
        const scopeId = new URL(request.url).searchParams.get("scopeId") ?? "";
        const token = request.headers.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1] ?? "";
        if (!scopeId || !token) return Response.json({ error: "Private pairing required" }, { status: 401, headers: cors });
        const { readPrivateFeed } = await import("@/lib/controller-access.server");
        const data = await readPrivateFeed(scopeId, token);
        if (!data) return Response.json({ error: "Private pairing required" }, { status: 401, headers: cors });
        return Response.json({ ...(data.config as object), ok: true, isolationVersion: 1, scopeId, serverUpdatedAt: data.updatedAt }, { headers: cors });
      },
    },
  },
});
