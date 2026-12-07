import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { customerRequestSchema, resolveCustomerScope, type ControllerRow } from "./customer-scope.server";
import { TemporaryFailure } from "./customer-license";
import { accountEditMismatch, classifyMT5Failure, configSubmissionSchema, DELIVERY_RETRY_WAITS_MS, isRetryableDelivery, isStaleSubmission, MT5_BUSY_MESSAGE, MT5_RECEIVER, mt5StateSchema, nextRevision } from "./mt5-contract";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function mt5Failure(response: Response, body: unknown) {
  return classifyMT5Failure(response.status, body).error;
}

const pairingResponseSchema = z.object({
  token: z.string().min(16).max(256),
  accountId: z.string().max(100).optional(),
});

/** Sends one settings revision to MT5, trying again while MT5 is busy or silent so one slow answer never fails a command. */
async function deliver(row: ControllerRow, settings: Record<string, unknown>) {
  const failed = (error: string, temporary = false) => ({ delivered: "failed" as const, temporary, error });
  let send: () => Promise<Response>;
  try {
    const { receiverCredentials, receiverRequest } = await import("./mt5.server");
    const target = receiverCredentials(row);
    if (!target) return failed("MT5 account pairing is unavailable");
    // Controller-only appearance stays in the customer row; MT5 receives its own simTheme.
    const { ctrlTheme, ...payload } = settings;
    void ctrlTheme;
    send = () => receiverRequest(target, payload);
  } catch { return failed(MT5_BUSY_MESSAGE, true); }
  for (let attempt = 0; attempt <= DELIVERY_RETRY_WAITS_MS.length; attempt++) {
    const wait = DELIVERY_RETRY_WAITS_MS[attempt - 1];
    if (wait !== undefined) await new Promise((done) => setTimeout(done, wait));
    try {
      const response = await send();
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (isRetryableDelivery(response.status)) continue;
        return failed(mt5Failure(response, body));
      }
      const snapshot = mt5StateSchema.safeParse(body);
      if (!snapshot.success) return failed("MT5 did not return an acknowledged account reading");
      const mismatch = accountEditMismatch(settings, snapshot.data);
      if (mismatch) return failed(`MT5 did not apply the requested ${mismatch === "charge" ? "withdrawal total" : mismatch === "historyDeposit" ? "deposit total" : "balance"}. Refresh the account and retry.`);
      return { delivered: "sent" as const, temporary: false, error: "" };
    } catch { /* timed out or unreachable: try again */ }
  }
  return failed(MT5_BUSY_MESSAGE, true);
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
      const { row, owner } = await resolveCustomerScope(data, true, false);
      const { rememberCustomerSetup } = await import("./customer-setup.server");
      // Renewed on every open so saved access never runs out while the device stays in use.
      try { await rememberCustomerSetup({ ...owner, deviceId: data.deviceId, passwordHash: row.password_hash }, process.env["CUSTOMER_SETUP_SESSION_SECRET"] || ""); }
      catch { /* A verified customer still gets in; only the saved access is skipped this time. */ }
      return {
        ok: true as const,
        temporary: false,
        config: JSON.stringify(row.config ?? {}),
        pushUrl: MT5_RECEIVER,
        hasPushKey: Boolean(process.env["METATRADER_LINK_KEY"]),
        backendKey: Boolean(process.env["METATRADER_LINK_KEY"]),
        hasPairing: Boolean(row.connection_token),
        error: "",
      };
    } catch (error) {
      return { ok: false as const, config: null, pushUrl: "", hasPushKey: false, backendKey: false, hasPairing: false, temporary: error instanceof TemporaryFailure, error: message(error, "Check your password and license") };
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
        return { ok: false as const, delivered: "failed" as const, error: "A newer settings revision is already saved. Tap again to send.", stale: true, savedAt: String(previous["updatedAt"]) };
      }
      const normalized = { ...parsed.data, version: nextRevision(previous, parsed.data.version) };
      const next = { ...previous, ...normalized, customerId: owner.customerId } as NonNullable<Json>;
      const { data: saved, error } = await db.from("controller_state")
        .update({ config: next, updated_at: new Date().toISOString() })
        .eq("id", row.id).eq("tenant_id", owner.tenantId).eq("updated_at", row.updated_at).select("id");
      if (error || !saved?.length) return { ok: false as const, delivered: "failed" as const, error: "Settings changed elsewhere; refresh and retry", stale: true };
      const delivery = await deliver(row, normalized);
      return { ok: delivery.delivered === "sent", ...delivery };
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
      if (!target) return { ok: false as const, linkLost: !row.connection_token, error: "MT5 account pairing is unavailable" };
      const response = await receiverRequest(target);
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) return { ok: false as const, ...classifyMT5Failure(response.status, body) };
      const state = mt5StateSchema.safeParse(body);
      if (!state.success) return { ok: false as const, linkLost: false, error: "MT5 returned an unsupported account format" };
      // When this customer's settings were last saved, so another device on the same customer can mirror them.
      const savedAt = record(row.config)["updatedAt"];
      return { ok: true as const, state: state.data, savedAt: typeof savedAt === "string" ? savedAt : "" };
    } catch (error) {
      // Never-paired customers need a link code; everything else thrown here is retried with the saved link kept.
      const text = message(error, "Reconnecting to MT5…");
      return { ok: false as const, linkLost: text.startsWith("MT5 account pairing is missing"), error: text };
    }
  });

export const pairMT5Customer = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.extend({ code: z.string().trim().min(6).max(64) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { db, owner, row } = await resolveCustomerScope(data, true, false);
      const { pairingRequest, receiverCredentials, receiverRequest } = await import("./mt5.server");
      const response = await pairingRequest(data.code);
      if (!response) return { ok: false as const, error: "The backend MT5 connection key is not configured" };
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = response.status === 404
          ? "MT5 customer pairing is unavailable. Restore the MT5 pairing route and publish it."
          : [400, 403, 410].includes(response.status)
            ? "That MT5 link code is invalid, expired or already used. Generate a new Remote code."
            : mt5Failure(response, body);
        return { ok: false as const, error };
      }
      const pairing = pairingResponseSchema.safeParse(body);
      if (!pairing.success) return { ok: false as const, error: "MT5 returned an unsupported pairing response" };
      const target = receiverCredentials({ ...row, connection_token: pairing.data.token });
      if (!target) return { ok: false as const, error: "MT5 account pairing is unavailable" };
      // The new link replaces the saved one only if MT5 does not refuse it; a busy MT5 is retried by the regular readings.
      try {
        const check = await receiverRequest(target);
        const checkBody: unknown = await check.json().catch(() => null);
        if (!check.ok) {
          const failure = classifyMT5Failure(check.status, checkBody);
          if (failure.linkLost) return { ok: false as const, error: row.connection_token ? "MT5 refused that new link code, so the saved link was kept." : failure.error };
        }
      } catch { /* MT5 issued this link a moment ago; it is saved and the readings retry */ }
      const { data: saved, error } = await db.from("controller_state")
        .update({ connection_token: pairing.data.token })
        .eq("id", row.id).eq("tenant_id", owner.tenantId).select("id");
      if (error || !saved?.length) return { ok: false as const, error: "Could not save this customer's MT5 pairing" };
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, error: message(error, "Could not pair this customer with MT5") };
    }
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
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) return { ok: false as const, test: "failed" as const, error: mt5Failure(response, body) };
      const valid = mt5StateSchema.safeParse(body).success;
      return valid
        ? { ok: true as const, test: "sent" as const }
        : { ok: false as const, test: "failed" as const, error: "MT5 returned an unsupported account format" };
    } catch (error) { return { ok: false as const, test: "failed" as const, error: message(error, "Connection unavailable") }; }
  });

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d) => customerRequestSchema.extend({ next: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      const { db, owner, row } = await resolveCustomerScope(data);
      const { sha } = await import("./license.server");
      const passwordHash = await sha(data.next);
      const { error } = await db.from("controller_state").update({ password_hash: passwordHash }).eq("id", row.id).eq("tenant_id", owner.tenantId);
      if (!error) {
        const { rememberCustomerSetup } = await import("./customer-setup.server");
        await rememberCustomerSetup({ ...owner, deviceId: data.deviceId, passwordHash }, process.env["CUSTOMER_SETUP_SESSION_SECRET"] || "");
      }
      return { ok: !error };
    } catch { return { ok: false as const }; }
  });

// Only clears this browser's customer session; it grants no access and never touches manager authorization.
export const lockCustomerSetup = createServerFn({ method: "POST" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  const { forgetCustomerSetup } = await import("./customer-setup.server");
  await forgetCustomerSetup(process.env["CUSTOMER_SETUP_SESSION_SECRET"] || "");
  return { ok: true as const };
});
