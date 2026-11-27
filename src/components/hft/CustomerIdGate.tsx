import { useEffect, useState, type ReactNode } from "react";
import { customerId } from "@/lib/customer-id";

export function CustomerIdGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [has, setHas] = useState(false);
  const [val, setVal] = useState("");
  useEffect(() => { setHas(!!customerId.get()); setReady(true); }, []);
  if (!ready) return null;
  if (has) return <>{children}</>;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form className="panel w-full max-w-md" onSubmit={(e) => { e.preventDefault(); const v = val.trim(); if (!v) return; customerId.set(v); setHas(true); }}>
        <h1 className="text-2xl font-bold">Customer ID</h1>
        <p className="mt-1 text-muted-foreground">Enter the customer account this remote controls. You can change it later in the Connection settings.</p>
        <input className="field mt-4" maxLength={100} placeholder="Customer ID" value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
        <button className="btn-primary mt-3 w-full py-3" disabled={!val.trim()}>Save</button>
      </form>
    </main>
  );
}
