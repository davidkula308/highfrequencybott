/** Decides whether a stored private account may be used by the verified tenant. Never falls back to a global account. */
export function tenantAllowed(rowTenant: string | null | undefined, verifiedTenant: string | null | undefined): "ok" | "claim" | "deny" {
  if (!verifiedTenant) return "deny";
  if (!rowTenant) return "claim"; // existing private account, first verified owner keeps its data
  return rowTenant === verifiedTenant ? "ok" : "deny";
}
export function tenantHeaders(tenantId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new Error("Missing customer identity");
  return { "X-Ecosystem-Tenant": tenantId };
}
