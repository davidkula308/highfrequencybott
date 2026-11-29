import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { setPushTarget } from "@/lib/sync.functions";
import { sessionPassword, useSyncStatus, syncStatus } from "@/lib/controller-store";
import { customerLicense, customerId } from "@/lib/customer-id";
import { MT5_RECEIVER } from "@/lib/mt5-contract";
import { Button } from "@/components/ui/button";

export const SIMULATOR_PROMPT = `Keep the existing MT5 receiver at /api/public/remote-config. Require the server-only METATRADER_LINK_KEY as Authorization: Bearer <key> and require X-Account-Token on every GET and POST. Resolve the token to that customer's own licensed installation, account, configuration and positions; reject missing or mismatched pairings with no global/default-account fallback. Never expose either credential to browsers or logs. Return 200 {"ok":true} only after accepting a valid settings revision. Continuous mode opens two first, replenishes varying groups of two/three while earlier positions remain open, and uses 0.5–2-second timing. Explicit single runs retain their requested trade count, hold and cadence. GET returns the authoritative account, prices and actual positions. Keep Start/Stop/Close All immediate and drain positions individually on Stop. Do not reset existing customer data or licensing.`;

export function SimulatorLink() {
  const [saving, setSaving] = useState(false);
  const fn = useServerFn(setPushTarget);
  useSyncStatus();
  const copy = async (t: string, what: string) => {
    try { await navigator.clipboard.writeText(t); toast.success(`${what} copied`); }
    catch { toast.error("Copy failed"); }
  };
  const delivered = syncStatus.delivered;
  return (
    <section className="panel">
      <h2 className="text-2xl font-bold">🔗 Customer Connection</h2>
      <p className="mt-1 text-muted-foreground">Customer ID: <span className="font-mono text-foreground">{customerId.get()}</span></p>
      <p className="mt-1 text-muted-foreground">MT5 reads and commands use only this customer's server-verified account pairing.</p>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${delivered === "sent" ? "bg-success" : delivered === "failed" ? "bg-destructive" : "bg-muted-foreground"}`} />
        <span>{delivered === "sent" ? "MT5 accepted this customer's connection" : delivered === "failed" ? "MT5 did not accept the last request" : "Connection not tested yet"}</span>
      </div>
      <div className="mt-4 rounded-xl border border-border bg-muted p-3">
        <div className="text-sm text-muted-foreground">Fixed MT5 receiver</div>
        <div className="break-all font-mono text-sm">{MT5_RECEIVER}</div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">The service key and this customer's account token stay securely in the backend.</p>
      <Button className="btn-primary mt-3 w-full py-3" disabled={saving} onClick={async () => {
        setSaving(true);
        try {
          const r = await fn({ data: { ...customerLicense.get(), password: sessionPassword.get(), url: MT5_RECEIVER } });
          if (!r.ok) { toast.error("error" in r ? r.error : "Could not test connection"); return; }
          syncStatus.delivered = r.test;
          syncStatus.listeners.forEach((l) => l());
          if (r.test === "sent") toast.success("Connected — MT5 accepted this customer");
          else toast.error("MT5 refused this customer pairing");
        } catch { toast.error("Connection unavailable"); } finally { setSaving(false); }
      }}>{saving ? "Testing…" : "🔐 Test Customer Connection"}</Button>
      <hr className="my-5 border-border" />
      <p className="text-sm text-muted-foreground">Paste this connection contract into the MT5 project only if its receiver needs repair:</p>
      <button className="chip mt-2 w-full justify-center" onClick={() => copy(SIMULATOR_PROMPT, "Setup message")}>📋 Copy setup message</button>
    </section>
  );
}
