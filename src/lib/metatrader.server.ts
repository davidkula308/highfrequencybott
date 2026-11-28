import { METATRADER_BASE_URL, OWNER_ACCOUNT_ID, OWNER_CUSTOMER_ID, ownerMappingSchema, accountSnapshot, remoteSettingsSchema } from "./metatrader-contract";

export type RemoteScope = { customerId: string; scopeId: string; scopeToken: string; tenantId?: string };

async function request(path: string, key: string, init: RequestInit, fetcher: typeof fetch) {
  if (!key) throw new Error("METATRADER_LINK_KEY is not configured");
  let response: Response;
  try { response = await fetcher(`${METATRADER_BASE_URL}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(10000) }); }
  catch { throw new Error("MetaTrader is unreachable"); }
  if (!response.ok) {
    if (response.status === 401) throw new Error("MetaTrader authorization failed (401): check the shared key and account mapping");
    if (response.status === 409) throw new Error("MetaTrader owner mapping conflicts with an existing registration (409)");
    if (response.status === 403) throw new Error("MetaTrader denied this registered customer or installation (403)");
    throw new Error(`MetaTrader request failed (${response.status})`);
  }
  const raw: unknown = await response.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("MetaTrader returned an invalid response");
  if ((raw as Record<string, unknown>)["ok"] === false) throw new Error("MetaTrader did not accept this request");
  return raw as Record<string, unknown>;
}

export async function linkOwner(identity: { subject: string; deviceId: string }, key: string, fetcher: typeof fetch = fetch) {
  const raw = await request("/api/public/owner-link", key, {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reviewed: true, ...identity }),
  }, fetcher);
  const parsed = ownerMappingSchema.safeParse({ ...identity, tenantId: raw["tenantId"] });
  if (!parsed.success) throw new Error("MetaTrader owner-link did not return a tenantId");
  return parsed.data;
}

export async function remoteRequest(scope: RemoteScope, key: string, patch?: Record<string, unknown>, fetcher: typeof fetch = fetch) {
  if (!scope.customerId) throw new Error("A verified Customer ID is required");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "X-Customer-ID": scope.customerId };
  if (scope.customerId === OWNER_CUSTOMER_ID) {
    if (!scope.tenantId) throw new Error("Link the registered owner installation first");
    headers["X-Account-ID"] = OWNER_ACCOUNT_ID;
    headers["X-Ecosystem-Tenant"] = scope.tenantId;
  } else {
    headers["X-Controller-Scope"] = scope.scopeId;
    headers["X-Controller-Token"] = scope.scopeToken;
  }
  if (patch !== undefined) headers["Content-Type"] = "application/json";
  const settings = patch === undefined ? undefined : remoteSettingsSchema.parse(patch);
  const body = settings && Object.keys(settings).length && scope.customerId !== OWNER_CUSTOMER_ID
    ? { ...settings, customerId: scope.customerId, scopeId: scope.scopeId, isolationVersion: 1 }
    : settings;
  return request("/api/public/remote-config", key, {
    method: patch === undefined ? "GET" : "POST", headers,
    ...(patch === undefined ? {} : { body: JSON.stringify(body) }),
  }, fetcher);
}

export async function readAccount(scope: RemoteScope, key: string, fetcher: typeof fetch = fetch) {
  return accountSnapshot(await remoteRequest(scope, key, undefined, fetcher));
}