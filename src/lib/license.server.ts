export const APP_ID = "hfcb";
type Db = Awaited<ReturnType<typeof admin>>;
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
export async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export function newKey() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(16));
  const s = [...r].map((x) => a[x % a.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}
export function expiryFor(plan: string, days?: number): string | null {
  if (plan === "lifetime") return null;
  const d = plan === "30days" ? 30 : Math.max(1, Math.floor(days ?? 1));
  return new Date(Date.now() + d * 86400000).toISOString();
}

export type CheckResult = { ok: boolean; code: "ok" | "not_found" | "revoked" | "suspended" | "expired" | "wrong_device" | "wrong_app"; message: string; expiresAt?: string | null; plan?: string; scopeId?: string };

export async function checkLicense(key: string, deviceId: string, appId: string): Promise<CheckResult> {
  const db = await admin();
  const { data: l } = await db.from("licenses").select("*").eq("license_key", key.trim().toUpperCase()).maybeSingle();
  if (!l) return { ok: false, code: "not_found", message: "License key not found." };
  if (l.app_id !== appId) return { ok: false, code: "wrong_app", message: "This key is for a different app." };
  if (l.status === "revoked") return { ok: false, code: "revoked", message: "This license key has been revoked. Please contact admin." };
  if (l.status === "suspended") return { ok: false, code: "suspended", message: "This license key is suspended. Please contact admin." };
  if (l.expires_at && new Date(l.expires_at).getTime() < Date.now()) return { ok: false, code: "expired", message: "This license key has expired. Please contact admin." };
  if (l.device_id && l.device_id !== deviceId)
    return { ok: false, code: "wrong_device", message: "Device not registered with this key. Please contact admin to change the device ID to your new device, or get a new key." };
  const now = new Date().toISOString();
  await db.from("licenses").update(l.device_id ? { last_seen_at: now } : { device_id: deviceId, activated_at: now, last_seen_at: now }).eq("id", l.id);
  return { ok: true, code: "ok", message: "Licensed", expiresAt: l.expires_at, plan: l.plan, scopeId: `license:${l.id}` };
}

export async function verifyManager(identifier: string) {
  const db = await admin();
  const { data } = await db.from("license_settings").select("manager_hash").eq("id", "default").single();
  return !!data && data.manager_hash === (await sha(identifier));
}

export type ManageAction =
  | { op: "list" }
  | { op: "create"; appId: string; label: string; plan: string; days?: number }
  | { op: "setStatus"; id: string; status: "active" | "suspended" | "revoked" }
  | { op: "setPlan"; id: string; plan: string; days?: number }
  | { op: "resetDevice"; id: string; deviceId?: string }
  | { op: "delete"; id: string }
  | { op: "changeIdentifier"; next: string };

export async function manage(identifier: string, a: ManageAction) {
  if (!(await verifyManager(identifier))) return { ok: false as const, error: "Wrong identifier" };
  const db: Db = await admin();
  switch (a.op) {
    case "create": {
      const { error } = await db.from("licenses").insert({ license_key: newKey(), app_id: a.appId.trim() || APP_ID, label: a.label, plan: a.plan, expires_at: expiryFor(a.plan, a.days) });
      if (error) return { ok: false as const, error: error.message };
      break;
    }
    case "setStatus": await db.from("licenses").update({ status: a.status }).eq("id", a.id); break;
    case "setPlan": await db.from("licenses").update({ plan: a.plan, expires_at: expiryFor(a.plan, a.days) }).eq("id", a.id); break;
    case "resetDevice": await db.from("licenses").update({ device_id: a.deviceId?.trim() || null }).eq("id", a.id); break;
    case "delete": await db.from("licenses").delete().eq("id", a.id); break;
    case "changeIdentifier":
      if (a.next.length < 4) return { ok: false as const, error: "At least 4 characters" };
      await db.from("license_settings").update({ manager_hash: await sha(a.next) }).eq("id", "default"); break;
  }
  const { data } = await db.from("licenses").select("*").order("created_at", { ascending: false });
  return { ok: true as const, licenses: data ?? [] };
}
