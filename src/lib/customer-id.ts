const CKEY = "hfcb.customer.id";
const VALID = /^[A-Za-z0-9._:@-]{1,100}$/;

/** Display/cache only. Authorization always uses the encrypted server session. */
export const customerId = {
  get: () => (typeof localStorage === "undefined" ? "" : localStorage.getItem(CKEY) || ""),
  set: (value: string) => {
    const id = normalizeCustomerId(value);
    if (!id) throw new Error("Invalid verified Customer ID");
    localStorage.setItem(CKEY, id);
  },
  clear: () => localStorage.removeItem(CKEY),
};

export function normalizeCustomerId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return VALID.test(trimmed) ? trimmed : null;
}

/** Remove credentials left by older versions; license keys must not remain in browser storage. */
export function purgeLegacyLicenseCredentials() {
  for (const key of ["hfcb.license.key", "hfcb.license.device", "hfcb.customerId"]) localStorage.removeItem(key);
  sessionStorage.removeItem("hfcb.session.pw");
}
