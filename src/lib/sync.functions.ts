import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { customerRowId, deviceSchema } from "./customer-license";
import { normalizeCustomerId } from "./customer-id";
import { METATRADER_BASE_URL, OWNER_CUSTOMER_ID, ownerIdentitySchema, ownerMappingSchema, remoteSettingsSchema } from "./metatrader-contract";

const customerRequest = deviceSchema.extend({ password: z.string().min(1).max(100) });
type CustomerRequest = z.infer<typeof customerRequest>;
type Connection = { push_url: string; push_key: string; connection_token: string };

async function scope(data: CustomerRequest, hubKey: string, sessionSecret: string, create = false) {
  const { authorizeCustomer, sha } = await import("./license.server");
  const owner = await authorizeCustomer(data.deviceId, hubKey, sessionSecret);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: connection, error: connectionError } = await db.from("controller_state").select("password_hash, push_url, push_key, connection_token, config").eq("id", "default").single();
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

function connectionError(error: unknown) {
  return error instanceof Error ? error.message : "Could not reach MetaTrader";
}

async function remoteScope(s: Awaited<ReturnType<typeof scope>>, linkKey: string) {
  const base = { customerId: s.owner.customerId, scopeId: s.id, scopeToken: s.existing?.connection_token ?? "" };
  if (base.customerId !== OWNER_CUSTOMER_ID) return base;
  const config = s.existing?.config && typeof s.existing.config === "object" && !Array.isArray(s.existing.config) ? s.existing.config as Record<string, unknown> : {};
  const shared = s.connection.config && typeof s.connection.config === "object" && !Array.isArray(s.connection.config) ? s.connection.config as Record<string, unknown> : {};
  const identity = ownerIdentitySchema.safeParse(s.owner.result.subject ? { subject: s.owner.result.subject, deviceId: s.owner.credentials.deviceId } : shared["metatraderOwnerIdentity"]);
  if (!identity.success) throw new Error("The registered central owner subject and installation ID are not configured");
  if (identity.data.deviceId !== s.owner.credentials.deviceId) throw new Error("This installation is not the registered main owner");
  const mapping = ownerMappingSchema.safeParse(config["metatraderOwnerLink"]);
  if (mapping.success) {
    if (mapping.data.subject !== identity.data.subject || mapping.data.deviceId !== identity.data.deviceId) throw new Error("Owner mapping conflicts with the registered installation");
    return { ...base, tenantId: mapping.data.tenantId };
  }
  const { linkOwner } = await import("./metatrader.server");
  const linked = await linkOwner(identity.data, linkKey);
  const { error } = await s.db.from("controller_state").update({ config: { ...config, metatraderOwnerLink: linked } }).eq("id", s.id);
  if (error) throw new Error("Could not save the verified MetaTrader owner mapping");
  if (s.existing) s.existing.config = { ...config, metatraderOwnerLink: linked };
  return { ...base, tenantId: linked.tenantId };
}

async function saveSnapshot(s: Awaited<ReturnType<typeof scope>>, snapshot: Record<string, unknown>) {
  const config = s.existing?.config && typeof s.existing.config === "object" && !Array.isArray(s.existing.config) ? s.existing.config as Record<string, unknown> : {};
  const safeConfig = JSON.parse(JSON.stringify({ ...remoteSettingsSchema.parse(snapshot), customerId: s.owner.customerId, ...(config["metatraderOwnerLink"] ? { metatraderOwnerLink: config["metatraderOwnerLink"] } : {}) })) as Json;
  const { error } = await s.db.from("controller_state").update({ config: safeConfig, updated_at: new Date().toISOString() }).eq("id", s.id);
  if (error) throw new Error("Could not save the latest MetaTrader response");
}

export const loadRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const key = process.env["METATRADER_LINK_KEY"] ?? "";
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "", true);
      try {
        const target = await remoteScope(s, key);
        const { readAccount } = await import("./metatrader.server");
        const snapshot = await readAccount(target, key);
        await saveSnapshot(s, snapshot);
        return { ok: true, config: JSON.stringify(snapshot), pushUrl: `${METATRADER_BASE_URL}/api/public/remote-config`, hasPushKey: Boolean(key), error: "" };
      } catch (error) {
        return { ok: true, config: null, pushUrl: `${METATRADER_BASE_URL}/api/public/remote-config`, hasPushKey: Boolean(key), error: connectionError(error) };
      }
    } catch { return { ok: false, config: null, pushUrl: "", hasPushKey: false, error: "Check your controller password and license" }; }
  });

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ config: z.string().max(800_000) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      if (!s.existing) throw new Error("Customer settings unavailable");
      const { remoteSettingsSchema } = await import("./metatrader-contract");
      const patch = remoteSettingsSchema.parse(JSON.parse(data.config));
      const key = process.env["METATRADER_LINK_KEY"] ?? "";
      const target = await remoteScope(s, key);
      const { remoteRequest, readAccount } = await import("./metatrader.server");
      await remoteRequest(target, key, patch);
      const snapshot = await readAccount(target, key);
      await saveSnapshot(s, snapshot);
      return { ok: true, delivered: "sent" as const, config: JSON.stringify(snapshot), error: "" };
    } catch (error) { return { ok: false, delivered: "failed" as const, config: null, error: connectionError(error) }; }
  });

export const setPushTarget = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequest.extend({ url: z.string().max(500) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const s = await scope(data, process.env["LICENSE_HUB_LINK_KEY"] ?? "", process.env["LICENSE_SESSION_SECRET"] ?? "");
      if (data.url !== `${METATRADER_BASE_URL}/api/public/remote-config`) throw new Error("Untrusted receiver address");
      const key = process.env["METATRADER_LINK_KEY"] ?? "";
      const target = await remoteScope(s, key);
      const { remoteRequest, readAccount } = await import("./metatrader.server");
      await remoteRequest(target, key, {});
      const snapshot = await readAccount(target, key);
      await saveSnapshot(s, snapshot);
      return { ok: true, test: "sent" as const, config: JSON.stringify(snapshot), error: "" };
    } catch (error) { return { ok: false, test: "failed" as const, config: null, error: connectionError(error) }; }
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
