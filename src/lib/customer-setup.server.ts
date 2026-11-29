import { clearSession, getSession, updateSession } from "@tanstack/react-start/server";

export type SetupBinding = {
  customerId: string;
  tenantId: string;
  licenseId: string;
  deviceId: string;
  passwordHash: string;
};

function sessionConfig(secret: string) {
  if (secret.length < 32) throw new Error("Saved customer access is unavailable");
  return {
    name: "hfcb-customer-setup",
    password: secret,
    maxAge: 60 * 60 * 24 * 365,
    cookie: { httpOnly: true, secure: process.env["NODE_ENV"] !== "development", sameSite: "strict" as const, path: "/" },
  };
}

/** A saved customer session never replaces live license verification. */
export function setupMatches(saved: Partial<SetupBinding>, current: SetupBinding) {
  return saved.customerId === current.customerId && saved.tenantId === current.tenantId &&
    saved.licenseId === current.licenseId && saved.deviceId === current.deviceId &&
    saved.passwordHash === current.passwordHash;
}

export async function hasRememberedSetup(binding: SetupBinding, secret: string) {
  if (!secret) return false;
  try {
    const session = await getSession<SetupBinding>(sessionConfig(secret));
    return setupMatches(session.data, binding);
  } catch { return false; }
}

export async function rememberCustomerSetup(binding: SetupBinding, secret: string) {
  await updateSession<SetupBinding>(sessionConfig(secret), binding);
}

export async function forgetCustomerSetup(secret: string) {
  await clearSession(sessionConfig(secret));
}