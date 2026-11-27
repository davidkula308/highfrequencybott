import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { confirmsIsolation, receiverUrl } from "./controller-isolation";
import { normalizeCustomerId } from "./customer-id";

const access = z.object({ password: z.string().min(1).max(100), licenseKey: z.string().min(4).max(64), deviceId: z.string().min(8).max(100) });
const customer = { customerId: z.string().max(100).optional() };

export const checkPassword = createServerFn({ method: "POST" })
  .inputValidator((d) => access.parse(d))
  .handler(async ({ data }) => {
    const { authorizeController } = await import("./controller-access.server");
    return { ok: !!(await authorizeController(data, data.password)) };
  });

export const loadRemoteConfig = createServerFn({ method: "POST" })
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
    const probe = await fetch(target.href, { method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!probe.ok || !confirmsIsolation(await probe.json(), scopeId)) return "private_required";
    const r = await fetch(target.href, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...(config as object), scopeId, isolationVersion: 1 }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    return r.ok && confirmsIsolation(await r.json(), scopeId) ? "sent" : "failed";
  } catch { return "failed"; }
}

export const setPushTarget = createServerFn({ method: "POST" })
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
  .inputValidator((d) => access.extend({ next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { authorizeController } = await import("./controller-access.server");
    const { sha } = await import("./license.server");
    const authorized = await authorizeController(data, data.password);
    if (!authorized) return { ok: false };
    const { error } = await authorized.db.from("controller_state").update({ password_hash: await sha(data.next) }).eq("id", authorized.scopeId);
    return { ok: !error };
  });
