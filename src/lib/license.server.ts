import { z } from "zod";
import { manageActionSchema, orderLicenseCredentials, TemporaryFailure, type LicenseCredentials } from "./customer-license";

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

const resultSchema = z.object({
  ok: z.boolean(), code: z.string(), message: z.string(),
  customerId: z.string().optional(), tenantId: z.string().optional(), licenseId: z.string().optional(),
  apps: z.array(z.string()).optional(), expiresAt: z.string().nullable().optional(), plan: z.string().optional(),
});
export type CheckResult = z.infer<typeof resultSchema>;

export async function checkLicense(key: string, deviceId: string, appId: string, customerId: string, record = true): Promise<CheckResult> {
  const db = await admin();
  const ordered = orderLicenseCredentials(key, customerId);
  const { data, error } = await db.rpc("activate_customer_license", {
    p_key: ordered.key, p_device_id: deviceId, p_app_id: appId, p_customer_id: ordered.customerId, p_record: record,
  });
  if (error) throw new TemporaryFailure("License verification unavailable");
  return resultSchema.parse(data);
}

export async function authorizeCustomer(credentials: LicenseCredentials) {
  const result = await checkLicense(credentials.key, credentials.deviceId, APP_ID, credentials.customerId, false);
  if (!result.ok || !result.tenantId || !result.licenseId || !result.customerId) throw new Error(result.message);
  return { tenantId: result.tenantId, licenseId: result.licenseId, customerId: result.customerId };
}

export async function verifyManager(identifier: string) {
  const db = await admin();
  const { data } = await db.from("license_settings").select("manager_hash").eq("id", "default").single();
  return !!data && data.manager_hash === await sha(identifier);
}

export type ManageAction = z.infer<typeof manageActionSchema>;

export async function manage(identifier: string, input: unknown) {
  if (!(await verifyManager(identifier))) return { ok: false as const, error: "Wrong identifier" };
  const parsed = manageActionSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid license management request" };
  const a = parsed.data;
  const db: Db = await admin();
  switch (a.op) {
    case "create": {
      let tenantId: string;
      if (a.customerId) {
        const { data: customer } = await db.from("license_customers").select("id").eq("customer_id", a.customerId).maybeSingle();
        if (!customer) return { ok: false as const, error: "Customer ID not found. Leave blank to issue a new ID." };
        tenantId = customer.id;
      } else {
        const { data: customer, error } = await db.from("license_customers").insert({ customer_id: `CUS-${crypto.randomUUID().replaceAll("-", "").toUpperCase()}` }).select("id").single();
        if (error || !customer) return { ok: false as const, error: "Could not issue Customer ID" };
        tenantId = customer.id;
      }
      const { error } = await db.from("licenses").insert({
        license_key: newKey(), app_id: a.appId, tenant_id: tenantId, label: a.label, plan: a.plan, expires_at: expiryFor(a.plan, a.days), max_devices: a.devices ?? 1,
      });
      if (error) return { ok: false as const, error: error.message };
      break;
    }
    case "assignCustomer": {
      const { data: customer } = await db.from("license_customers").select("id").eq("customer_id", a.customerId).maybeSingle();
      if (!customer) return { ok: false as const, error: "Customer ID not found" };
      const { data: license } = await db.from("licenses").select("activated_at").eq("id", a.id).single();
      if (!license || license.activated_at) return { ok: false as const, error: "Only unused licenses can be linked to another customer" };
      const { error } = await db.from("licenses").update({ tenant_id: customer.id }).eq("id", a.id).is("activated_at", null);
      if (error) return { ok: false as const, error: "Could not link license" };
      break;
    }
    case "setStatus": {
      const { error } = await db.from("licenses").update({ status: a.status }).eq("id", a.id);
      if (error) return { ok: false as const, error: "Could not update license status" };
      break;
    }
    case "setPlan": {
      const { error } = await db.from("licenses").update({ plan: a.plan, expires_at: expiryFor(a.plan, a.days) }).eq("id", a.id);
      if (error) return { ok: false as const, error: "Could not update license plan" };
      break;
    }
    case "resetDevice": {
      // Clears every registered device; an entered ID becomes the only one, otherwise the next devices to use the key register.
      const next = a.deviceId?.trim() || null;
      const { error: clearError } = await db.from("license_devices").delete().eq("license_id", a.id);
      if (clearError) return { ok: false as const, error: "Could not change device" };
      if (next) {
        const { error: addError } = await db.from("license_devices").insert({ license_id: a.id, device_id: next });
        if (addError) return { ok: false as const, error: "Could not change device" };
      }
      const { error } = await db.from("licenses").update({ device_id: next }).eq("id", a.id);
      if (error) return { ok: false as const, error: "Could not change device" };
      break;
    }
    case "setMaxDevices": {
      // Raising the limit frees a slot for one more device; lowering it never disconnects devices already registered.
      const { error } = await db.from("licenses").update({ max_devices: a.devices }).eq("id", a.id);
      if (error) return { ok: false as const, error: "Could not change the number of devices" };
      break;
    }
    case "removeDevice": {
      const { error } = await db.from("license_devices").delete().eq("license_id", a.id).eq("device_id", a.deviceId);
      if (error) return { ok: false as const, error: "Could not remove device" };
      const { data: rest } = await db.from("license_devices").select("device_id").eq("license_id", a.id).is("removed_at", null).order("added_at").limit(1);
      await db.from("licenses").update({ device_id: rest?.[0]?.device_id ?? null }).eq("id", a.id);
      break;
    }
    case "delete": {
      const { error } = await db.from("licenses").delete().eq("id", a.id);
      if (error) return { ok: false as const, error: "Could not delete license" };
      break;
    }
    case "changeIdentifier": {
      const { error } = await db.from("license_settings").update({ manager_hash: await sha(a.next) }).eq("id", "default");
      if (error) return { ok: false as const, error: "Could not change identifier" };
      break;
    }
  }
  const { data } = await db.from("licenses").select("*").order("created_at", { ascending: false });
  const { data: customers } = await db.from("license_customers").select("id, customer_id");
  const { data: usages } = await db.from("license_app_usage").select("customer_id, app_id");
  const { data: devices } = await db.from("license_devices").select("license_id, device_id, added_at, last_seen_at, removed_at").order("added_at");
  return {
    ok: true as const,
    licenses: (data ?? []).map((l) => ({
      ...l,
      customer_id: customers?.find((c) => c.id === l.tenant_id)?.customer_id ?? "",
      devices: (devices ?? []).filter((d) => d.license_id === l.id).map((d) => ({ id: d.device_id, addedAt: d.added_at, lastSeenAt: d.last_seen_at, removed: !!d.removed_at })),
      apps: [...new Set(usages?.filter((u) => u.customer_id === l.tenant_id).map((u) => u.app_id) ?? [])],
    })),
  };
}

/** What a customer may see about the license active on their own device. Verified first, like every customer read. */
export async function licenseDetails(credentials: LicenseCredentials) {
  const owner = await authorizeCustomer(credentials);
  const db = await admin();
  const { data, error } = await db.from("licenses").select("label, created_at, plan, expires_at, max_devices").eq("id", owner.licenseId).eq("tenant_id", owner.tenantId).maybeSingle();
  if (error || !data) throw new TemporaryFailure("License details unavailable");
  const { count } = await db.from("license_devices").select("device_id", { count: "exact", head: true }).eq("license_id", owner.licenseId).is("removed_at", null);
  return { label: data.label ?? "", createdAt: data.created_at, plan: data.plan, expiresAt: data.expires_at, maxDevices: data.max_devices, devicesUsed: count ?? 1 };
}

/**
 * A customer giving up their key on this device. A single-device key is revoked; a key shared by several devices
 * only blocks this device, so the customer's other devices keep working. Either way only the license manager can allow it again.
 */
export async function removeLicenseFromDevice(credentials: LicenseCredentials) {
  const owner = await authorizeCustomer(credentials);
  const db = await admin();
  const { data: license, error: readError } = await db.from("licenses").select("max_devices").eq("id", owner.licenseId).eq("tenant_id", owner.tenantId).maybeSingle();
  if (readError || !license) throw new TemporaryFailure("Could not remove the license");
  const { error } = license.max_devices > 1
    ? await db.from("license_devices").update({ removed_at: new Date().toISOString() }).eq("license_id", owner.licenseId).eq("device_id", credentials.deviceId)
    : await db.from("licenses").update({ status: "revoked" }).eq("id", owner.licenseId).eq("tenant_id", owner.tenantId);
  if (error) throw new TemporaryFailure("Could not remove the license");
}
