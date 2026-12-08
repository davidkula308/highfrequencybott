# src/lib rules

- Rolling's open-position cap uses `tradesPerWave`; Batch retains `batchSize` and single runs retain their total count. MT5 enforces openings, so never simulate the cap with local positions or Stop/Start commands.

- Deriv indices (`src/lib/deriv.ts`, `useDerivQuotes`) are read in the browser from Deriv's public feed; the symbol sent to MT5 is Deriv's index name, and `market` is app-only (`APP_ONLY_FIELDS`), derived from the symbol on other devices, because MT5's receiver is strict.
- Lots are raised to the instrument's minimum (`allowedLot`) on select, edit and Start; Deriv's feed has no MT5 volumes, so minimums live in `MIN_LOTS`.
- Devices on one customer mirror through the customer row: each MT5 reading carries the row's `savedAt`, and `adoptSharedSettings` copies newer settings unless a local edit is in flight; commands and account totals are never copied, because MT5 reports those.

- A key's devices live in `license_devices`, capped by `licenses.max_devices` inside `activate_customer_license`; `licenses.device_id` is only the first device for display. Removing a multi-device key from one device blocks that device (`removed_at`) instead of revoking the key, because the customer's other devices must keep working.
