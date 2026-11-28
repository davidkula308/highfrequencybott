import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { setPushTarget } from "@/lib/sync.functions";
import { activateLicense } from "@/lib/license.functions";
import { customerLicense } from "@/lib/customer-id";
import { CONNECTED_APPS } from "@/lib/customer-license";
import { sessionPassword, useSyncStatus, syncStatus } from "@/lib/controller-store";
import { Button } from "@/components/ui/button";
import { sessionPassword, controllerCredentials, useSyncStatus, syncStatus } from "@/lib/controller-store";
import { getCustomerId, saveCustomerId, useCustomerId } from "@/lib/customer-id";

export const SIMULATOR_PROMPT = `Integrate this app with the central customer/license registry at https://highfrequencybott.lovable.app/api/public/license. Preserve existing data and secrets. Every app must use the Customer ID issued by the administrator with the license; users cannot choose or substitute another ID.

Activation: POST {action:"check",key,customerId,deviceId,appId} with appId "mt5", "binance", "exness", or "hfcb". Require ok:true before granting access. The response includes customerId, apps (verified activation records), plan, expiresAt. Display used/not-yet-used apps and remind the customer to use the same ID. Persist the verified ID and credentials on this device. Reject mismatched IDs. Never claim another app is linked until it has registered successfully. All-app licenses use app_id "all"; per-app keys may share one admin-issued ID. App origins cannot read each other's browser storage, so use this central service.

SECURITY: Every account read/write/trade/deposit/history/tick/admin command must validate the license, expiry, status, device and customer on the server and derive its tenant from that validation. Do not trust a Customer ID header or local storage as authorization. Keep every customer's balances, positions, history, settings and engine state separate; no shared global account fallback or copying legacy global balances. Protect all APIs and database policies. Use an explicit verified mapping to the existing account data.

MetaTrader receiver: POST /api/public/remote-config requires the existing REMOTE_CONTROL_KEY in Authorization: Bearer and X-Customer-Id. Never rotate secrets. Validate the customer is registered, target only that customer's existing account, and reject missing/unknown IDs. The remote controller already validates the license before it sends this header. The read-only fallback https://highfrequencybott.lovable.app/api/public/simulator-config now requires both this same service bearer key and X-Customer-Id; it has no global feed.
Protocol version 1:
- GET and POST /api/public/remote-config must require Authorization: Bearer <REMOTE_CONTROL_KEY>, X-Controller-Scope, X-Controller-Token, and X-Customer-Id. Never expose the transport secret.
- X-Customer-Id names the customer account this remote controls. Apply GET/POST only to that customer's account, and only when it belongs to the verified scope; reject unknown or mismatched customer IDs with 403.
- Verify scope/token server-side by GET https://highfrequencybott.lovable.app/api/public/simulator-config?scopeId=<encoded-scope>, with Authorization: Bearer <X-Controller-Token>. Require 200 plus ok:true, isolationVersion:1 and the exact scopeId. Reject revoked/expired/unpaired credentials and never fallback to global data.
- GET is a read-only capability handshake; return {ok:true,isolationVersion:1,scopeId:<verified-scope>} only after isolation is implemented on every path. No trades/settings may change during GET.
- POST receives settings plus scopeId and isolationVersion:1. Require matching body/header scope, validate the settings, then update only that verified customer's state. Return {ok:true,isolationVersion:1,scopeId:<verified-scope>} only on successful persistence.
- Scope botRunning, closeAllNonce, execMode, outcome, symbol, lot, entryPips, tradesPerWave, cooldownSec, holdSec, startTime, continuity, growthTarget, growthBase, simTheme, logo fields, profile fields, balance, charge, historyDeposit, swap, commission, version and updatedAt. Existing trading/admin paths must use the same private state. Validate owner identity for tick jobs and live subscriptions too.
- Return 401 for missing/invalid credentials; do not use query-string tokens or public global feeds. Support OPTIONS with the required headers where needed, but no public account data.

MetaTrader trading: use the existing engine library; update prices and profit display frequently (100–200ms), stagger entries in milliseconds, close each trade independently after 2000–3000ms, use varied entries/exits and realistic volatile simulated ticks. Apply these same rules to remote, local and admin-started trades. Do not promise actual guaranteed market profits. Test two customers end-to-end: actions for A never change B. Test wrong IDs, expired/revoked licenses and missing service credentials. Publish this app after the integration.`;

export function SimulatorLink({ initialUrl, hasKey }: { initialUrl: string; hasKey: boolean }) {
  const [cid, setCid] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [usageLoaded, setUsageLoaded] = useState(false);
  const fn = useServerFn(setPushTarget);
  const licenseFn = useServerFn(activateLicense);
  const savedCustomerId = useCustomerId() ?? "";
  const [customerDraft, setCustomerDraft] = useState<string | null>(null);
  const customerValue = customerDraft ?? savedCustomerId;
  useSyncStatus();
  async function refresh() {
    setChecking(true);
    try {
      const r = await licenseFn({ data: customerLicense.get() });
      if (!r.ok) { toast.error(r.message); return; }
      setCid(r.customerId); setApps(r.apps); setUsageLoaded(true);
    } catch { toast.error("Could not check linked apps"); } finally { setChecking(false); }
  }
  useEffect(() => { setCid(customerLicense.get().customerId); void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const delivered = syncStatus.delivered;
  return (
    <section className="panel">
      <h2 className="text-2xl font-bold">Connection</h2>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${delivered === "sent" ? "bg-success" : delivered === "failed" ? "bg-destructive" : "bg-muted-foreground"}`} />
        <span>{delivered === "sent" ? "Received the latest settings" : delivered === "failed" ? "Did not accept the last change" : "Not connected yet"}</span>
      </div>
      <label className="mb-2 mt-4 block font-medium text-muted-foreground" htmlFor="customer-id">Customer ID</label>
      <input id="customer-id" className="field font-mono" value={cid} readOnly />
      <Button className="mt-2" variant="outline" onClick={() => { if (confirm("Return to activation to enter another admin-issued license and Customer ID?")) { customerLicense.clear(); window.location.reload(); } }}>Change Activation</Button>
      <div className="mt-4 flex items-center justify-between gap-2"><h3 className="font-bold">Linked apps</h3><Button variant="outline" disabled={checking} onClick={refresh}>{checking ? "Checking…" : "Refresh"}</Button></div>
      {usageLoaded && <ul className="mt-2 divide-y divide-border text-sm">{CONNECTED_APPS.map((app) => <li key={app.id} className="flex justify-between gap-3 py-2"><span>{app.name}</span><span className={apps.includes(app.id) ? "text-success" : "text-muted-foreground"}>{apps.includes(app.id) ? "Used" : "Not used yet"}</span></li>)}</ul>}
      {usageLoaded && apps.length < 4 && <p className="mt-2 text-sm text-muted-foreground">Use this same Customer ID in your remaining apps.</p>}
      <label className="mb-2 mt-4 block font-medium text-muted-foreground" htmlFor="receiver-address">Production receiver address</label>
      <input id="receiver-address" className="field" value={initialUrl} readOnly />
      <div className="mt-2 text-sm text-muted-foreground">Remote control key: {hasKey ? "Saved securely" : "Not configured"}</div>
      <Button className="mt-3 w-full" disabled={saving || !initialUrl} onClick={async () => {
        setSaving(true);
        try {
          const r = await fn({ data: { ...customerLicense.get(), password: sessionPassword.get(), url: initialUrl } });
          if (!r.ok) { toast.error("Could not test connection"); return; }
          syncStatus.delivered = r.test; syncStatus.listeners.forEach((l) => l());
          if (r.test === "sent") toast.success("Connected — settings received");
          else toast.error("Connection refused. Admin must check the receiver.");
        } catch { toast.error("Could not reach the trading app"); } finally { setSaving(false); }
      }}>{saving ? "Testing…" : "Test Connection"}</Button>
      <Button variant="outline" className="mt-3 w-full" onClick={async () => { try { await navigator.clipboard.writeText(SIMULATOR_PROMPT); toast.success("Setup message copied"); } catch { toast.error("Copy failed"); } }}>Copy setup message</Button>
        <span
          className={`h-2.5 w-2.5 rounded-full ${delivered === "sent" ? "bg-success" : delivered === "failed" ? "bg-destructive" : "bg-muted-foreground"}`}
        />
        <span>
          {delivered === "sent"
            ? "Received the latest settings"
            : delivered === "customer_required"
              ? "Add your Customer ID before connecting"
            : delivered === "private_required"
              ? "Trading app needs private pairing before connecting"
            : delivered === "failed"
              ? "Did not accept the last change"
              : "Not connected yet"}
        </span>
      </div>

      <label htmlFor="customer-id" className="mb-2 mt-4 block font-medium text-muted-foreground">Customer ID</label>
      <form
        className="flex min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const id = saveCustomerId(customerValue);
          if (!id) { toast.error("Use 1–100 letters, numbers, or . _ : @ - (no spaces)."); return; }
          setCustomerDraft(null);
          toast.success("Customer ID saved on this device");
        }}
      >
        <input id="customer-id" className="field min-w-0 font-mono text-xs" autoComplete="off" value={customerValue} onChange={(e) => setCustomerDraft(e.target.value)} aria-describedby="customer-id-help" />
        <Button type="submit" variant="outline" className="shrink-0" disabled={customerDraft === null || customerDraft.trim() === savedCustomerId}>Save</Button>
      </form>
      <p id="customer-id-help" className="mt-1 text-xs text-muted-foreground">Sent to the MT5 Simulator with every update so only this customer&apos;s account changes.</p>

      <label htmlFor="private-account-id" className="mb-2 mt-4 block font-medium text-muted-foreground">Private account ID</label>
      <div className="flex min-w-0 gap-2">
        <input id="private-account-id" className="field min-w-0 font-mono text-xs" readOnly value={scopeId} />
        <Button type="button" variant="outline" size="icon" className="shrink-0" title="Copy private account ID" aria-label="Copy private account ID" onClick={() => copy(scopeId, "Private account ID")}><Copy /></Button>
      </div>
      <label htmlFor="private-pairing-key" className="mb-2 mt-4 block font-medium text-muted-foreground">Private pairing key</label>
      <div className="flex min-w-0 gap-2">
        <input id="private-pairing-key" className="field min-w-0 font-mono text-xs" type={showPairing ? "text" : "password"} autoComplete="off" readOnly value={connectionToken} />
        <Button type="button" variant="outline" size="icon" className="shrink-0" title={showPairing ? "Hide pairing key" : "Show pairing key"} aria-label={showPairing ? "Hide pairing key" : "Show pairing key"} onClick={() => setShowPairing(!showPairing)}>{showPairing ? <EyeOff /> : <Eye />}</Button>
        <Button type="button" variant="outline" size="icon" className="shrink-0" title="Copy private pairing key" aria-label="Copy private pairing key" onClick={() => copy(connectionToken, "Private pairing key")}><Copy /></Button>
      </div>

      <label
        className="mb-2 mt-4 block font-medium text-muted-foreground"
        htmlFor="simulator-receiver-url"
      >
        Production receiver address
      </label>
      <input
        id="simulator-receiver-url"
        className="field"
        placeholder="https://your-trading-app.lovable.app/api/public/remote-config"
        value={url}
        onChange={(e) => setUrl(e.target.value.trim())}
      />
      <label
        className="mb-2 mt-4 block font-medium text-muted-foreground"
        htmlFor="simulator-remote-key"
      >
        Remote control key
      </label>
      <input
        id="simulator-remote-key"
        className="field"
        type="password"
        autoComplete="new-password"
        placeholder={
          keySaved ? "•••••••• (saved — type to replace)" : "Paste the key from your trading app"
        }
        value={key}
        onChange={(e) => setKey(e.target.value.trim())}
      />
      <Button
        className="mt-3 w-full"
        disabled={saving}
        onClick={async () => {
          if (url && !url.startsWith("https://")) {
            toast.error("Address must start with https://");
            return;
          }
          setSaving(true);
          try {
            const r = await fn({ data: { ...controllerCredentials(), password: sessionPassword.get(), url, key, customerId: getCustomerId() } });
            if (!r.ok) {
              toast.error("Could not save connection. Use the published Lovable or Vercel receiver address.");
              return;
            }
            if (key) setKeySaved(true);
            setKey("");
            syncStatus.delivered = r.test;
            syncStatus.listeners.forEach((l) => l());
            if (r.test === "sent") toast.success("Connected — settings received");
            else if (r.test === "customer_required") toast.error("Saved, but no settings were sent. Add your Customer ID first.");
            else if (r.test === "private_required") toast.error("Your trading app needs the private pairing update first. No settings were sent.");
            else if (r.test === "failed")
              toast.error("Saved, but it was refused. Check the address and key.");
            else toast("Connection removed");
          } finally {
            setSaving(false);
          }
        }}
      >
        <Save />{saving ? "Testing…" : "Save & Test Connection"}
      </Button>

      <hr className="my-5 border-border" />
      <p className="text-sm text-muted-foreground">
        Paste this verification and setup message into the trading app project&apos;s chat:
      </p>
      <Button
        variant="outline"
        className="mt-2 w-full"
        onClick={() => copy(SIMULATOR_PROMPT, "Setup message")}
      >
        <Copy />Copy setup message
      </Button>
    </section>
  );
}
