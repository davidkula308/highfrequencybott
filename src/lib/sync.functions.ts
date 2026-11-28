import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { mt5StateSchema, MT5_RECEIVER } from "./mt5-contract";

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
async function verify(pw: string) {
  const db = await admin();
  const { data, error } = await db.from("controller_state").select("password_hash").eq("id", "default").single();
  if (error && error.code !== "PGRST116") {
    console.error("[controller] password verification query failed", error);
    throw new Error("Password verification is unavailable");
  }
  return !!data && data.password_hash === (await sha(pw));
}

export const checkPassword = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => ({ ok: await verify(data.password) }));

export const loadRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    if (!(await verify(data.password))) return { ok: false as const, config: null, pushUrl: "", hasPushKey: false };
    const db = await admin();
    const { data: row } = await db.from("controller_state").select("config, push_url, push_key").eq("id", "default").single();
    return { ok: true as const, config: JSON.stringify(row?.config ?? {}), pushUrl: row?.push_url ?? "", hasPushKey: !!process.env["REMOTE_CONTROL_KEY"] || !!row?.push_key, backendKey: !!process.env["REMOTE_CONTROL_KEY"] };
  });

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100), config: z.string().max(800_000) }).parse(d))
  .handler(async ({ data }) => {
    if (!(await verify(data.password))) return { ok: false };
    let parsed: unknown;
    try { parsed = JSON.parse(data.config); } catch { return { ok: false }; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false };
    const db = await admin();
    const input = z.object({ version: z.number().int().positive(), updatedAt: z.string().datetime(), botRunning: z.boolean(), lot: z.number().positive(), tradesPerWave: z.number().int().min(1).max(100), holdSec: z.number().min(1), groupIntervalSec: z.number().nonnegative(), profitMin: z.number().nonnegative(), profitMax: z.number().nonnegative() }).passthrough().safeParse(parsed);
    if (!input.success || input.data.profitMax < input.data.profitMin) return { ok: false };
    const { data: row, error: readError } = await db.from("controller_state").select("config, updated_at").eq("id", "default").single();
    if (readError || !row) return { ok: false };
    const previous = row.config && typeof row.config === "object" && !Array.isArray(row.config) ? row.config : {};
    if (typeof previous["version"] === "number" && input.data.version <= previous["version"]) return { ok: false };
    const { data: saved, error } = await db.from("controller_state").update({ config: { ...previous, ...input.data } as never, updated_at: new Date().toISOString() }).eq("id", "default").eq("updated_at", row.updated_at).select("id");
    if (error) { console.error(error); return { ok: false }; }
    if (!saved?.length) return { ok: false };
    const delivered = await deliver(input.data);
    return { ok: true, delivered };
  });

/** Sends the config straight to the simulator's receiver endpoint, if one is set. */
async function deliver(config: unknown): Promise<"sent" | "failed" | "off"> {
  const db = await admin();
  const { data } = await db.from("controller_state").select("push_url, push_key").eq("id", "default").single();
  if (!data?.push_url) return "off";
  try {
    const { receiverCredentials, receiverRequest } = await import("./mt5.server");
    const target = receiverCredentials(data);
    if (!target) return "failed";
    const r = await receiverRequest(target, config);
    if (!r.ok) { console.error("MT5 delivery rejected", r.status); return "failed"; }
    const ack = await r.json() as { ok?: unknown };
    return ack.ok === true ? "sent" : "failed";
  } catch { console.error("MT5 delivery unavailable"); return "failed"; }
}

export const readMT5State = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    if (!(await verify(data.password))) return { ok: false as const, error: "Controller locked" };
    const db = await admin();
    const { data: row } = await db.from("controller_state").select("push_url, push_key").eq("id", "default").single();
    if (!row) return { ok: false as const, error: "Connection unavailable" };
    const { receiverCredentials, receiverRequest } = await import("./mt5.server");
    const target = receiverCredentials(row);
    if (!target) return { ok: false as const, error: "Check the connection address and key" };
    try {
      const response = await receiverRequest(target);
      if (!response.ok) return { ok: false as const, error: response.status === 401 ? "MT5 refused the connection key" : "MT5 unavailable" };
      const state = mt5StateSchema.safeParse(await response.json());
      if (!state.success) return { ok: false as const, error: "MT5 returned an unsupported account format" };
      return { ok: true as const, state: state.data };
    } catch { return { ok: false as const, error: "Connection lost — reconnecting" }; }
  });

export const setPushTarget = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100), url: z.string().max(500), key: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data }) => {
    if (!(await verify(data.password))) return { ok: false, test: "off" as const };
    if (data.url && data.url !== MT5_RECEIVER) return { ok: false, test: "off" as const, error: "Use the MT5 receiver address" };
    if (data.key && process.env["REMOTE_CONTROL_KEY"]) return { ok: false, test: "off" as const, error: "REMOTE_CONTROL_KEY is managed securely in the backend; a saved key cannot override it" };
    const db = await admin();
    const patch: { push_url: string; push_key?: string } = { push_url: data.url };
    if (data.key !== undefined && data.key !== "") patch.push_key = data.key;
    const { error } = await db.from("controller_state").update(patch).eq("id", "default");
    if (error) return { ok: false, test: "off" as const };
    if (!data.url) return { ok: true, test: "off" as const };
    const { data: row } = await db.from("controller_state").select("push_url, push_key").eq("id", "default").single();
    if (!row) return { ok: true, test: "failed" as const };
    const { receiverCredentials, receiverRequest } = await import("./mt5.server");
    const target = receiverCredentials(row);
    if (!target) return { ok: true, test: "failed" as const };
    try {
      const response = await receiverRequest(target);
      const valid = response.ok && mt5StateSchema.safeParse(await response.json()).success;
      return { ok: true, test: valid ? "sent" as const : "failed" as const };
    } catch { return { ok: true, test: "failed" as const }; }
  });

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(1).max(100), next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    if (!(await verify(data.password))) return { ok: false };
    const db = await admin();
    await db.from("controller_state").update({ password_hash: await sha(data.next) }).eq("id", "default");
    return { ok: true };
  });
