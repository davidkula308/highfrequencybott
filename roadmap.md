# Connection repair

- [x] Inspect MT5 receiver authentication and state contract without modifying MT5 or licenses.
- [x] Make urgent commands immediate and ordered; acknowledge only accepted deliveries.
- [x] Add paired-opening interval and per-lot profit controls with requested defaults.
- [x] Replace local trading/account calculations with non-overlapping authenticated MT5 polling.
- [x] Preserve explicit account edits without replaying fetched totals.
- [ ] Test authorized flow and receiver rejection, then publish only after successful checks.
  - Passed 28 automated checks and latest app compilation.
  - User confirmed Start acknowledgement and Stop acknowledgement/BOT IDLE on their licensed preview; verification browser remains independently license-locked.
  - Verified valid GET and no-op POST accepted, missing/wrong keys return 401, and MT5 response balance/equity match its account totals.
  - Observed existing MT5 positions open/close independently, but current MT5 config still reports holdSec=2 and omits profitMin/profitMax; paired 0/3/6-second openings and individual profitable 20-second holds require validation/fixes in the inaccessible MT5 project.
  - Awaiting user verification of Close All and selected lot arriving; live controller-to-MT5 totals were not visually verified from the independent browser.
  - Publication held until those required end-to-end checks succeed.