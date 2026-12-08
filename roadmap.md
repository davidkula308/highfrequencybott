# Customer-scoped MT5 contract

## Rolling open-trade limit
- [x] Expose the chosen count as the Rolling maximum and send it through existing `tradesPerWave` settings and Start; keep Batch size and single-run behavior separate.
- [ ] MetaTrader project must enforce the cap in its shared engine: continuous Rolling replaces closed trades without exceeding `tradesPerWave`, atomically limits each entry group to available slots, drains excess positions naturally after a reduction, and respects Stop, cooldown and pacing. Live enforcement cannot be checked until that project implements it.

## Permanent device setup
- [x] An activated device stays open and keeps retrying when the license server or backend cannot be reached; only expiry or an admin action (revoke, suspend, delete, change device) locks it. Saved access renews on every open. 83 tests pass.
- [ ] Confirm on the user's activated, paired device after publication; MT5 itself can still end a link from its side.

## Replacement app icon
- [x] Replace the app, home-screen and favicon images with a distinct trading-knight mark.
- [x] Rebuild APK 1.0.2 (version code 3) with the original signing identity; all 10 compiled icon images match, alignment and signature pass, and Fetch Updates downloads the exact signed package. Nine relevant tests pass with no browser errors.
- [ ] Confirm installation on an Android phone; no Android device is available in this sandbox.

## One-time customer setup
- [x] Automatically restore server-verified customer access with a dedicated encrypted HttpOnly cookie, never a permanently stored controller password; renew saved access on successful load and clear it on explicit Lock.
- [x] Preserve the saved installation ID, load the customer's saved configuration, and show the existing server-side MT5 pairing without repeating link-code setup; keep manager access temporary.
- [x] Test remembered access, customer/device/license/tenant/password-hash separation, explicit locking, license rejection, restored settings, and no automatic trade submission. All 69 tests and the build pass.
- [ ] Verify reopen on the user's activated, paired device after publication; no activated customer session is available in this sandbox.

## APK installation and updates
- [x] Verify the existing APK and expose Install APK before activation as well as inside the controller.
- [x] Embed the supplied image as the Android launcher icon and sign APK 1.0.1 (version code 2) with the unchanged signing identity; verify v2/v3 signatures, package alignment, matching decoded launcher pixels, and unchanged published app link.
- [x] Add Fetch Updates with uncached APK retrieval and a link to the latest published online app; preserve activation and customer storage.
- [x] Browser-verify the latest 2,771,526-byte signed APK download, online-update destination, missing-file error, uploaded-icon display, and desktop/mobile layout with no runtime errors.
- [ ] Verify installation and updates on an Android device after publication; no Android device is available in this sandbox.

## License-manager access
- [x] Never persist license-manager access; clear the identifier, authorization, license records and replacement identifier on close, pagehide or backgrounding, requiring fresh entry on return/reopen/reload.
- [x] Test that backgrounded requests cannot restore access and server rejection clears manager authorization; browser-check clear input on pagehide, reopen and reload. All 58 automated tests and the build pass.

## Balance and trade delivery repair
- [x] Trace explicit balance changes through HFT and the MT5 receiver contract.
- [x] Separate account saves from explicit Start/Stop/Close All; label the MT5 charge field as cumulative withdrawals and validate financial edits against returned account readings.
- [x] Verify balance readback and trade command delivery in automated checks (49 checks pass; build OK).
- [ ] Confirm live balance changes and open positions on the user's activated, paired device; this sandbox browser has no activated customer session.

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
- [x] Run the basic security check (no findings) and request publication of the verified build.
- [x] Re-establish the shared service-key handshake without exposing or rotating unrelated credentials.
  - Live MT5 accepts the updated METATRADER_LINK_KEY value as the Bearer credential for its REMOTE_CONTROL_KEY check.
- [ ] Restore customer-specific MT5 pairing and verify paired reads plus Start/overlap/Stop drainage/Close All with the user's activated device.
  - MT5 currently returns customer_connection_required; its former /api/public/account-pairing route is absent (404), so the matching MT5 route must be restored before the final paired test.
  - Added this app's server-only one-time-code redemption; the account token is saved only in the customer row and never returned to the browser.
  - All 42 automated checks and the latest build pass. Live pairing remains blocked only by MT5's missing pairing route.

## Earlier verification

- User previously confirmed Start acknowledgement and Stop acknowledgement/BOT IDLE on their licensed preview.
- Missing/wrong MT5 receiver keys returned 401; no real trades are opened during integration checks unless explicitly requested.

## Winning trades shown as losses
- [x] Cause: a positive History Swap/Commission (e.g. 2) was sent as a per-trade credit; MT5 subtracts it from each trade's price move, so winners displayed as losses. HFT now sends swap/commission as charges only (zero or negative); 71 tests pass.
- [ ] MT5 project still forces 2 small losses in every 8 remote trades (`tradeWins`) regardless of the 100% win setting; needs a change in the MT5 project.
- [ ] User to save account settings once after publishing so MT5 receives the corrected swap, then confirm trades close in profit.

## 3 wins : 1 small loss pattern
- [x] HFT's WIN & LOSE option is now 3W:1L (one loser per 4 trades, never back to back); 71 tests pass.
- [ ] MT5 project decides the real closes for both remote and admin trades; it needs the matching 3W:1L small-loss rule there.

## Shared execution modes and durable MT5 link
- [x] Rolling/Batch opening mode, trades per batch, cooldown after N trades, cooldown duration and loss/profit timing, sent through the existing MT5 connection only when chosen.
- [x] MT5-reported settings are adopted here; temporary MT5 failures keep the saved link and retry at 1s, 2s, 5s, 10s.
- [ ] MT5 project: report its Admin execution settings in the remote-config reading so Admin changes show here (prompt in /mnt/documents/mt5-report-admin-settings-prompt.md).
- [ ] Live check of Rolling/Batch/cooldown/timing on the user's activated, paired device.

## Instant reopen
- [x] Persist loaded data on the device and show it at once on reopen, refreshing silently; activation and unlock stay server-verified. Automated checks pass.
- [ ] Confirm on the user's activated, paired phone after publication.

## Paced account growth
- [x] "Reach the target in" 15/30/45/custom minutes: the bot rests when profit is ahead of schedule and resumes by itself; rest-after-N-trades controls beside the growth target.
- [ ] Pacing runs only while this app is open; MT5 project would need its own pacing for it to hold with the app closed.
- [ ] Live check on the user's activated, paired device.

## Deriv indices and device mirroring
- [x] Pair-group switch; Deriv list, live prices, spreads and minimum lots in an MT5-style quotes list.
- [x] Devices on the same customer mirror settings live; running state and trades already come from MT5.
- [ ] MetaTrader project must add Deriv symbols and prices (prompt in /mnt/documents/mt5-deriv-indices-prompt.md); until then it treats them as gold.
- [ ] Live check on two activated devices.
