import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, ClipboardPaste, KeyRound, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activateLicense, restoreLicense } from "@/lib/license.functions";
import { installationDeviceId } from "@/lib/device-id";
import { customerId, purgeLegacyLicenseCredentials } from "@/lib/customer-id";
import { CONNECTED_APPS } from "@/lib/customer-license";
import { LICENSE_MANAGER_URL } from "@/lib/license-manager-link";

export function LicenseGate({ children }: { children: ReactNode }) {
  const activate = useServerFn(activateLicense);
  const restore = useServerFn(restoreLicense);
  const [state, setState] = useState<"checking" | "locked" | "linked" | "ok">("checking");
  const [key, setKey] = useState("");
  const [cid, setCid] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [usageMessage, setUsageMessage] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");

  useEffect(() => {
    purgeLegacyLicenseCredentials();
    try {
      const deviceId = installationDeviceId();
      setDev(deviceId);
      const previousCustomer = customerId.get();
      void restore({ data: { deviceId } }).then((r) => {
        if (r.ok) {
          customerId.set(r.customerId);
          setCid(r.customerId); setApps(r.apps); setUsageMessage(r.message); setState("ok");
        } else {
          if (previousCustomer) setMsg(r.message);
          customerId.clear(); setState("locked");
        }
      }).catch(() => { setMsg("License verification is unavailable. Please try again."); setState("locked"); });
    } catch { setMsg("Could not identify this installation. Please try again."); setState("locked"); }
  }, [restore]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!dev || !key.trim() || !cid.trim()) return;
    setBusy(true); setMsg("");
    try {
      const r = await activate({ data: { key: key.trim(), customerId: cid.trim(), deviceId: dev } });
      if (!r.ok) { setMsg(r.message); setState("locked"); return; }
      customerId.set(r.customerId);
      setCid(r.customerId); setApps(r.apps); setUsageMessage(r.message); setKey(""); setState("linked");
    } catch { setMsg("License verification is unavailable. Please try again."); setState("locked"); }
    finally { setBusy(false); }
  }

  if (state === "ok") return <>{children}</>;
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      <form className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center" onSubmit={submit}>
        <KeyRound className="mx-auto h-10 w-10 text-primary" />
        <div><h1 className="text-xl font-bold">Device Activation Required</h1><p className="mt-2 text-sm text-muted-foreground">High Frequency Bot</p></div>
        {state === "checking" ? <div className="text-muted-foreground">Checking license…</div> : state === "linked" ? <>
          <div className="break-all font-mono text-primary">{cid}</div>
          {usageMessage && <p className="text-sm text-muted-foreground">{usageMessage}</p>}
          <h2 className="text-lg font-semibold">{apps.length <= 1 ? "Used in this app alone" : "Your linked apps"}</h2>
          <ul className="divide-y divide-border text-left text-sm">
            {CONNECTED_APPS.map((app) => <li key={app.id} className="flex items-center justify-between gap-3 py-3"><span>{app.name}</span><span className={apps.includes(app.id) ? "text-success" : "text-muted-foreground"}>{apps.includes(app.id) ? "Used" : "Not used yet"}</span></li>)}
          </ul>
          {apps.length < CONNECTED_APPS.length && <p className="text-sm text-muted-foreground">Use this same Customer ID in the apps you haven’t activated yet.</p>}
          <Button type="button" className="w-full" onClick={() => setState("ok")}>Open Account</Button>
        </> : <>
          <p className="text-sm text-muted-foreground">Enter the license key and admin-issued Customer ID together.</p>
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background p-3 text-left">
            <div className="min-w-0"><div className="text-xs font-semibold text-muted-foreground">Installation ID</div><div className="break-all font-mono text-xs font-bold text-primary">{dev || "Unavailable"}</div></div>
            <Button type="button" size="icon" variant="outline" title="Copy Installation ID" aria-label="Copy Installation ID" disabled={!dev} onClick={async () => { try { await navigator.clipboard.writeText(dev); toast.success("Installation ID copied"); } catch { toast.error("Copy not allowed"); } }}><Copy /></Button>
          </div>
          <label className="block text-left text-sm font-medium" htmlFor="activation-license">License Key</label>
          <div className="flex gap-2"><input id="activation-license" type="password" className="field min-w-0 font-mono" placeholder="License key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required /><Button type="button" size="icon" variant="outline" title="Paste License Key" aria-label="Paste License Key" onClick={async () => { try { setKey((await navigator.clipboard.readText()).trim()); } catch { toast.error("Paste not allowed"); } }}><ClipboardPaste /></Button></div>
          <label className="block text-left text-sm font-medium" htmlFor="activation-customer">Customer ID</label>
          <input id="activation-customer" className="field font-mono" placeholder="Admin-issued Customer ID" maxLength={100} value={cid} onChange={(e) => setCid(e.target.value)} autoComplete="off" required />
          {msg && <div role="alert" className="text-sm text-destructive">{msg}</div>}
          <Button type="submit" className="w-full" disabled={busy || !dev || !key.trim() || !cid.trim()}>{busy ? "Checking…" : "Continue"}</Button>
        </>}
        <a href={LICENSE_MANAGER_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline">License management <ExternalLink className="h-3 w-3" /></a>
      </form>
    </main>
  );
}
