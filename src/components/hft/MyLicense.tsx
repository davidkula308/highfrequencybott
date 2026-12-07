import { useContext, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { myLicense, removeMyLicense } from "@/lib/license.functions";
import { customerLicense } from "@/lib/customer-id";
import { maskLicenseKey, type KeyView } from "@/lib/customer-license";
import { LicenseExit } from "./LicenseGate";

type Details = { label: string; createdAt: string; plan: string; expiresAt: string | null; maxDevices?: number; devicesUsed?: number };
const VIEWS: [KeyView, string][] = [["hidden", "Hidden"], ["partial", "Partial"], ["full", "Full"]];

export function MyLicense() {
  const detailsFn = useServerFn(myLicense);
  const removeFn = useServerFn(removeMyLicense);
  const exit = useContext(LicenseExit);
  const [key, setKey] = useState("");
  const [view, setView] = useState<KeyView>("partial");
  const [details, setDetails] = useState<Details | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = customerLicense.get();
    setKey(saved.key);
    if (!saved.key || !saved.customerId || !saved.deviceId) return;
    let live = true;
    detailsFn({ data: saved })
      .then((r) => { if (live && r.ok) setDetails({ label: r.label, createdAt: r.createdAt, plan: r.plan, expiresAt: r.expiresAt, maxDevices: r.maxDevices, devicesUsed: r.devicesUsed }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [detailsFn]);

  if (!key) return null;
  const date = (v: string | null | undefined) => v && new Date(v).getTime() ? new Date(v).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "—";

  return (
    <section className="panel" aria-label="My license">
      <h2 className="text-2xl font-bold">🔑 My License</h2>
      <div className="mt-4 space-y-3 rounded-xl border border-border p-3">
        <div className="text-xs font-semibold uppercase text-muted-foreground">License key</div>
        <code data-testid="my-license-key" className="block break-all font-mono text-lg font-bold">{maskLicenseKey(key, view)}</code>
        <div className="flex flex-wrap gap-2">
          {VIEWS.map(([v, t]) => (
            <button type="button" key={v} aria-pressed={view === v} className={`chip ${view === v ? "border-primary text-primary" : ""}`} onClick={() => setView(v)}>{t}</button>
          ))}
          {view === "full" && <button type="button" className="chip" onClick={() => { void navigator.clipboard.writeText(key); toast.success("License key copied"); }}>Copy</button>}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Label</dt>
        <dd className="break-words font-medium">{details ? details.label.trim() || "No label" : "—"}</dd>
        <dt className="text-muted-foreground">Created</dt>
        <dd className="font-medium">{date(details?.createdAt)}</dd>
        <dt className="text-muted-foreground">Valid until</dt>
        <dd className="font-medium">{details ? (details.plan === "lifetime" || !details.expiresAt ? "Lifetime" : date(details.expiresAt)) : "—"}</dd>
        {!!details?.maxDevices && details.maxDevices > 1 && <>
          <dt className="text-muted-foreground">Devices</dt>
          <dd className="font-medium">{details.devicesUsed ?? 1} of {details.maxDevices} in use</dd>
        </>}
      </dl>
      <button type="button" className="chip mt-5 w-full justify-center border-destructive py-3 text-destructive" onClick={() => setConfirming(true)}>Remove this key from this device</button>

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-5">
          <div role="alertdialog" aria-modal="true" aria-labelledby="remove-key-title" className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5">
            <div id="remove-key-title" className="text-lg font-bold">⚠️ Remove license key</div>
            <p className="text-sm text-muted-foreground">After revoking this key, you won't be able to use it in the same device unless permitted by the license manager. Please confirm.</p>
            <div className="flex gap-3">
              <button type="button" className="chip flex-1 justify-center py-3" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
              <button type="button" className="chip flex-1 justify-center border-destructive bg-destructive py-3 text-destructive-foreground" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  const r = await removeFn({ data: customerLicense.get() });
                  if (!r.ok) { toast.error("Could not remove the key. Check your connection and try again."); return; }
                  setConfirming(false);
                  toast.success("License key removed from this device");
                  exit();
                } catch { toast.error("Could not remove the key. Check your connection and try again."); }
                finally { setBusy(false); }
              }}>{busy ? "Removing…" : "Yes, I'm aware"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
