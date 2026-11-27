import { useState } from "react";
import { saveCustomerId, useCustomerId } from "@/lib/customer-id";

export function CustomerIdGate({ children }: { children: React.ReactNode }) {
  const customerId = useCustomerId();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  if (customerId === null) return null;
  if (customerId) return <>{children}</>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-5">
      <form
        className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saveCustomerId(value)) setError("Use 1–100 letters, numbers, or . _ : @ - (no spaces).");
        }}
      >
        <div>
          <h1 className="text-xl font-bold">Enter your Customer ID</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This remote will only change the MT5 Simulator account for this customer. It is saved on this device and can be changed later in Connection settings.
          </p>
        </div>
        <div className="text-left">
          <label htmlFor="first-customer-id" className="mb-2 block font-medium text-muted-foreground">Customer ID</label>
          <input
            id="first-customer-id"
            className="field font-mono"
            autoComplete="off"
            autoFocus
            value={value}
            aria-invalid={!!error}
            aria-describedby={error ? "first-customer-id-error" : undefined}
            onChange={(e) => { setValue(e.target.value); setError(""); }}
          />
          {error && <p id="first-customer-id-error" className="mt-2 text-sm text-destructive">{error}</p>}
        </div>
        <button className="btn-primary w-full py-3 font-bold" disabled={!value.trim()}>Save Customer ID</button>
      </form>
    </div>
  );
}
