import { controllerScope, type ControllerCredentials } from "./controller-isolation";
import { sha } from "./license.server";

export async function authorizeController(credentials: ControllerCredentials, password: string, create = false) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: license, error: licenseError } = await db.from("licenses").select("id, app_id, status, device_id, expires_at").eq("license_key", credentials.licenseKey.trim().toUpperCase()).maybeSingle();
  if (licenseError) throw new Error("License verification unavailable");
  const scopeId = controllerScope(license, credentials.deviceId);
  if (!scopeId) return null;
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
    const { error: createError } = await db.from("controller_state").upsert({ id: scopeId, config: {}, password_hash: hash, connection_token: token }, { onConflict: "id", ignoreDuplicates: true });
    if (createError) throw new Error("Could not create private account");
    ({ data: row, error } = await db.from("controller_state").select("*").eq("id", scopeId).maybeSingle());
    if (error) throw new Error("Private account unavailable");
  }
  if (!row || row.password_hash !== hash) return null;
  return { db, scopeId, row };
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