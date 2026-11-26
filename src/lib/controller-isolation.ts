export type ControllerCredentials = { licenseKey: string; deviceId: string };
export type LicenseIdentity = { id: string; app_id: string; status: string; device_id: string | null; expires_at: string | null };

/** Device IDs alone are not identities: identical phones may have the same fingerprint. */
export function controllerScope(license: LicenseIdentity | null, deviceId: string, now = Date.now()): string | null {
  if (!license || license.app_id !== "hfcb" || license.status !== "active" || !license.device_id || license.device_id !== deviceId) return null;
  if (license.expires_at && new Date(license.expires_at).getTime() <= now) return null;
  return `license:${license.id}`;
}

export function privateStorageKey(scope: string, kind: "config" | "history" | "password") {
  if (!scope.startsWith("license:") || scope.length <= 8) throw new Error("Activate your license first");
  return `hfcb.private.v1.${scope}.${kind}`;
}

export function confirmsIsolation(body: unknown, scopeId: string): boolean {
  if (!body || typeof body !== "object") return false;
  const value = body as Record<string, unknown>;
  return value["ok"] === true && value["isolationVersion"] === 1 && value["scopeId"] === scopeId;
}

export function receiverUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    // Never send credentials to arbitrary/internal addresses or follow redirects.
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/api/public/remote-config") return null;
    if (!url.hostname.endsWith(".lovable.app") && !url.hostname.endsWith(".vercel.app")) return null;
    return url;
  } catch { return null; }
}