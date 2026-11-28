import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { customerRowId, deviceSchema } from "./customer-license";
import { normalizeCustomerId } from "./customer-id";

const customerRequest = deviceSchema.extend({ password: z.string().min(1).max(100) });
type CustomerRequest = z.infer<typeof customerRequest>;
type Connection = { push_url: string; push_key: string; connection_token: string };

async function scope(data: CustomerRequest, hubKey: string, sessionSecret: string, create = false) {
  const { authorizeCustomer, sha } = await import("./license.server");
  const owner = await authorizeCustomer(data.deviceId, hubKey, sessionSecret);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: connection, error: connectionError } = await db.from("controller_state").select("password_hash, push_url, push_key, connection_token").eq("id", "default").single();
  if (connectionError || !connection) throw new Error("Connection settings unavailable");
  const id = customerRowId(owner.customerId);
  let { data: existing, error } = await db.from("controller_state").select("config, password_hash, updated_at, connection_token").eq("id", id).maybeSingle();
  if (error) throw new Error("Customer settings unavailable");
  const hash = await sha(data.password);
  if ((existing?.password_hash ?? connection.password_hash) !== hash) throw new Error("Wrong password");
  if (!existing && create) {
    const { error: insertError } = await db.from("controller_state").insert({ id, config: { customerId: owner.customerId }, password_hash: hash });
    if (insertError) throw new Error("Could not create customer settings");
    const created = await db.from("controller_state").select("config, password_hash, updated_at, connection_token").eq("id", id).single();
    if (created.error) throw new Error("Customer settings unavailable");
    existing = created.data;
  }
  return { db, owner, id, existing, connection };
}

export function simulatorReceiver(address: string) {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.hostname !== "metatraderrr.lovable.app" || url.pathname !== "/api/public/remote-config") return null;
    return url.toString();
  } catch { return null; }
}

/** Uses only the server-verified Customer ID; callers cannot supply a different account. */
export async function deliverConfig(
  config: Record<string, unknown>,
  verifiedCustomerId: string,
  scopeId: string,
  scopeToken: string,
  connection: Connection,
  remoteKey: string,
  fetcher: typeof fetch = fetch,
): Promise<"sent" | "failed" | "off"> {
  const target = simulatorReceiver(connection.push_url);
  if (!target) return connection.push_url ? "failed" : "off";
  const customerId = normalizeCustomerId(verifiedCustomerId);
  const key = remoteKey || connection.push_key;
  if (!customerId || !key) return "failed";
  try {
    const response = await fetcher(target, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "X-Customer-ID": customerId,
        "X-Controller-Scope": scopeId,
        "X-Controller-Token": scopeToken,
      },
      body: JSON.stringify({ ...config, customerId, scopeId, isolationVersion: 1 }),
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "sent" : "failed";
  } catch { return "failed"; }
}

export const checkPassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try { await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? ""); return { ok: true }; }
    catch { return { ok: false }; }
  });

export const loadRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "", true);
      return { ok: true, config: JSON.stringify(s.existing?.config ?? {}), pushUrl: s.connection.push_url, hasPushKey: Boolean(process.env["REMOTE_CONTROL_KEY"] || s.connection.push_key) };
    } catch { return { ok: false, config: null, pushUrl: "", hasPushKey: false }; }
  });

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ config: z.string().max(800_000) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      if (!s.existing) return { ok: false };
      const parsed: unknown = JSON.parse(data.config);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false };
      const scoped = { ...(parsed as Record<string, unknown>), customerId: s.owner.customerId };
      const { error } = await s.db.from("controller_state").update({ config: scoped, updated_at: new Date().toISOString() }).eq("id", s.id);
      if (error) return { ok: false };
      const delivered = await deliverConfig(scoped, s.owner.customerId, s.id, s.existing.connection_token, s.connection, process.env["REMOTE_CONTROL_KEY"] ?? "");
      return { ok: true, delivered };
    } catch { return { ok: false }; }
  });

export const setPushTarget = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ url: z.string().max(500), key: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      if (!s.existing || data.url !== s.connection.push_url || data.key) return { ok: false, test: "off" as const };
      const config = s.existing.config && typeof s.existing.config === "object" && !Array.isArray(s.existing.config) ? s.existing.config as Record<string, unknown> : {};
      const test = await deliverConfig(config, s.owner.customerId, s.id, s.existing.connection_token, s.connection, process.env["REMOTE_CONTROL_KEY"] ?? "");
      return { ok: true, test };
    } catch { return { ok: false, test: "off" as const }; }
  });

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      if (!s.existing) return { ok: false };
      const { sha } = await import("./license.server");
      const { error } = await s.db.from("controller_state").update({ password_hash: await sha(data.next) }).eq("id", s.id);
      return { ok: !error };
    } catch { return { ok: false }; }
  });
