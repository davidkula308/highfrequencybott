import { z } from "zod";

const UUID = z.string().uuid();
const access = z.object({ ok: z.literal(true), tenantId: UUID, licenseId: UUID.nullable().optional(), licenseKey: z.string().min(4).max(64).optional(), installationId: z.string().nullable().optional() });
export type TenantAccess = z.infer<typeof access>;

function authority() {
  const base = (process.env["LICENSE_AUTHORITY_URL"] ?? "").replace(/\/+$/, "");
  const key = process.env["LICENSE_REMOTE_RELAY_KEY"];
  if (!base.startsWith("https://") || !key) throw new Error("Central license service is not configured");
  return { base, key };
}

/** Ask the central (Binance) license service which customer owns this license on this device. */
async function callAccess(body: Record<string, unknown>): Promise<TenantAccess | null> {
  const { base, key } = authority();
  const r = await fetch(`${base}/api/public/licenses/access`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ app: "remote", ...body }),
  });
  if (r.status === 401 || r.status === 403 || r.status === 404) return null;
  if (!r.ok) throw new Error("Central license service unavailable");
  const p = access.safeParse(await r.json().catch(() => null));
  return p.success ? p.data : null;
}

export const resolveTenant = (licenseKey: string, installationId: string) => callAccess({ licenseKey, installationId });
/** Single-use registration handoff: the central service consumes the token and returns the owner. */
export const consumeHandoff = (handoffToken: string, installationId: string) => callAccess({ handoffToken, installationId, consume: true });
