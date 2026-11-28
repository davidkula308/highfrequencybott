# Customer isolation
- [x] Replace local licensing with Exness central activation for app `remote`.
- [x] Encrypt license credentials in a device-bound server session; remove browser key storage.
- [x] Derive every saved configuration and Simulator call from the verified Customer ID.
- [x] Add and run licensing, device binding, remembered-session and cross-customer denial tests (21 passing).
- [x] Verify invalid activation fails closed in the preview without executing real trades; valid credentials were not available for a successful activation test.
- [x] Publish requested after clean security checks.
- [ ] MT5 must accept matching X-Customer-ID/body customerId, expose authoritative account reads, and handle account commands (requires changes in that project).
- [ ] Binance and Exness apps must use the same central activation and customer isolation (requires changes in those projects).
- [ ] MetaTrader fast profit updates, volatile prices, independent 2–3 second trade closure (requires changes in that project).
