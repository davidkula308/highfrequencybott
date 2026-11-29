# Customer-scoped MT5 contract

- [x] Inspect the existing license, customer, controller-state, and MT5 receiver contracts without exposing credentials.
- [x] Preserve legacy rows and bind only exact license-encoded rows to their existing customers; leave the shared default row unassigned.
- [x] Require server-verified Customer ID, license, and installation for every customer config, appearance, command, read, and connection operation.
- [x] Forward each customer row's server-only account token on every MT5 GET/POST; never use the default row as a pairing fallback.
- [x] Keep urgent Start/Stop/Close All immediate, make updatedAt authoritative for stale-write rejection, and preserve per-customer simTheme.
- [x] Keep continuous-wave execution in MT5, display only actual MT5 positions, and preserve single-run count/hold/cadence settings.
- [x] Add tests for A/B separation, immediate commands, stale revisions, theme persistence, token forwarding, and license invalidation.
  - Passed 39 automated checks and a clean build.
  - Browser-verified A/B activation, dark/light persistence, distinct rows/tokens, suspended-A rejection and active-B access; temporary test records were removed.
  - Unpaired temporary tokens were rejected by MT5 and no test trades were opened.
- [ ] Run the security check, publish, then verify paired MT5 reads plus Start/overlap/Stop drainage/Close All with the user's activated device.

## Earlier verification

- User previously confirmed Start acknowledgement and Stop acknowledgement/BOT IDLE on their licensed preview.
- Missing/wrong MT5 receiver keys returned 401; no real trades are opened during integration checks unless explicitly requested.
