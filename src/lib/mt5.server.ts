import { MT5_PAIRING, MT5_RECEIVER } from "./mt5-contract";

export type CustomerConnection = { push_url: string; connection_token: string };

export function receiverCredentials(row: CustomerConnection, linkKey = process.env["METATRADER_LINK_KEY"] || "") {
  // Both the shared service credential and this customer's own account token are mandatory.
  if (row.push_url !== MT5_RECEIVER || !linkKey || !row.connection_token) return null;
  return { url: MT5_RECEIVER, key: linkKey, accountToken: row.connection_token };
}

export async function receiverRequest(target: { url: string; key: string; accountToken: string }, config?: unknown) {
  return fetch(target.url, {
    method: config === undefined ? "GET" : "POST",
    headers: {
      ...(config === undefined ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${target.key}`,
      "X-Account-Token": target.accountToken,
    },
    ...(config === undefined ? {} : { body: JSON.stringify(config) }),
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}

/** Redeems a short-lived customer link code; the returned account token stays server-side. */
export async function pairingRequest(code: string, linkKey = process.env["METATRADER_LINK_KEY"] || "") {
  if (!linkKey) return null;
  return fetch(MT5_PAIRING, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${linkKey}` },
    body: JSON.stringify({ target: "remote", code }),
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}
