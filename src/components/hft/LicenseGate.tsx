import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { activateLicense, redeemHandoff } from "@/lib/license.functions";
import { hardwareDeviceId } from "@/lib/device-id";
import { setControllerIdentity } from "@/lib/controller-store";
import { LicenseManager } from "./LicenseManager";

const KKEY = "hfcb.license.key";

export function LicenseGate({ children }: { children: React.ReactNode }) {
  const fn = useServerFn(activateLicense);
  const redeem = useServerFn(redeemHandoff);
  const [state, setState] = useState<"checking" | "locked" | "ok">("checking");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  const [mgr, setMgr] = useState(false);

  async function check(k: string, d: string) {
    setBusy(true);
    try {
      const r = await fn({ data: { key: k, deviceId: d } });
      if (r.ok && r.scopeId) { setControllerIdentity(k, d, r.scopeId); localStorage.setItem(KKEY, k); setState("ok"); }
      else { setMsg(r.message); setState("locked"); }
    } catch { setMsg("Could not reach the license server. Check your internet."); setState("locked"); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    hardwareDeviceId().then((d) => {
      setDev(d);
      const h = new URLSearchParams(location.hash.slice(1)).get("handoff") || new URLSearchParams(location.search).get("handoff");
      if (h) {
        history.replaceState(null, "", location.pathname);
        redeem({ data: { token: h, deviceId: d } }).then((r) => {
          if (r.ok && "licenseKey" in r && r.scopeId) { setKey(r.licenseKey); localStorage.setItem(KKEY, r.licenseKey); setControllerIdentity(r.licenseKey, d, r.scopeId); setState("ok"); }
          else { setMsg(r.message); setState("locked"); }
        }).catch(() => { setMsg("Could not reach the license server."); setState("locked"); });
        return;
      }
      const k = localStorage.getItem(KKEY);
      if (k) { setKey(k); check(k, d); } else setState("locked");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "ok") return <>{children}</>;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-5">
      {mgr && <LicenseManager onClose={() => setMgr(false)} />}
      <form className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 text-center"
        onSubmit={(e) => { e.preventDefault(); if (key.trim()) check(key.trim().toUpperCase(), dev); }}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary/20 text-3xl">🔑</div>
        <div>
          <div className="text-xl font-bold">Device Activation Required</div>
          <p className="mt-2 text-sm text-muted-foreground">This installation is locked to this hardware device. Send your <b className="text-foreground">Device ID</b> to the administrator to receive your license key.</p>
        </div>
        {state === "checking" ? <div className="text-muted-foreground">Checking license…</div> : <>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-left">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Hardware Device ID</div>
              <div className="break-all font-mono text-lg font-bold tracking-wider text-primary">{dev}</div>
            </div>
            <button type="button" className="chip shrink-0" onClick={() => { navigator.clipboard.writeText(dev); toast.success("Device ID copied"); }}>Copy ID</button>
          </div>
          <div className="flex gap-2">
            <input className="field font-mono uppercase" placeholder="XXXX-XXXX-XXXX-XXXX" value={key} onChange={(e) => setKey(e.target.value)} autoFocus />
            <button type="button" className="chip shrink-0" onClick={async () => { try { setKey((await navigator.clipboard.readText()).trim()); } catch { toast.error("Paste not allowed"); } }}>Paste</button>
          </div>
          {msg && <div className="text-sm text-destructive">{msg}</div>}
          <button className="btn-primary w-full py-3 font-bold" disabled={busy}>{busy ? "Checking…" : "Unlock This Device"}</button>
          <button type="button" className="w-full text-xs text-muted-foreground underline" onClick={() => setMgr(true)}>Admin</button>
        </>}
      </form>
    </div>
  );
}
