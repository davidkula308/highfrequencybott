import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { pairMT5Customer, setPushTarget } from "@/lib/sync.functions";
import { sessionPassword, useSyncStatus, syncStatus } from "@/lib/controller-store";
import { customerLicense, customerId } from "@/lib/customer-id";
import { MT5_RECEIVER } from "@/lib/mt5-contract";
import { Button } from "@/components/ui/button";

export const SIMULATOR_PROMPT = `Keep the existing MT5 receiver at /api/public/remote-config. The controller sends its server-only METATRADER_LINK_KEY as Authorization: Bearer <key>; MT5 must compare it with MT5's own REMOTE_CONTROL_KEY, whose value must match. Require X-Account-Token on every GET and POST. Restore /api/public/account-pairing so an activated MT5 customer can generate a five-minute, single-use Remote link code in Admin → Private app connections. Accept POST Authorization: Bearer <REMOTE_CONTROL_KEY> with {"target":"remote","code":"<code>"}; redeem it only for that customer and return {"token":"<new scoped account token>","accountId":"<that customer's account ID>"}. Hash stored tokens and never expose credentials or response bodies to browsers or logs. Resolve the token to that customer's own licensed installation, account, configuration and positions; reject missing or mismatched pairings with no global/default-account fallback. Return 200 {"ok":true} only after accepting a valid settings revision. Continuous mode opens two first, replenishes varying groups of two/three while earlier positions remain open, and uses 0.5–2-second timing. Explicit single runs retain their requested trade count, hold and cadence. GET returns the authoritative account, prices and actual positions. Keep Start/Stop/Close All immediate and drain positions individually on Stop. Do not reset existing customer data or licensing. Publish MT5 and test one paired customer without opening real trades.`;

export function SimulatorLink({ saved = false, linkLost = false, connected = false, retrying = true, onPaired }: { saved?: boolean; linkLost?: boolean; connected?: boolean; retrying?: boolean; onPaired?: () => void }) {
  const [hasPairing, setHasPairing] = useState(saved);
  // Only MT5's own repeated refusal of the link brings the link-code form back; a dropped connection never does.
  useEffect(() => { if (linkLost) setHasPairing(false); }, [linkLost]);
  // A working reading proves the saved link is good, so the form goes away again by itself.
  useEffect(() => { if (connected) setHasPairing(true); }, [connected]);
  const [saving, setSaving] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [code, setCode] = useState("");
  const fn = useServerFn(setPushTarget);
  const pairFn = useServerFn(pairMT5Customer);
  useSyncStatus();
  const copy = async (t: string, what: string) => {
    try { await navigator.clipboard.writeText(t); toast.success(`${what} copied`); }
    catch { toast.error("Copy failed"); }
  };
  const delivered = syncStatus.delivered;
  const paired = (status: "sent" | "failed") => {
    syncStatus.delivered = status;
    syncStatus.listeners.forEach((listener) => listener());
  };
  return (
    <section className="panel">
      <h2 className="text-2xl font-bold">🔗 Customer Connection</h2>
      <p className="mt-1 text-muted-foreground">Customer ID: <span className="font-mono text-foreground">{customerId.get()}</span></p>
      <p className="mt-1 text-muted-foreground">MT5 reads and commands use only this customer's server-verified account pairing.</p>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-success" : linkLost ? "bg-destructive" : "bg-muted-foreground"}`} />
        <span role="status">{connected ? "MT5 connected — link saved" : linkLost ? "MT5 refused this link. Pair again with a new link code." : hasPairing ? (retrying ? "Reconnecting automatically… your link is saved" : "MT5 link saved") : delivered === "failed" ? "MT5 did not accept the last request" : "Not paired with MT5 yet"}</span>
      </div>
      <div className="mt-4 rounded-xl border border-border bg-muted p-3">
        <div className="text-sm text-muted-foreground">Fixed MT5 receiver</div>
        <div className="break-all font-mono text-sm">{MT5_RECEIVER}</div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">The service key and this customer's account token stay securely in the backend.</p>

      {hasPairing ? <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-sm text-success">MT5 pairing saved</span>
        <Button variant="outline" onClick={() => setHasPairing(false)}>Relink MT5</Button>
      </div> : <form className="mt-4 rounded-xl border border-border bg-muted p-3" onSubmit={async (event) => {
        event.preventDefault();
        setPairing(true);
        try {
          const result = await pairFn({ data: { ...customerLicense.get(), password: sessionPassword.get(), code: code.trim() } });
          if (!result.ok) { paired("failed"); toast.error(result.error); return; }
          paired("sent");
          setHasPairing(true);
          setCode("");
          onPaired?.();
          toast.success("Customer paired — MT5 accepted the private account connection");
        } catch { paired("failed"); toast.error("Could not pair this customer with MT5"); }
        finally { setPairing(false); }
      }}>
        <label htmlFor="mt5-link-code" className="font-medium">Pair this customer with MT5</label>
        <p className="mt-1 text-sm text-muted-foreground">In MT5 Admin → Private app connections, choose Remote and generate a one-time link code.</p>
        <input id="mt5-link-code" className="field mt-3" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Paste one-time MT5 link code" autoComplete="off" autoCapitalize="characters" />
        <Button type="submit" className="btn-primary mt-2 w-full py-3" disabled={pairing || code.trim().length < 6}>{pairing ? "Pairing…" : "🔗 Pair This Customer"}</Button>
      </form>}

      <Button className="btn-primary mt-3 w-full py-3" disabled={saving} onClick={async () => {
        setSaving(true);
        try {
          const r = await fn({ data: { ...customerLicense.get(), password: sessionPassword.get(), url: MT5_RECEIVER } });
          if (!r.ok) { paired("failed"); toast.error("error" in r ? r.error : "Could not test connection"); return; }
          paired(r.test);
          if (r.test === "sent") toast.success("Connected — MT5 accepted this customer");
          else toast.error("MT5 refused this customer pairing");
        } catch { paired("failed"); toast.error("Connection unavailable"); } finally { setSaving(false); }
      }}>{saving ? "Testing…" : "🔐 Test Customer Connection"}</Button>
      <hr className="my-5 border-border" />
      <p className="text-sm text-muted-foreground">Paste this connection contract into the MT5 project only if its receiver or customer pairing needs repair:</p>
      <button className="chip mt-2 w-full justify-center" onClick={() => copy(SIMULATOR_PROMPT, "Setup message")}>📋 Copy setup message</button>
    </section>
  );
}
