import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { licenseCredentialsSchema } from "./customer-license";

const customerRequest = licenseCredentialsSchema.extend({ password: z.string().min(1).max(100) });

/** Authorization always derives the tenant from the license, never a supplied row ID. */
async function scope(data: z.infer<typeof customerRequest>, create = false) {
  const { authorizeCustomer, sha } = await import("./license.server");
  const owner = await authorizeCustomer(data);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: connection, error: connectionError } = await db.from("controller_state").select("password_hash, push_url, push_key").eq("id", "default").single();
  if (connectionError || !connection) throw new Error("Connection settings unavailable");
  const id = `customer:${owner.tenantId}`;
  const { data: existing, error } = await db.from("controller_state").select("config, password_hash, updated_at").eq("id", id).eq("tenant_id", owner.tenantId).maybeSingle();
  if (error) throw new Error("Customer settings unavailable");
  const hash = await sha(data.password);
  if ((existing?.password_hash ?? connection.password_hash) !== hash) throw new Error("Wrong password");
  if (!existing && create) {
    const { error: insertError } = await db.from("controller_state").upsert({ id, tenant_id: owner.tenantId, license_id: owner.licenseId, config: {}, password_hash: hash }, { onConflict: "id", ignoreDuplicates: true });
    if (insertError) throw new Error("Could not create customer settings");
  }
  return { db, owner, id, existing, connection };
}
import { confirmsIsolation, receiverUrl } from "./controller-isolation";
import { normalizeCustomerId } from "./customer-id";

const access = z.object({ password: z.string().min(1).max(100), licenseKey: z.string().min(4).max(64), deviceId: z.string().min(8).max(100) });
const customer = { customerId: z.string().max(100).optional() };

export const checkPassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.parse(d))
  .handler(async ({ data }) => {
    try { await scope(data); return { ok: true }; } catch { return { ok: false }; }
  });

export const loadRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.parse(d))
  .handler(async ({ data }) => {
    try {
      const s = await scope(data, true);
      return { ok: true, config: JSON.stringify(s.existing?.config ?? {}), pushUrl: s.connection.push_url, hasPushKey: Boolean(process.env["REMOTE_CONTROL_KEY"] || s.connection.push_key) };
    } catch { return { ok: false, config: null, pushUrl: "", hasPushKey: false }; }
  });

async function deliver(config: unknown, customerId: string, connection: { push_url: string; push_key: string }): Promise<"sent" | "failed" | "off"> {
  if (!connection.push_url) return "off";
  const key = process.env["REMOTE_CONTROL_KEY"] || connection.push_key;
  if (!key) return "failed";
  .inputValidator((d) => access.parse(d))
  .handler(async ({ data }) => {
    const { authorizeController } = await import("./controller-access.server");
    const authorized = await authorizeController(data, data.password, true);
    if (!authorized) return { ok: false as const, config: null, pushUrl: "", hasPushKey: false, scopeId: "", connectionToken: "" };
    const { row, scopeId } = authorized;
    return { ok: true as const, config: JSON.stringify(row.config), pushUrl: row.push_url, hasPushKey: !!row.push_key, scopeId, connectionToken: row.connection_token };
  });

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => access.extend({ config: z.string().max(800_000), ...customer }).parse(d))
  .handler(async ({ data }) => {
    const { authorizeController } = await import("./controller-access.server");
    const authorized = await authorizeController(data, data.password);
    if (!authorized) return { ok: false };
    let parsed: unknown;
    try { parsed = JSON.parse(data.config); } catch { return { ok: false }; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false };
    const { db, scopeId, row } = authorized;
    const { error } = await db.from("controller_state").update({ config: parsed as never, updated_at: new Date().toISOString() }).eq("id", scopeId);
    if (error) return { ok: false };
    const delivered = await deliver(parsed, scopeId, row.push_url, row.push_key, row.connection_token, data.customerId);
    return { ok: true, delivered };
  });

/** Never send settings to a legacy receiver that could broadcast them to all users. */
async function deliver(config: unknown, scopeId: string, address: string, savedKey: string, token: string, rawCustomerId: string | undefined): Promise<"sent" | "failed" | "off" | "private_required" | "customer_required"> {
  if (!address) return "off";
  // Without a customer ID the simulator cannot tell which account to change, so nothing is sent.
  const customerId = normalizeCustomerId(rawCustomerId);
  if (!customerId) return "customer_required";
  const target = receiverUrl(address);
  if (!target || !token) return "failed";
  // The project-wide credential may only go to its intended published trading app.
  const key = target.hostname === "metatraderrr.lovable.app" ? process.env["REMOTE_CONTROL_KEY"] || savedKey : savedKey;
  if (!key) return "failed";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "X-Controller-Scope": scopeId, "X-Controller-Token": token, "X-Customer-Id": customerId };
  try {
    const r = await fetch(connection.push_url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Customer-Id": customerId, Authorization: `Bearer ${key}` },
      body: JSON.stringify(config),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error("Trading app rejected customer update", r.status);
    return r.ok ? "sent" : "failed";
  } catch { return "failed"; }
}

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ config: z.string().max(800_000) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const s = await scope(data);
      if (!s.existing) return { ok: false };
      const parsed: unknown = JSON.parse(data.config);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false };
      const { error } = await s.db.from("controller_state").update({ config: parsed as never, updated_at: new Date().toISOString() }).eq("id", s.id).eq("tenant_id", s.owner.tenantId);
      if (error) return { ok: false };
      return { ok: true, delivered: await deliver(parsed, s.owner.customerId, s.connection) };
    } catch { return { ok: false }; }
  });

/** Customer clients may test only the trusted administrator-configured receiver.
 * Arbitrary targets must never receive the shared server secret. */
export const setPushTarget = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ url: z.string().max(500), key: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data }) => {
    try {
      const s = await scope(data);
      if (data.url !== s.connection.push_url || data.key) return { ok: false, test: "off" as const };
      return { ok: true, test: await deliver(s.existing?.config ?? {}, s.owner.customerId, s.connection) };
    } catch { return { ok: false, test: "off" as const }; }
  .inputValidator((d) => access.extend({ url: z.string().max(500), key: z.string().max(200).optional(), ...customer }).parse(d))
  .handler(async ({ data }) => {
    const { authorizeController } = await import("./controller-access.server");
    const authorized = await authorizeController(data, data.password);
    if (!authorized || (data.url && !receiverUrl(data.url))) return { ok: false, test: "off" as const };
    const { db, scopeId, row } = authorized;
    const patch: { push_url: string; push_key?: string } = { push_url: data.url };
    if (data.key !== undefined && data.key !== "") patch.push_key = data.key;
    const { error } = await db.from("controller_state").update(patch).eq("id", scopeId);
    if (error) return { ok: false, test: "off" as const };
    return { ok: true, test: await deliver(row.config, scopeId, data.url, patch.push_key ?? row.push_key, row.connection_token, data.customerId) };
  });

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const s = await scope(data);
      const { sha } = await import("./license.server");
      if (!s.existing) return { ok: false };
      const { error } = await s.db.from("controller_state").update({ password_hash: await sha(data.next) }).eq("id", s.id).eq("tenant_id", s.owner.tenantId);
      return { ok: !error };
    } catch { return { ok: false }; }
  });
