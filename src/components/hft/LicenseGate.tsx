import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { activateLicense } from "@/lib/license.functions";
import { LicenseManager } from "./LicenseManager";

const KKEY = "hfcb.license.key";
const DKEY = "hfcb.device.id";
function deviceId() {
  let d = localStorage.getItem(DKEY);
  if (!d) { d = "DEV-" + crypto.randomUUID().toUpperCase(); localStorage.setItem(DKEY, d); }
  return d;
}

export function LicenseGate({ children }: { children: React.ReactNode }) {
  const fn = useServerFn(activateLicense);
  const [state, setState] = useState<"checking" | "locked" | "ok">("checking");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  const [mgr, setMgr] = useState(false);

  async function check(k: string) {
    setBusy(true);
    try {
      const r = await fn({ data: { key: k, deviceId: deviceId() } });
      if (r.ok) { localStorage.setItem(KKEY, k); setState("ok"); }
      else { setMsg(r.message); setState("locked"); }
    } catch { setMsg("Could not reach the license server. Check your internet."); setState("locked"); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    setDev(deviceId());
    const k = localStorage.getItem(KKEY);
    if (k) { setKey(k); check(k); } else setState("locked");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "ok") return <>{children}</>;
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      {mgr && <LicenseManager onClose={() => setMgr(false)} />}
      <form className="panel w-full max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); if (key.trim()) check(key.trim().toUpperCase()); }}>
        <div className="text-center text-xl font-bold">🔑 Activate License</div>
        {state === "checking" ? <div className="text-center text-muted-foreground">Checking license…</div> : <>
          <input className="field font-mono uppercase" placeholder="XXXX-XXXX-XXXX-XXXX" value={key} onChange={(e) => setKey(e.target.value)} autoFocus />
          {msg && <div className="text-sm text-destructive">{msg}</div>}
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Checking…" : "Activate"}</button>
          <div className="break-all text-center text-xs text-muted-foreground">Your device ID: {dev}</div>
          <button type="button" className="w-full text-xs text-muted-foreground underline" onClick={() => setMgr(true)}>Admin</button>
        </>}
      </form>
    </div>
  );
}
