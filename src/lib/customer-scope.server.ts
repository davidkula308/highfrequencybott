import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";
import { licenseCredentialsSchema, TemporaryFailure } from "./customer-license";
import { MT5_RECEIVER } from "./mt5-contract";

export const customerRequestSchema = licenseCredentialsSchema.extend({ password: z.string().max(100).default("") });
export type CustomerRequest = z.infer<typeof customerRequestSchema>;
export type ControllerRow = Tables<"controller_state">;

const OWNER_CUSTOMER_ID = "OWNER-MAIN";
const rowColumns = "id, config, password_hash, updated_at, push_url, push_key, connection_token, tenant_id, license_id";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function customerRow(db: Awaited<ReturnType<typeof admin>>, tenantId: string) {
  const { data, error } = await db.from("controller_state").select(rowColumns).eq("tenant_id", tenantId).maybeSingle();
  if (error) throw new TemporaryFailure("Customer settings unavailable");
  return data;
}

/** Resolves a row only after the Customer ID, license and installation pass server verification. */
export async function resolveCustomerScope(data: CustomerRequest, create = false, requirePairing = true) {
  const { authorizeCustomer, sha } = await import("./license.server");
  const owner = await authorizeCustomer(data);
  if (owner.customerId === OWNER_CUSTOMER_ID) {
    throw new Error("The main owner requires its separately verified MT5 owner connection");
  }
  const db = await admin();
  let row = await customerRow(db, owner.tenantId);

  if (!row && create) {
    // The default row supplies only the initial lock password for a new customer.
    // Its config, connection, tokens and account data are never used as a customer fallback.
    const { data: managerLock, error: lockError } = await db.from("controller_state").select("password_hash").eq("id", "default").single();
    if (lockError || !managerLock) throw new TemporaryFailure("Controller lock settings unavailable");
    const { error: insertError } = await db.from("controller_state").insert({
      id: `customer:${owner.tenantId}`,
      tenant_id: owner.tenantId,
      license_id: owner.licenseId,
      config: { customerId: owner.customerId },
      password_hash: managerLock.password_hash,
      push_url: MT5_RECEIVER,
      push_key: "",
      connection_token: "",
    });
    if (insertError) {
      // A concurrent activation may have created the same customer's row.
      row = await customerRow(db, owner.tenantId);
    } else {
      row = await customerRow(db, owner.tenantId);
    }
  }

  if (!row) throw new Error("Customer settings are not paired");
  if (row.id === "default" || row.tenant_id !== owner.tenantId) throw new Error("Customer pairing mismatch");
  if (row.push_url !== MT5_RECEIVER) {
    // The receiver is fixed, so a row holding any other address is repaired in place and keeps its saved link.
    const { error: repairError } = await db.from("controller_state").update({ push_url: MT5_RECEIVER }).eq("id", row.id).eq("tenant_id", owner.tenantId);
    if (repairError) throw new TemporaryFailure("Customer settings unavailable");
    row = { ...row, push_url: MT5_RECEIVER };
  }
  if (requirePairing && !row.connection_token) {
    throw new Error("MT5 account pairing is missing. Pair this customer with a one-time MT5 link code.");
  }
  if (data.password) {
    if (row.password_hash !== await sha(data.password)) throw new Error("Wrong controller password");
  } else {
    const { hasRememberedSetup } = await import("./customer-setup.server");
    const remembered = await hasRememberedSetup({ ...owner, deviceId: data.deviceId, passwordHash: row.password_hash }, process.env["CUSTOMER_SETUP_SESSION_SECRET"] || "");
    if (!remembered) throw new Error("Unlock this customer once to save the setup");
  }
  return { db, owner, row: row as ControllerRow };
}
