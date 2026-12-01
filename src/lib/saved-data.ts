import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";

/** How long a device keeps the last loaded data for an instant reopen. */
export const SAVED_DATA_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const SAVED_DATA_KEY = "hfcb.saved-data";
const LAST_CUSTOMER = "hfcb.last-customer";
/** Admin, license-manager and secret data never reach the device's saved copy. */
const NEVER_SAVED = /admin|manager|secret|token|password/i;

let client: QueryClient | null = null;
let ready: Promise<void> = Promise.resolve();

/** The browser's one query client, restored from this device's saved copy. Server rendering never calls this. */
export function savedDataClient(): QueryClient {
  if (client) return client;
  // gcTime must outlive maxAge; timers cannot count 30 days, so loaded data simply stays until maxAge drops it.
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const [, restored] = persistQueryClient({
    queryClient: client,
    persister: createSyncStoragePersister({ storage: window.localStorage, key: SAVED_DATA_KEY }),
    maxAge: SAVED_DATA_MAX_AGE_MS,
    dehydrateOptions: {
      shouldDehydrateMutation: () => false,
      shouldDehydrateQuery: (query) => query.state.status === "success" && !NEVER_SAVED.test(String(query.queryKey[0] ?? "")),
    },
  });
  ready = restored.catch(() => undefined);
  return client;
}

/** Resolves once the saved copy is back in memory (a few microtasks; no network). */
export function whenSavedDataReady(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  savedDataClient();
  return ready;
}

export function readSaved<T>(key: QueryKey): T | undefined {
  return typeof window === "undefined" ? undefined : savedDataClient().getQueryData<T>(key);
}
export function writeSaved<T>(key: QueryKey, data: T) {
  if (typeof window !== "undefined") savedDataClient().setQueryData(key, data);
}
export function dropSaved(key: QueryKey) {
  if (typeof window !== "undefined") savedDataClient().removeQueries({ queryKey: key });
}
export function clearSavedData() {
  if (typeof window !== "undefined") savedDataClient().clear();
}

/** Saved customer data is cleared only when a different customer signs in on this device, never on a reopen. */
export function rememberCustomer(id: string) {
  if (typeof window === "undefined" || !id) return;
  const last = localStorage.getItem(LAST_CUSTOMER);
  if (last && last !== id) clearSavedData();
  if (last !== id) localStorage.setItem(LAST_CUSTOMER, id);
}

export const savedKeys = {
  setup: (customer: string) => ["customer-setup", customer] as const,
  mt5: (customer: string) => ["mt5-state", customer] as const,
};
export type SavedSetup = { hasPairing: boolean };
