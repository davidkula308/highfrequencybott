import { controllerScope, type ControllerCredentials } from "./controller-isolation";
import { sha } from "./license.server";
import { tenantAllowed } from "./tenant-guard";

export async function authorizeController(credentials: ControllerCredentials, password: string, create = false) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: license, error: licenseError } = await db.from("licenses").select("id, app_id, status, device_id, expires_at").eq("license_key", credentials.licenseKey.trim().toUpperCase()).maybeSingle();
  if (licenseError) throw new Error("License verification unavailable");
  const scopeId = controllerScope(license, credentials.deviceId);
  if (!scopeId || !license) return null;
  const { resolveTenant } = await import("./tenant.server");
  const tenant = await resolveTenant(credentials.licenseKey.trim().toUpperCase(), credentials.deviceId);
  if (!tenant || (tenant.licenseId && tenant.licenseId !== license.id)) return null;
  const tenantId = tenant.tenantId;
  let { data: row, error } = await db.from("controller_state").select("*").eq("id", scopeId).maybeSingle();
  if (error) throw new Error("Private account unavailable");
  const hash = await sha(password);
  if (!row && create) {
    // The old record supplies only the initial lock password, never another user's data or connection.
    const { data: legacy, error: legacyError } = await db.from("controller_state").select("password_hash").eq("id", "default").maybeSingle();
    if (legacyError) throw new Error("Password verification unavailable");
    if (!legacy || legacy.password_hash !== hash) return null;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = [...bytes].map((n) => n.toString(16).padStart(2, "0")).join("");
    const { error: createError } = await db.from("controller_state").upsert({ id: scopeId, tenant_id: tenantId, license_id: license.id, config: {}, password_hash: hash, connection_token: token }, { onConflict: "id", ignoreDuplicates: true });
    if (createError) throw new Error("Could not create private account");
    ({ data: row, error } = await db.from("controller_state").select("*").eq("id", scopeId).maybeSingle());
    if (error) throw new Error("Private account unavailable");
  }
  if (!row || row.password_hash !== hash) return null;
  const decision = tenantAllowed(row.tenant_id, tenantId);
  if (decision === "deny") return null;
  if (decision === "claim") {
    await db.from("controller_state").update({ tenant_id: tenantId, license_id: license.id }).eq("id", scopeId).is("tenant_id", null);
    await db.from("licenses").update({ tenant_id: tenantId }).eq("id", license.id);
  }
  return { db, scopeId, row, tenantId };
}

export async function readPrivateFeed(scopeId: string, token: string) {
  if (!/^license:[0-9a-f-]{36}$/.test(scopeId) || !/^[0-9a-f]{64}$/.test(token)) return null;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: row } = await db.from("controller_state").select("config, updated_at").eq("id", scopeId).eq("connection_token", token).maybeSingle();
  if (!row) return null;
  const { data: license } = await db.from("licenses").select("id, app_id, status, device_id, expires_at").eq("id", scopeId.slice(8)).maybeSingle();
  if (!license || controllerScope(license, license.device_id ?? "") !== scopeId) return null;
  return { config: row.config, updatedAt: row.updated_at };
}