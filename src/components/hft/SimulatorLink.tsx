import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, Eye, EyeOff, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setPushTarget } from "@/lib/sync.functions";
import { sessionPassword, controllerCredentials, useSyncStatus, syncStatus } from "@/lib/controller-store";
import { getCustomerId, saveCustomerId, useCustomerId } from "@/lib/customer-id";

export const SIMULATOR_PROMPT = `Make this trading app private per customer and connect it to the remote controller at https://highfrequencybott.lovable.app. Preserve existing data and trading rules; do not rotate any secrets.

Each customer's trades, deposits, balances, positions, history, settings, tick jobs, admin commands, and live subscriptions must use their own authenticated scope. Never read or write global/default account state. The same customer may pair multiple apps to one controller scope; different customers must never affect each other. Device fingerprints alone do not identify customers.

Add a private pairing form for the controller's Private account ID and Private pairing key. Authenticate the local user/device before storing that pairing; prevent pairing changes from reading another customer's data. Keep credentials server-side and bind all reads/writes to the authenticated pairing, not a client-supplied scope.

Protocol version 1:
- GET and POST /api/public/remote-config must require Authorization: Bearer <REMOTE_CONTROL_KEY>, X-Controller-Scope, X-Controller-Token, and X-Customer-Id. Never expose the transport secret.
- X-Customer-Id names the customer account this remote controls. Apply GET/POST only to that customer's account, and only when it belongs to the verified scope; reject unknown or mismatched customer IDs with 403.
- Verify scope/token server-side by GET https://highfrequencybott.lovable.app/api/public/simulator-config?scopeId=<encoded-scope>, with Authorization: Bearer <X-Controller-Token>. Require 200 plus ok:true, isolationVersion:1 and the exact scopeId. Reject revoked/expired/unpaired credentials and never fallback to global data.
- GET is a read-only capability handshake; return {ok:true,isolationVersion:1,scopeId:<verified-scope>} only after isolation is implemented on every path. No trades/settings may change during GET.
- POST receives settings plus scopeId and isolationVersion:1. Require matching body/header scope, validate the settings, then update only that verified customer's state. Return {ok:true,isolationVersion:1,scopeId:<verified-scope>} only on successful persistence.
- Scope botRunning, closeAllNonce, execMode, outcome, symbol, lot, entryPips, tradesPerWave, cooldownSec, holdSec, startTime, continuity, growthTarget, growthBase, simTheme, logo fields, profile fields, balance, charge, historyDeposit, swap, commission, version and updatedAt. Existing trading/admin paths must use the same private state. Validate owner identity for tick jobs and live subscriptions too.
- Return 401 for missing/invalid credentials; do not use query-string tokens or public global feeds. Support OPTIONS with the required headers where needed, but no public account data.

Test two actual signed-in/activated customers: A's deposit, trades, close-all, password/settings changes never affect B; B cannot read/write A by substituting scope; A's own paired apps reflect A. Publish and verify the receiver handshake and a full trade/deposit flow. Do not claim isolation is finished if any global path remains.`;

export function SimulatorLink({ initialUrl, hasKey, scopeId, connectionToken }: { initialUrl: string; hasKey: boolean; scopeId: string; connectionToken: string }) {
  const [url, setUrl] = useState(initialUrl);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [keySaved, setKeySaved] = useState(hasKey);
  const [showPairing, setShowPairing] = useState(false);
  const fn = useServerFn(setPushTarget);
  const savedCustomerId = useCustomerId() ?? "";
  const [customerDraft, setCustomerDraft] = useState<string | null>(null);
  const customerValue = customerDraft ?? savedCustomerId;
  useSyncStatus();
  const copy = async (t: string, what: string) => {
    try {
      await navigator.clipboard.writeText(t);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Copy failed");
    }
  };
  const delivered = syncStatus.delivered;
  return (
    <section className="panel">
      <h2 className="text-2xl font-bold">🔗 Connection</h2>
      <p className="mt-1 text-muted-foreground">
        Your private trading connection.
      </p>

      <div className="mt-3 flex items-center gap-2 text-sm">
        <span
          className={`h-2.5 w-2.5 rounded-full ${delivered === "sent" ? "bg-success" : delivered === "failed" ? "bg-destructive" : "bg-muted-foreground"}`}
        />
        <span>
          {delivered === "sent"
            ? "Received the latest settings"
            : delivered === "customer_required"
              ? "Add your Customer ID before connecting"
            : delivered === "private_required"
              ? "Trading app needs private pairing before connecting"
            : delivered === "failed"
              ? "Did not accept the last change"
              : "Not connected yet"}
        </span>
      </div>

      <label htmlFor="customer-id" className="mb-2 mt-4 block font-medium text-muted-foreground">Customer ID</label>
      <form
        className="flex min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const id = saveCustomerId(customerValue);
          if (!id) { toast.error("Use 1–100 letters, numbers, or . _ : @ - (no spaces)."); return; }
          setCustomerDraft(null);
          toast.success("Customer ID saved on this device");
        }}
      >
        <input id="customer-id" className="field min-w-0 font-mono text-xs" autoComplete="off" value={customerValue} onChange={(e) => setCustomerDraft(e.target.value)} aria-describedby="customer-id-help" />
        <Button type="submit" variant="outline" className="shrink-0" disabled={customerDraft === null || customerDraft.trim() === savedCustomerId}>Save</Button>
      </form>
      <p id="customer-id-help" className="mt-1 text-xs text-muted-foreground">Sent to the MT5 Simulator with every update so only this customer&apos;s account changes.</p>

      <label htmlFor="private-account-id" className="mb-2 mt-4 block font-medium text-muted-foreground">Private account ID</label>
      <div className="flex min-w-0 gap-2">
        <input id="private-account-id" className="field min-w-0 font-mono text-xs" readOnly value={scopeId} />
        <Button type="button" variant="outline" size="icon" className="shrink-0" title="Copy private account ID" aria-label="Copy private account ID" onClick={() => copy(scopeId, "Private account ID")}><Copy /></Button>
      </div>
      <label htmlFor="private-pairing-key" className="mb-2 mt-4 block font-medium text-muted-foreground">Private pairing key</label>
      <div className="flex min-w-0 gap-2">
        <input id="private-pairing-key" className="field min-w-0 font-mono text-xs" type={showPairing ? "text" : "password"} autoComplete="off" readOnly value={connectionToken} />
        <Button type="button" variant="outline" size="icon" className="shrink-0" title={showPairing ? "Hide pairing key" : "Show pairing key"} aria-label={showPairing ? "Hide pairing key" : "Show pairing key"} onClick={() => setShowPairing(!showPairing)}>{showPairing ? <EyeOff /> : <Eye />}</Button>
        <Button type="button" variant="outline" size="icon" className="shrink-0" title="Copy private pairing key" aria-label="Copy private pairing key" onClick={() => copy(connectionToken, "Private pairing key")}><Copy /></Button>
      </div>

      <label
        className="mb-2 mt-4 block font-medium text-muted-foreground"
        htmlFor="simulator-receiver-url"
      >
        Production receiver address
      </label>
      <input
        id="simulator-receiver-url"
        className="field"
        placeholder="https://your-trading-app.lovable.app/api/public/remote-config"
        value={url}
        onChange={(e) => setUrl(e.target.value.trim())}
      />
      <label
        className="mb-2 mt-4 block font-medium text-muted-foreground"
        htmlFor="simulator-remote-key"
      >
        Remote control key
      </label>
      <input
        id="simulator-remote-key"
        className="field"
        type="password"
        autoComplete="new-password"
        placeholder={
          keySaved ? "•••••••• (saved — type to replace)" : "Paste the key from your trading app"
        }
        value={key}
        onChange={(e) => setKey(e.target.value.trim())}
      />
      <Button
        className="mt-3 w-full"
        disabled={saving}
        onClick={async () => {
          if (url && !url.startsWith("https://")) {
            toast.error("Address must start with https://");
            return;
          }
          setSaving(true);
          try {
            const r = await fn({ data: { ...controllerCredentials(), password: sessionPassword.get(), url, key, customerId: getCustomerId() } });
            if (!r.ok) {
              toast.error("Could not save connection. Use the published Lovable or Vercel receiver address.");
              return;
            }
            if (key) setKeySaved(true);
            setKey("");
            syncStatus.delivered = r.test;
            syncStatus.listeners.forEach((l) => l());
            if (r.test === "sent") toast.success("Connected — settings received");
            else if (r.test === "customer_required") toast.error("Saved, but no settings were sent. Add your Customer ID first.");
            else if (r.test === "private_required") toast.error("Your trading app needs the private pairing update first. No settings were sent.");
            else if (r.test === "failed")
              toast.error("Saved, but it was refused. Check the address and key.");
            else toast("Connection removed");
          } finally {
            setSaving(false);
          }
        }}
      >
        <Save />{saving ? "Testing…" : "Save & Test Connection"}
      </Button>

      <hr className="my-5 border-border" />
      <p className="text-sm text-muted-foreground">
        Paste this verification and setup message into the trading app project&apos;s chat:
      </p>
      <Button
        variant="outline"
        className="mt-2 w-full"
        onClick={() => copy(SIMULATOR_PROMPT, "Setup message")}
      >
        <Copy />Copy setup message
      </Button>
    </section>
  );
}
