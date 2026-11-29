import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { customerRequestSchema, resolveCustomerScope, type ControllerRow } from "./customer-scope.server";
import { configSubmissionSchema, isStaleSubmission, MT5_RECEIVER, mt5StateSchema, nextRevision } from "./mt5-contract";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function deliver(row: ControllerRow, settings: Record<string, unknown>): Promise<"sent" | "failed"> {
  try {
    const { receiverCredentials, receiverRequest } = await import("./mt5.server");
    const target = receiverCredentials(row);
    if (!target) return "failed";
    // Controller-only appearance stays in the customer row; MT5 receives its own simTheme.
    const { ctrlTheme, ...payload } = settings;
    void ctrlTheme;
    const response = await receiverRequest(target, payload);
    if (!response.ok) return "failed";
    const ack = await response.json() as { ok?: unknown };
    return ack.ok === true ? "sent" : "failed";
  } catch { return "failed"; }
}

export const checkPassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try { await resolveCustomerScope(data); return { ok: true as const }; }
    catch { return { ok: false as const }; }
  });

export const loadRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { row } = await resolveCustomerScope(data, true);
      return {
        ok: true as const,
        config: JSON.stringify(row.config ?? {}),
        pushUrl: MT5_RECEIVER,
        hasPushKey: Boolean(process.env["METATRADER_LINK_KEY"]),
        backendKey: Boolean(process.env["METATRADER_LINK_KEY"]),
        error: "",
      };
    } catch (error) {
      return { ok: false as const, config: null, pushUrl: "", hasPushKey: false, backendKey: false, error: message(error, "Check your password and license") };
    }
  });

export const pushRemoteConfig = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.extend({ config: z.string().max(800_000) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { db, owner, row } = await resolveCustomerScope(data);
      const raw: unknown = JSON.parse(data.config);
      const parsed = configSubmissionSchema.safeParse(raw);
      if (!parsed.success) return { ok: false as const, delivered: "failed" as const, error: "Invalid settings" };
      const previous = record(row.config);
      if (isStaleSubmission(previous, parsed.data.updatedAt)) {
        return { ok: false as const, delivered: "failed" as const, error: "A newer settings revision is already saved", stale: true };
      }
      const normalized = { ...parsed.data, version: nextRevision(previous, parsed.data.version) };
      const next = { ...previous, ...normalized, customerId: owner.customerId } as Json;
      const { data: saved, error } = await db.from("controller_state")
        .update({ config: next, updated_at: new Date().toISOString() })
        .eq("id", row.id).eq("tenant_id", owner.tenantId).eq("updated_at", row.updated_at).select("id");
      if (error || !saved?.length) return { ok: false as const, delivered: "failed" as const, error: "Settings changed elsewhere; refresh and retry", stale: true };
      const delivered = await deliver(row, normalized);
      return { ok: delivered === "sent", delivered, error: delivered === "sent" ? "" : "MT5 did not acknowledge this revision" };
    } catch (error) {
      return { ok: false as const, delivered: "failed" as const, error: message(error, "Could not save customer settings") };
    }
  });

export const readMT5State = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { row } = await resolveCustomerScope(data);
      const { receiverCredentials, receiverRequest } = await import("./mt5.server");
      const target = receiverCredentials(row);
      if (!target) return { ok: false as const, error: "MT5 account pairing is unavailable" };
      const response = await receiverRequest(target);
      if (!response.ok) {
        return { ok: false as const, error: response.status === 401 ? "MT5 refused the connection key" : response.status === 403 ? "MT5 does not recognise this customer pairing" : "MT5 unavailable" };
      }
      const state = mt5StateSchema.safeParse(await response.json());
      if (!state.success) return { ok: false as const, error: "MT5 returned an unsupported account format" };
      return { ok: true as const, state: state.data };
    } catch (error) { return { ok: false as const, error: message(error, "Connection lost — reconnecting") }; }
  });

export const setPushTarget = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.extend({ url: z.string().max(500) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      if (data.url !== MT5_RECEIVER) return { ok: false as const, test: "off" as const, error: "Use the fixed MT5 receiver; connection keys are backend-managed" };
      const { row } = await resolveCustomerScope(data);
      const { receiverCredentials, receiverRequest } = await import("./mt5.server");
      const target = receiverCredentials(row);
      if (!target) return { ok: false as const, test: "failed" as const, error: "MT5 account pairing is unavailable" };
      // Testing a connection is always a read, never a replay of a saved Start command.
      const response = await receiverRequest(target);
      const valid = response.ok && mt5StateSchema.safeParse(await response.json()).success;
      return { ok: true as const, test: valid ? "sent" as const : "failed" as const };
    } catch (error) { return { ok: false as const, test: "failed" as const, error: message(error, "Connection unavailable") }; }
  });

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.extend({ next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { db, owner, row } = await resolveCustomerScope(data);
      const { sha } = await import("./license.server");
      const { error } = await db.from("controller_state").update({ password_hash: await sha(data.next) }).eq("id", row.id).eq("tenant_id", owner.tenantId);
      return { ok: !error };
    } catch { return { ok: false as const }; }
  });
