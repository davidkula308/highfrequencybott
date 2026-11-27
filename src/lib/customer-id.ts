import { useEffect, useState } from "react";

const STORAGE_KEY = "hfcb.customerId";
const VALID = /^[A-Za-z0-9._:@-]{1,100}$/;

/** Returns a header-safe customer ID, or null when the value cannot be sent as X-Customer-Id. */
export function normalizeCustomerId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return VALID.test(trimmed) ? trimmed : null;
}

const listeners = new Set<() => void>();

export function getCustomerId(): string {
  if (typeof localStorage === "undefined") return "";
  return normalizeCustomerId(localStorage.getItem(STORAGE_KEY)) ?? "";
}

export function saveCustomerId(value: string): string | null {
  const id = normalizeCustomerId(value);
  if (!id) return null;
  localStorage.setItem(STORAGE_KEY, id);
  listeners.forEach((l) => l());
  return id;
}

export function useCustomerId() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const l = () => setId(getCustomerId());
    l();
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return id;
}
