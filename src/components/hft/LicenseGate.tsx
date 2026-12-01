import { createContext, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { activateLicense } from "@/lib/license.functions";
import { hardwareDeviceId } from "@/lib/device-id";
import { customerId, customerLicense } from "@/lib/customer-id";
import { normalizeLicenseKey, orderLicenseCredentials } from "@/lib/customer-license";
import { resetControllerSession } from "@/lib/controller-store";
import { clearSavedData, rememberCustomer, whenSavedDataReady } from "@/lib/saved-data";
import { LicenseManager } from "./LicenseManager";
import { InstallButton } from "./InstallButton";

/** Sends this device back to activation after its key was removed. */
export const LicenseExit = createContext<() => void>(() => {});

export function LicenseGate({ children }: { children: React.ReactNode }) {
  const fn = useServerFn(activateLicense);
  const [state, setState] = useState<"checking" | "locked" | "ok">("checking");
  const [key, setKey] = useState("");
  const [cid, setCid] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  const [mgr, setMgr] = useState(false);

  // `saved` = credentials this device already activated with. Only a real rejection (revoked, suspended,
  // expired, deleted, other device) locks them out; an unreachable license server never does.
  async function check(k: string, id: string, d: string, saved = false) {
    setBusy(true); setMsg("");
    try {
      const r = await fn({ data: { key: k, customerId: id, deviceId: d } });
      if (r.ok && r.customerId) {
        const previous = customerId.get();
        if (previous && previous !== r.customerId) resetControllerSession();
        customerLicense.save(k, r.customerId, d);
        rememberCustomer(r.customerId);
        setCid(r.customerId); setKey(k); setState("ok");
      } else if (saved && r.code === "unavailable") {
        setState("ok");
      } else {
        resetControllerSession();
        setMsg(r.message); setState("locked");
      }
    } catch {
      if (saved) { setState("ok"); return; }
      resetControllerSession();
      setMsg("Could not reach the license server. Check your internet."); setState("locked");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    const saved = customerLicense.get();
    const device = saved.deviceId ? Promise.resolve(saved.deviceId) : hardwareDeviceId();
    Promise.all([device, whenSavedDataReady()]).then(([d]) => {
      setDev(d);
      setKey(saved.key); setCid(saved.customerId);
      // An activated device opens at once on its saved activation (display only); the server check
      // still runs straight away and closes access if the license was expired, revoked or reset.
      if (saved.key && saved.customerId && saved.deviceId) setState("ok");
      if (saved.key && saved.customerId) void check(saved.key, saved.customerId, d, true);
      else setState("locked");
    }).catch(() => { setMsg("Could not identify this device. Please try again."); setState("locked"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Revocation, suspension, expiry and device changes revoke an already-open session too.
  useEffect(() => {
    if (state !== "ok") return;
    const recheck = () => {
      const saved = customerLicense.get();
      if (saved.key && saved.customerId && saved.deviceId) void check(saved.key, saved.customerId, saved.deviceId, true);
    };
    const timer = setInterval(recheck, 60_000);
    document.addEventListener("visibilitychange", recheck);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", recheck); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const exit = () => {
    customerLicense.clear(); clearSavedData(); resetControllerSession();
    setKey(""); setCid(""); setMsg(""); setState("locked");
  };

  if (state === "ok") return <LicenseExit.Provider value={exit}>{children}</LicenseExit.Provider>;
  // Nothing to show yet: stay blank rather than flashing the activation form at an activated device.
  if (state === "checking") return <div className="min-h-screen bg-background" />;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background p-5">
      {mgr && <LicenseManager onClose={() => setMgr(false)} />}
      <form className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 text-center"
        onSubmit={(e) => { e.preventDefault(); if (key.trim() && cid.trim() && dev) { const o = orderLicenseCredentials(key, cid); setKey(o.key); setCid(o.customerId); void check(o.key, o.customerId, dev); } }}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary/20 text-3xl">🔑</div>
        <div>
          <div className="text-xl font-bold">Device Activation Required</div>
          <p className="mt-2 text-sm text-muted-foreground">This installation is locked to this hardware device. Enter the <b className="text-foreground">Customer ID</b> and license key supplied by admin.</p>
        </div>
        {<>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-left">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Hardware Device ID</div>
              <div className="break-all font-mono text-lg font-bold tracking-wider text-primary">{dev}</div>
            </div>
            <button type="button" className="chip shrink-0" onClick={() => { navigator.clipboard.writeText(dev); toast.success("Device ID copied"); }}>Copy ID</button>
          </div>
          <div className="space-y-2 text-left">
            <label className="text-sm font-medium" htmlFor="activation-customer">Customer ID</label>
            <input id="activation-customer" className="field font-mono" placeholder="Admin-issued Customer ID" value={cid} onChange={(e) => setCid(e.target.value)} autoComplete="off" autoCapitalize="characters" required />
          </div>
          <div className="space-y-2 text-left">
            <label className="text-sm font-medium" htmlFor="activation-license">License Key</label>
            <div className="flex gap-2">
              <input id="activation-license" className="field font-mono uppercase" placeholder="XXXX-XXXX-XXXX-XXXX" value={key} onChange={(e) => setKey(normalizeLicenseKey(e.target.value))} autoComplete="off" required />
              <button type="button" className="chip shrink-0" onClick={async () => { try { setKey(normalizeLicenseKey(await navigator.clipboard.readText())); } catch { toast.error("Paste not allowed"); } }}>Paste</button>
            </div>
          </div>
          {msg && <div role="alert" className="text-sm text-destructive">{msg}</div>}
          <button className="btn-primary w-full py-3 font-bold" disabled={busy || !dev || !key.trim() || !cid.trim()}>{busy ? "Checking…" : "Unlock This Device"}</button>
          <button type="button" className="w-full text-xs text-muted-foreground underline" onClick={() => setMgr(true)}>Admin</button>
        </>}
      </form>
      <div className="w-full max-w-md"><InstallButton /></div>
    </div>
  );
}
