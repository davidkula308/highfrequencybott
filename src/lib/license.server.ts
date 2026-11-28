import { useSession } from "@tanstack/react-start/server";
import { z } from "zod";
import { licenseCredentialsSchema, type LicenseCredentials } from "./customer-license";

export const LICENSE_HUB_URL = "https://exnessbroker.lovable.app/api/public/licenses";
export const LICENSE_MANAGER_URL = "https://exnessbroker.lovable.app/licenses";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

export type HubResult = {
  ok: boolean;
  message: string;
  customerId: string;
  apps: string[];
  plan: string;
  expiresAt: string | null;
  subject?: string;
};

const hubResponseSchema = z.looseObject({
  ok: z.boolean(),
  message: z.string().max(2000).optional(),
  customerId: z.string().max(100).optional(),
  customer_id: z.string().max(100).optional(),
  apps: z.unknown().optional(),
  appUsage: z.unknown().optional(),
  usage: z.unknown().optional(),
  plan: z.string().max(100).optional(),
  expiresAt: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  subject: z.string().trim().min(1).max(200).optional(),
});

function appNames(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry === "string") return [entry];
      if (!entry || typeof entry !== "object") return [];
      const item = entry as Record<string, unknown>;
      return [item["app"], item["appId"], item["app_id"], item["id"], item["name"]]
        .find((candidate): candidate is string => typeof candidate === "string") ?? [];
    });
  }
  if (value && typeof value === "object") {
    return Object.entries(value).filter(([, used]) => used === true).map(([app]) => app);
  }
  return [];
}

function failed(message: string): HubResult {
  return { ok: false, message, customerId: "", apps: [], plan: "", expiresAt: null };
}

/** Server-to-server activation/check. The hub key is supplied by the handler, never browser code. */
export async function verifyHubLicense(
  credentials: LicenseCredentials,
  action: "activate" | "check",
  hubKey: string,
  fetcher: typeof fetch = fetch,
): Promise<HubResult> {
  if (!hubKey) return failed("License verification is not configured");
  try {
    const response = await fetcher(LICENSE_HUB_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${hubKey}` },
      body: JSON.stringify({ action, key: credentials.key, customerId: credentials.customerId, device: credentials.deviceId, app: "remote" }),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    const raw: unknown = await response.json().catch(() => null);
    const parsed = hubResponseSchema.safeParse(raw);
    if (!parsed.success) return failed(response.ok ? "License service returned an invalid response" : "License access denied");
    const data = parsed.data;
    const message = data.message ?? (data.ok ? "License verified" : "License access denied");
    if (!response.ok || !data.ok) return failed(message);
    const customerId = (data.customerId ?? data.customer_id ?? "").trim();
    if (!customerId || customerId !== credentials.customerId) return failed("Customer ID does not match this license");
    return {
      ok: true,
      message,
      customerId,
      apps: [...new Set([...appNames(data.apps), ...appNames(data.appUsage), ...appNames(data.usage)])],
      plan: data.plan ?? "",
      expiresAt: data.expiresAt ?? data.expires_at ?? null,
      ...(data.subject ? { subject: data.subject } : {}),
    };
  } catch {
    return failed("License verification is unavailable. Please try again.");
  }
}

function sessionConfig(secret: string) {
  if (!secret) throw new Error("License sessions are not configured");
  return {
    password: secret,
    name: "hfcb_customer_session",
    maxAge: SESSION_SECONDS,
    cookie: { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" },
  };
}

export async function activateCustomer(credentials: LicenseCredentials, hubKey: string, sessionSecret: string) {
  const result = await verifyHubLicense(credentials, "activate", hubKey);
  if (!result.ok) return result;
  const session = await useSession<LicenseCredentials>(sessionConfig(sessionSecret));
  await session.update(credentials);
  return result;
}

export function assertInstallationSession(data: unknown, deviceId: string): LicenseCredentials {
  const parsed = licenseCredentialsSchema.safeParse(data);
  if (!parsed.success) throw new Error("Activate your license and Customer ID first");
  if (parsed.data.deviceId !== deviceId) throw new Error("This activation belongs to a different installation");
  return parsed.data;
}

/** Revalidates status, expiry, Customer ID and device with Exness on every protected action. */
export async function authorizeCustomer(deviceId: string, hubKey: string, sessionSecret: string) {
  const session = await useSession<LicenseCredentials>(sessionConfig(sessionSecret));
  const credentials = assertInstallationSession(session.data, deviceId);
  const result = await verifyHubLicense(credentials, "check", hubKey);
  if (!result.ok) throw new Error(result.message);
  return { credentials, customerId: result.customerId, result };
}

export async function restoreCustomer(deviceId: string, hubKey: string, sessionSecret: string) {
  const authorized = await authorizeCustomer(deviceId, hubKey, sessionSecret);
  return authorized.result;
}

export async function clearCustomerSession(sessionSecret: string) {
  const session = await useSession<LicenseCredentials>(sessionConfig(sessionSecret));
  await session.clear();
}

export async function sha(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
