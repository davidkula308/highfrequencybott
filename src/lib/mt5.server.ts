import { MT5_RECEIVER } from "./mt5-contract";

export function receiverCredentials(row: { push_url: string; push_key: string }) {
  // A configured backend secret is the sole credential; saved-key replacement is rejected explicitly.
  const key = process.env["REMOTE_CONTROL_KEY"] || row.push_key;
  if (row.push_url !== MT5_RECEIVER || !key) return null;
  return { url: MT5_RECEIVER, key };
}

export async function receiverRequest(target: { url: string; key: string }, config?: unknown) {
  return fetch(target.url, {
    method: config === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${target.key}` },
    ...(config === undefined ? {} : { body: JSON.stringify(config) }),
    redirect: "manual", signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}