import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { manageLicenses } from "@/lib/license.functions";
import { CONNECTED_APPS } from "@/lib/customer-license";
import { Button } from "@/components/ui/button";

type Lic = { id: string; license_key: string; app_id: string; label: string; status: string; plan: string; expires_at: string | null; device_id: string | null; activated_at: string | null; last_seen_at: string | null; customer_id: string; apps: string[] };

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
  const [filter, setFilter] = useState("all");
  const [showId, setShowId] = useState(false);
  const [newIdent, setNewIdent] = useState("");

  async function run(action: object, id = authed) {
    setBusy(true);
    try {
      const r = await fn({ data: { identifier: id, action: JSON.stringify(action) } });
      if (!r.ok) { toast.error(r.error); return false; }
      setList(JSON.parse(r.licenses)); return true;
    } catch { toast.error("Could not reach the server"); return false; } finally { setBusy(false); }
  }

  if (!authed) return (
    <Shell onClose={onClose}>
      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await run({ op: "list" }, ident)) setAuthed(ident); }}>
        <div className="font-bold">Enter license manager identifier</div>
        <input type="password" className="field" value={ident} onChange={(e) => setIdent(e.target.value)} autoFocus autoComplete="off" />
        <Button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Checking…" : "Open"}</Button>
      </form>
    </Shell>
  );

  const apps = [...new Set(["all", ...CONNECTED_APPS.map((a) => a.id), ...list.map((l) => l.app_id)])];
  const shown = list.filter((l) => filter === "all" || l.app_id === filter);
  const state = (l: Lic) => l.status !== "active" ? l.status : l.expires_at && new Date(l.expires_at) < new Date() ? "expired" : "active";

  return (
    <Shell onClose={onClose}>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="font-bold">➕ Generate license key</div>
        <input className="field" placeholder="Customer name / note" value={label} onChange={(e) => setLabel(e.target.value)} />
        <label className="block text-sm font-medium" htmlFor="license-app">License apps</label>
        <select id="license-app" className="field" value={appId} onChange={(e) => setAppId(e.target.value)}><option value="all">All four apps</option>{CONNECTED_APPS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <label className="block text-sm font-medium" htmlFor="existing-customer">Existing Customer ID (optional)</label>
        <input id="existing-customer" className="field font-mono" placeholder="Leave blank to issue a new Customer ID" value={existingCustomer} onChange={(e) => setExistingCustomer(e.target.value)} list="license-customers" />
        <datalist id="license-customers">{[...new Set(list.map((l) => l.customer_id))].map((c) => <option key={c} value={c} />)}</datalist>
        <div className="flex flex-wrap gap-2">
          {[["lifetime", "Lifetime"], ["30days", "30 days"], ["custom", "Custom"]].map(([v, t]) => (
            <Button key={v} className={`chip ${plan === v ? "border-primary text-primary" : ""}`} onClick={() => setPlan(v ?? "lifetime")}>{t}</Button>
          ))}
          {plan === "custom" && <input className="field w-24" type="number" min={1} value={days} onChange={(e) => setDays(+e.target.value)} />}
          {plan === "custom" && <span className="self-center text-sm text-muted-foreground">days</span>}
        </div>
        <Button className="btn-primary w-full py-2" disabled={busy} onClick={async () => { if (await run({ op: "create", appId, label, plan, days, customerId: existingCustomer.trim() })) { setLabel(""); toast.success("License key and Customer ID issued"); } }}>Generate</Button>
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
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-base font-bold">{l.license_key}</code>
              <Button variant="outline" className="chip" onClick={() => { navigator.clipboard.writeText(`License key: ${l.license_key}\nCustomer ID: ${l.customer_id}`); toast.success("License and Customer ID copied"); }}>Copy Key + ID</Button>
            </div>
            <div className="break-all font-mono text-primary">Customer ID: {l.customer_id}</div>
            <div className="text-muted-foreground">Used in: {l.apps.length ? l.apps.map((a) => CONNECTED_APPS.find((x) => x.id === a)?.name ?? a).join(", ") : "No apps yet"}</div>
            <div className="text-muted-foreground">{l.label || "—"} · app <b>{l.app_id}</b> · <b className={state(l) === "active" ? "text-success" : "text-destructive"}>{state(l)}</b></div>
            <div className="text-muted-foreground">{l.plan === "lifetime" ? "Lifetime" : `Expires ${new Date(l.expires_at ?? "").toLocaleDateString()}`}</div>
            <div className="break-all text-muted-foreground">Device: {l.device_id ?? "not activated yet"}</div>
            <div className="flex flex-wrap gap-2">
              {!l.activated_at && <Button variant="outline" onClick={() => { const cid = prompt("Existing admin-issued Customer ID:", l.customer_id); if (cid) void run({ op: "assignCustomer", id: l.id, customerId: cid.trim() }); }}>Link customer</Button>}
              {l.status !== "active" && <Button variant="outline" className="chip" onClick={() => run({ op: "setStatus", id: l.id, status: "active" })}>Activate</Button>}
              {l.status === "active" && <Button variant="outline" className="chip" onClick={() => run({ op: "setStatus", id: l.id, status: "suspended" })}>Suspend</Button>}
              {l.status !== "revoked" && <Button variant="outline" className="chip" onClick={() => confirm("Revoke this key?") && run({ op: "setStatus", id: l.id, status: "revoked" })}>Revoke</Button>}
              <Button variant="outline" className="chip" onClick={() => run({ op: "setPlan", id: l.id, plan: "lifetime" })}>Lifetime</Button>
              <Button variant="outline" className="chip" onClick={() => run({ op: "setPlan", id: l.id, plan: "30days" })}>30 days</Button>
              <Button variant="outline" className="chip" onClick={() => { const d = prompt("Number of days from today:", "7"); if (d && +d > 0) run({ op: "setPlan", id: l.id, plan: "custom", days: +d }); }}>Custom</Button>
              <Button variant="outline" className="chip" onClick={() => { const d = prompt("New device ID (leave empty so the next device that enters the key gets registered):", ""); if (d !== null) run({ op: "resetDevice", id: l.id, deviceId: d }); }}>Change device</Button>
              <Button variant="outline" className="chip" onClick={() => confirm("Delete this key permanently?") && run({ op: "delete", id: l.id })}>Delete</Button>
            </div>
          </div>
        ))}
        {!shown.length && <div className="text-muted-foreground">No keys yet.</div>}
      </div>

      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between">
          <span className="font-bold">🔑 Manager identifier</span>
          <Button variant="outline" className="chip" onClick={() => setShowId((s) => !s)}>{showId ? "Hide" : "Show"}</Button>
        </div>
        {showId && <code className="block font-mono">{authed}</code>}
        <div className="flex gap-2">
          <input type="password" className="field" placeholder="New identifier" value={newIdent} onChange={(e) => setNewIdent(e.target.value)} />
          <Button className="chip shrink-0" onClick={async () => { if (await run({ op: "changeIdentifier", next: newIdent })) { setAuthed(newIdent); setNewIdent(""); toast.success("Identifier changed"); } }}>Change</Button>
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background p-4">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">🛡️ License Management</h2>
          <Button variant="outline" className="chip" onClick={onClose}>Close</Button>
        </div>
        {children}
      </div>
    </div>
  );
}
