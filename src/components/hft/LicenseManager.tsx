import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { manageLicenses } from "@/lib/license.functions";
import { CONNECTED_APPS, MAX_LICENSE_DEVICES } from "@/lib/customer-license";

type Lic = { id: string; license_key: string; app_id: string; label: string; status: string; plan: string; expires_at: string | null; device_id: string | null; activated_at: string | null; last_seen_at: string | null; customer_id: string; apps: string[]; max_devices: number; devices: { id: string; addedAt: string; lastSeenAt: string; removed: boolean }[] };

export function LicenseManager({ onClose }: { onClose: () => void }) {
  const fn = useServerFn(manageLicenses);
  const [ident, setIdent] = useState("");
  const [authed, setAuthed] = useState("");
  const [list, setList] = useState<Lic[]>([]);
  const [busy, setBusy] = useState(false);
  const [appId, setAppId] = useState("all");
  const [label, setLabel] = useState("");
  const [existingCustomer, setExistingCustomer] = useState("");
  const [plan, setPlan] = useState("lifetime");
  const [days, setDays] = useState(7);
  const [devices, setDevices] = useState(1);
  const [filter, setFilter] = useState("all");
  const [showId, setShowId] = useState(false);
  const [newIdent, setNewIdent] = useState("");
  const generation = useRef(0);
  const mounted = useRef(false);

  const lock = useCallback(() => {
    generation.current += 1;
    setIdent(""); setAuthed(""); setNewIdent(""); setShowId(false);
    setList([]); setBusy(false); setLabel(""); setExistingCustomer("");
  }, []);

  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.visibilityState === "hidden") lock(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", lock);
    return () => {
      mounted.current = false; generation.current += 1;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", lock);
    };
  }, [lock]);

  const close = () => { lock(); onClose(); };

  async function run(action: object, id = authed) {
    const requestGeneration = generation.current;
    if (!id || document.visibilityState === "hidden") return false;
    setBusy(true);
    try {
      const r = await fn({ data: { identifier: id, action: JSON.stringify(action) } });
      if (!mounted.current || requestGeneration !== generation.current) return false;
      if (!r.ok) { lock(); toast.error(r.error); return false; }
      setList(JSON.parse(r.licenses)); return true;
    } catch {
      if (mounted.current && requestGeneration === generation.current) toast.error("Could not reach the server");
      return false;
    } finally { if (mounted.current && requestGeneration === generation.current) setBusy(false); }
  }

  if (!authed) return (
    <Shell onClose={close}>
      <form className="space-y-3" autoComplete="off" onSubmit={async (e) => { e.preventDefault(); if (await run({ op: "list" }, ident)) { setAuthed(ident); setIdent(""); } }}>
        <div className="font-bold">Enter license manager identifier</div>
        <input aria-label="License manager identifier" type="password" className="field" value={ident} onChange={(e) => setIdent(e.target.value)} autoFocus autoComplete="off" />
        <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Checking…" : "Open"}</button>
      </form>
    </Shell>
  );

  const apps = [...new Set(["all", ...CONNECTED_APPS.map((a) => a.id), ...list.map((l) => l.app_id)])];
  const shown = list.filter((l) => filter === "all" || l.app_id === filter);
  const state = (l: Lic) => l.status !== "active" ? l.status : l.expires_at && new Date(l.expires_at) < new Date() ? "expired" : "active";

  return (
    <Shell onClose={close}>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="font-bold">➕ Generate license key</div>
        <input aria-label="Customer name / note" className="field" placeholder="Customer name / note" value={label} onChange={(e) => setLabel(e.target.value)} />
        <label className="block text-sm font-medium" htmlFor="license-app">License apps</label>
        <select id="license-app" className="field" value={appId} onChange={(e) => setAppId(e.target.value)}><option value="all">All four apps</option>{CONNECTED_APPS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <label className="block text-sm font-medium" htmlFor="existing-customer">Existing Customer ID (optional)</label>
        <input id="existing-customer" className="field font-mono" placeholder="Leave blank to issue a new Customer ID" value={existingCustomer} onChange={(e) => setExistingCustomer(e.target.value)} list="license-customers" />
        <datalist id="license-customers">{[...new Set(list.map((l) => l.customer_id))].map((c) => <option key={c} value={c} />)}</datalist>
        <div className="flex flex-wrap gap-2">
          {[["lifetime", "Lifetime"], ["30days", "30 days"], ["custom", "Custom"]].map(([v, t]) => (
            <button type="button" key={v} className={`chip ${plan === v ? "border-primary text-primary" : ""}`} onClick={() => setPlan(v ?? "lifetime")}>{t}</button>
          ))}
          {plan === "custom" && <input className="field w-24" type="number" min={1} value={days} onChange={(e) => setDays(+e.target.value)} />}
          {plan === "custom" && <span className="self-center text-sm text-muted-foreground">days</span>}
        </div>
        <label className="block text-sm font-medium" htmlFor="license-devices">Number of devices this key works on</label>
        <input id="license-devices" className="field w-24" type="number" min={1} max={MAX_LICENSE_DEVICES} value={devices} onChange={(e) => setDevices(+e.target.value)} />
        <button className="btn-primary w-full py-2" disabled={busy} onClick={async () => { if (await run({ op: "create", appId, label, plan, days, devices: limit(devices), customerId: existingCustomer.trim() })) { setLabel(""); toast.success("License key and Customer ID issued"); } }}>Generate</button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">Keys ({shown.length})</span>
        <select className="field w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All apps</option>{apps.map((a) => <option key={a}>{a}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        {shown.map((l) => (
          <div key={l.id} className="space-y-2 rounded-xl border border-border p-3 text-sm">
            <div className="break-words text-base font-bold text-foreground">{l.label.trim() || "Unnamed license"}</div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="break-all font-mono text-base font-bold">{l.license_key}</code>
              <button className="chip" onClick={() => { navigator.clipboard.writeText(`License key: ${l.license_key}\nCustomer ID: ${l.customer_id}`); toast.success("License and Customer ID copied"); }}>Copy Key + ID</button>
            </div>
            <div className="break-all font-mono text-primary">Customer ID: {l.customer_id}</div>
            <div className="text-muted-foreground">Used in: {l.apps.length ? l.apps.map((a) => CONNECTED_APPS.find((x) => x.id === a)?.name ?? a).join(", ") : "No apps yet"}</div>
            <div className="text-muted-foreground">app <b>{l.app_id}</b> · <b className={state(l) === "active" ? "text-success" : "text-destructive"}>{state(l)}</b></div>
            <div className="text-muted-foreground">{l.plan === "lifetime" ? "Lifetime" : `Expires ${new Date(l.expires_at ?? "").toLocaleDateString()}`}</div>
            <div className="space-y-1 rounded-lg border border-border p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Devices: {l.devices.filter((d) => !d.removed).length} of {l.max_devices}</span>
                <span className="flex flex-wrap gap-2">
                  <button className="chip" disabled={busy || l.max_devices >= MAX_LICENSE_DEVICES} onClick={async () => { if (await run({ op: "setMaxDevices", id: l.id, devices: l.max_devices + 1 })) toast.success(`This key now works on ${l.max_devices + 1} devices`); }}>➕ Add another device</button>
                  <button className="chip" disabled={busy} onClick={() => { const n = prompt("How many devices may use this key?", String(l.max_devices)); if (n && +n >= 1) void run({ op: "setMaxDevices", id: l.id, devices: limit(+n) }); }}>Set number</button>
                </span>
              </div>
              {l.devices.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 break-all font-mono text-muted-foreground">{d.id}{d.removed && <b className="text-destructive"> · removed by customer</b>}</span>
                  <button className="chip shrink-0" disabled={busy} onClick={() => confirm(d.removed ? "Allow this device to use the key again?" : "Remove this device from the key? It frees the slot for another device.") && run({ op: "removeDevice", id: l.id, deviceId: d.id })}>{d.removed ? "Allow again" : "Remove"}</button>
                </div>
              ))}
              {!l.devices.length && <div className="text-muted-foreground">Not activated on any device yet.</div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {!l.activated_at && <button className="chip" onClick={() => { const cid = prompt("Existing admin-issued Customer ID:", l.customer_id); if (cid) void run({ op: "assignCustomer", id: l.id, customerId: cid.trim() }); }}>Link customer</button>}
              {l.status !== "active" && <button className="chip" onClick={() => run({ op: "setStatus", id: l.id, status: "active" })}>Activate</button>}
              {l.status === "active" && <button className="chip" onClick={() => run({ op: "setStatus", id: l.id, status: "suspended" })}>Suspend</button>}
              {l.status !== "revoked" && <button className="chip" onClick={() => confirm("Revoke this key?") && run({ op: "setStatus", id: l.id, status: "revoked" })}>Revoke</button>}
              <button className="chip" onClick={() => run({ op: "setPlan", id: l.id, plan: "lifetime" })}>Lifetime</button>
              <button className="chip" onClick={() => run({ op: "setPlan", id: l.id, plan: "30days" })}>30 days</button>
              <button className="chip" onClick={() => { const d = prompt("Number of days from today:", "7"); if (d && +d > 0) run({ op: "setPlan", id: l.id, plan: "custom", days: +d }); }}>Custom</button>
              <button className="chip" onClick={() => { const d = prompt("This clears every device on this key. New device ID (leave empty so the next devices that enter the key get registered):", ""); if (d !== null) run({ op: "resetDevice", id: l.id, deviceId: d }); }}>Reset devices</button>
              <button className="chip" onClick={() => confirm("Delete this key permanently?") && run({ op: "delete", id: l.id })}>Delete</button>
            </div>
          </div>
        ))}
        {!shown.length && <div className="text-muted-foreground">No keys yet.</div>}
      </div>

      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between">
          <span className="font-bold">🔑 Manager identifier</span>
          <button className="chip" onClick={() => setShowId((s) => !s)}>{showId ? "Hide" : "Show"}</button>
        </div>
        {showId && <code className="block font-mono">{authed}</code>}
        <div className="flex gap-2">
          <input type="password" className="field" placeholder="New identifier" value={newIdent} onChange={(e) => setNewIdent(e.target.value)} autoComplete="off" />
          <button className="chip shrink-0" onClick={async () => { if (await run({ op: "changeIdentifier", next: newIdent })) { setAuthed(newIdent); setNewIdent(""); toast.success("Identifier changed"); } }}>Change</button>
        </div>
      </div>
    </Shell>
  );
}

const limit = (n: number) => Math.min(MAX_LICENSE_DEVICES, Math.max(1, Math.floor(n) || 1));

function Shell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background p-4">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">🛡️ License Management</h2>
          <button className="chip" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
