import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, ClipboardPaste, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activateLicense } from "@/lib/license.functions";
import { hardwareDeviceId } from "@/lib/device-id";
import { customerId, customerLicense } from "@/lib/customer-id";
import { CONNECTED_APPS } from "@/lib/customer-license";
import { LicenseManager } from "./LicenseManager";

export function LicenseGate({ children }: { children: ReactNode }) {
  const fn = useServerFn(activateLicense);
  const [state, setState] = useState<"checking" | "locked" | "linked" | "ok">("checking");
  const [key, setKey] = useState("");
  const [cid, setCid] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  const [mgr, setMgr] = useState(false);

  async function check(k: string, id: string, d: string, restore = false) {
    setBusy(true); setMsg("");
    try {
      const r = await fn({ data: { key: k, customerId: id, deviceId: d } });
      if (r.ok) {
        customerLicense.save(k, r.customerId, d);
        setCid(r.customerId); setApps(r.apps);
        setState(restore ? "ok" : "linked");
      } else { setMsg(r.message); setState("locked"); }
    } catch { setMsg("Could not reach the license server. Check your internet."); setState("locked"); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    hardwareDeviceId().then((d) => {
      setDev(d);
      const saved = customerLicense.get();
      setKey(saved.key); setCid(customerId.get());
      if (saved.key && saved.customerId) void check(saved.key, saved.customerId, d, true);
      else setState("locked");
    }).catch(() => { setMsg("Could not identify this device. Please try again."); setState("locked"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "ok") return <>{children}</>;
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      {mgr && <LicenseManager onClose={() => setMgr(false)} />}
      <form className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center"
        onSubmit={(e) => { e.preventDefault(); if (key.trim() && cid.trim() && dev) void check(key.trim().toUpperCase(), cid.trim(), dev); }}>
        <KeyRound className="mx-auto h-10 w-10 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Device Activation Required</h1>
          <p className="mt-2 text-sm text-muted-foreground">High Frequency Bot</p>
        </div>
        {state === "checking" ? <div className="text-muted-foreground">Checking license…</div> : state === "linked" ? <>
          <div className="break-all font-mono text-primary">{cid}</div>
          <h2 className="text-lg font-semibold">{apps.length === 1 ? "Used in this app alone" : "Your linked apps"}</h2>
          <ul className="divide-y divide-border text-left text-sm">
            {CONNECTED_APPS.map((app) => <li key={app.id} className="flex items-center justify-between gap-3 py-3">
              <span>{app.name}</span><span className={apps.includes(app.id) ? "text-success" : "text-muted-foreground"}>{apps.includes(app.id) ? "Used" : "Not used yet"}</span>
            </li>)}
          </ul>
          {apps.length < 4 && <p className="text-sm text-muted-foreground">Use this same Customer ID in the apps you haven’t activated yet.</p>}
          <Button type="button" className="w-full" onClick={() => setState("ok")}>Open Account</Button>
        </> : <>
          <p className="text-sm text-muted-foreground">Enter the license key and Customer ID supplied by admin.</p>
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background p-3 text-left">
            <div className="min-w-0"><div className="text-xs font-semibold text-muted-foreground">Device ID</div><div className="break-all font-mono font-bold text-primary">{dev || "Unavailable"}</div></div>
            <Button type="button" size="icon" variant="outline" title="Copy Device ID" aria-label="Copy Device ID" disabled={!dev} onClick={async () => { try { await navigator.clipboard.writeText(dev); toast.success("Device ID copied"); } catch { toast.error("Copy not allowed"); } }}><Copy /></Button>
          </div>
          <label className="block text-left text-sm font-medium" htmlFor="activation-license">License Key</label>
          <div className="flex gap-2">
            <input id="activation-license" className="field min-w-0 font-mono uppercase" placeholder="XXXX-XXXX-XXXX-XXXX" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required />
            <Button type="button" size="icon" variant="outline" title="Paste License Key" aria-label="Paste License Key" onClick={async () => { try { setKey((await navigator.clipboard.readText()).trim()); } catch { toast.error("Paste not allowed"); } }}><ClipboardPaste /></Button>
          </div>
          <label className="block text-left text-sm font-medium" htmlFor="activation-customer">Customer ID</label>
          <input id="activation-customer" className="field font-mono" placeholder="Admin-issued Customer ID" maxLength={100} value={cid} onChange={(e) => setCid(e.target.value)} autoComplete="off" required />
          {msg && <div role="alert" className="text-sm text-destructive">{msg}</div>}
          <Button type="submit" className="w-full" disabled={busy || !dev || !key.trim() || !cid.trim()}>{busy ? "Checking…" : "Continue"}</Button>
          <Button type="button" variant="link" className="text-xs text-muted-foreground" onClick={() => setMgr(true)}>Admin</Button>
        </>}
      </form>
    </main>
  );
}
