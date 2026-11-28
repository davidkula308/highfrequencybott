import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { setPushTarget } from "@/lib/sync.functions";
import { clearLicenseSession, restoreLicense } from "@/lib/license.functions";
import { customerId, purgeLegacyLicenseCredentials } from "@/lib/customer-id";
import { installationDeviceId } from "@/lib/device-id";
import { CONNECTED_APPS } from "@/lib/customer-license";
import { sessionPassword, useSyncStatus, syncStatus, reportConnection, hydrateConfig, type Config } from "@/lib/controller-store";
import { Button } from "@/components/ui/button";
import { LICENSE_MANAGER_URL } from "@/lib/license-manager-link";

export const SIMULATOR_PROMPT = `Connect this app to Exness’s central licensing and Customer ID system. Use the same server-held LICENSE_HUB_LINK_KEY saved in Exness; never expose it to browser code. Central endpoint: POST https://exnessbroker.lovable.app/api/public/licenses with Authorization: Bearer <LICENSE_HUB_LINK_KEY>. Use action:"activate" once, then action:"check" on later requests, with key, customerId, device (persistent installation UUID), and this app's assigned app identifier. Require key and Customer ID together, show returned usage messages, and fail closed on invalid, mismatched, suspended, revoked, expired or unavailable verification. License management: https://exnessbroker.lovable.app/licenses.

SECURITY: Store license credentials only in an encrypted, device-bound server session. Derive Customer ID from that verified session on every account read, setting change and trading command. Never accept a browser-supplied Customer ID as authorization and never fall back to shared/global account state. Keep each customer's balances, positions, history, settings and commands isolated.

MetaTrader is published at https://metatradder.lovable.app. Use the same server-only METATRADER_LINK_KEY through secure secret forms in all four apps; never rotate the existing secrets. For a registered main owner, first POST /api/public/owner-link with reviewed:true, the central subject and registered deviceId; persist the returned tenantId and reject conflicting mappings. Owner requests require X-Customer-ID: OWNER-MAIN, X-Account-ID: 00000000-0000-4000-8000-000000000001, and X-Ecosystem-Tenant: the verified tenantId. Never promote an ordinary customer to the owner account. Preserve central customer/device verification and customer scope on ordinary customer requests. GET /api/public/remote-config reads authoritative account state; POST writes only changed controls, never cached balance/equity/profit/funding totals. Send {} only for a connection test.

MT5 is the only source of truth for balance, equity, profit, positions and history. The remote sends commands, not locally calculated balances. Handle accountCommand/accountCommandAmount/accountCommandNote/accountCommandNonce for deposit, withdrawal and reset commands, and return or expose authoritative account updates for the same verified Customer ID. Apply botRunning, closeAllNonce and growthTarget only to that customer's engine. Do not execute real trading commands in tests. Test two customers and prove A cannot read or change B. Publish after verification.`;

export function SimulatorLink({ initialUrl, hasKey }: { initialUrl: string; hasKey: boolean }) {
  const [cid, setCid] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [usageLoaded, setUsageLoaded] = useState(false);
  const testFn = useServerFn(setPushTarget);
  const restoreFn = useServerFn(restoreLicense);
  const clearFn = useServerFn(clearLicenseSession);
  useSyncStatus();

  async function refresh() {
    setChecking(true);
    try {
      const r = await restoreFn({ data: { deviceId: installationDeviceId() } });
      if (!r.ok) { toast.error(r.message); return; }
      customerId.set(r.customerId);
      setCid(r.customerId); setApps(r.apps); setMessage(r.message); setUsageLoaded(true);
    } catch { toast.error("Could not check linked apps"); }
    finally { setChecking(false); }
  }
  useEffect(() => { setCid(customerId.get()); void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function changeActivation() {
    if (!confirm("Return to activation to enter another admin-issued license and Customer ID?")) return;
    await clearFn();
    customerId.clear(); purgeLegacyLicenseCredentials(); sessionPassword.set(""); window.location.reload();
  }

  const delivered = syncStatus.delivered;
  return (
    <section className="panel">
      <h2 className="text-2xl font-bold">Connection</h2>
      {syncStatus.error && <p role="alert" className="mt-3 break-words text-sm text-destructive">{syncStatus.error}</p>}
      {syncStatus.lastReadAt && <p className="mt-2 text-sm text-muted-foreground">Last account update: {new Date(syncStatus.lastReadAt).toLocaleTimeString()}</p>}
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${delivered === "sent" ? "bg-success" : delivered === "failed" ? "bg-destructive" : "bg-muted-foreground"}`} />
        <span>{delivered === "sent" ? "Connected to MetaTrader" : delivered === "failed" ? "Connection failed" : "Not connected yet"}</span>
      </div>
      <label className="mb-2 mt-4 block font-medium text-muted-foreground" htmlFor="customer-id">Verified Customer ID</label>
      <input id="customer-id" className="field font-mono" value={cid} readOnly />
      <Button className="mt-2" variant="outline" onClick={changeActivation}>Change Activation</Button>
      <div className="mt-4 flex items-center justify-between gap-2"><h3 className="font-bold">Linked apps</h3><Button variant="outline" disabled={checking} onClick={refresh}>{checking ? "Checking…" : "Refresh"}</Button></div>
      {message && <p className="mt-2 text-sm text-muted-foreground">{message}</p>}
      {usageLoaded && <ul className="mt-2 divide-y divide-border text-sm">{CONNECTED_APPS.map((app) => <li key={app.id} className="flex justify-between gap-3 py-2"><span>{app.name}</span><span className={apps.includes(app.id) ? "text-success" : "text-muted-foreground"}>{apps.includes(app.id) ? "Used" : "Not used yet"}</span></li>)}</ul>}
      {usageLoaded && apps.length < CONNECTED_APPS.length && <p className="mt-2 text-sm text-muted-foreground">Use this same Customer ID in your remaining apps.</p>}
      <label className="mb-2 mt-4 block font-medium text-muted-foreground" htmlFor="receiver-address">Production receiver address</label>
      <input id="receiver-address" className="field" value={initialUrl} readOnly />
      <div className="mt-2 text-sm text-muted-foreground">MetaTrader link key: {hasKey ? "Saved securely" : "Not configured"}</div>
      <Button className="mt-3 w-full" disabled={saving || !initialUrl} onClick={async () => {
        setSaving(true);
        try {
          const r = await testFn({ data: { deviceId: installationDeviceId(), password: sessionPassword.get(), url: initialUrl } });
          reportConnection(r.error);
          if (!r.ok) { toast.error(r.error); return; }
          if (r.config) hydrateConfig(JSON.parse(r.config) as Partial<Config>);
          if (r.test === "sent") toast.success("Connected — settings received");
          else toast.error("Connection refused. Admin must check the receiver.");
        } catch { reportConnection("Could not reach MetaTrader"); toast.error("Could not reach the trading app"); }
        finally { setSaving(false); }
      }}>{saving ? "Testing…" : "Test Connection"}</Button>
      <a href={LICENSE_MANAGER_URL} target="_blank" rel="noreferrer" className="btn-dark mt-3 flex w-full items-center justify-center gap-2 py-3">License Management in Exness <ExternalLink className="h-4 w-4" /></a>
      <Button variant="outline" className="mt-3 w-full" onClick={async () => { try { await navigator.clipboard.writeText(SIMULATOR_PROMPT); toast.success("Setup message copied"); } catch { toast.error("Copy failed"); } }}>Copy setup message</Button>
    </section>
  );
}
