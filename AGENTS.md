<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Customer controller state is resolved only after server verification of the admin-issued Customer ID, license and installation; the default row is legacy/manager-lock state only, never a customer config or pairing fallback.
- Controller settings flow through `publishConfig` and a serialized delivery queue: urgent commands bypass settings debounce, updatedAt rejects stale retries, versions stay monotonic across counter restarts, and success requires receiver acknowledgement.
- Send Start/Stop and Close All only in explicit command submissions, never routine account/settings snapshots, to avoid stopping or restarting MT5 while saving an account.
- Confirm explicit financial edits against the receiver's returned account snapshot before reporting success; the receiver's charge field represents cumulative withdrawals, not initial funding.
- MT5 account/price/position readings use license-scoped server functions and a non-overlapping browser poll; financial totals are submitted only as explicit account edits, never fetched state, so local calculations cannot alter MT5 totals.
- Every MT5 GET/POST uses the server-only METATRADER_LINK_KEY plus the resolved customer row's X-Account-Token; the receiver is fixed, redirects are forbidden, and neither credential nor response bodies are logged or returned to browsers.

- Send per-trade swap/commission to MT5 only as charges (zero or negative): MT5 subtracts them from each trade's price move, so a credit displays winning trades as losses.

- Installability is manifest-only (public/manifest.webmanifest, no service worker) so previews never cache stale builds.
- APK downloads and update fetches use the same deployment's fixed package path, reject non-APK responses, and require a separate install click after fetching; native launcher icons require a rebuild with the existing signing identity.
- Manager authorization stays in mounted component memory only; background/pagehide/close clears it and invalidates pending responses so a late request cannot restore access.
- Remember customer unlock only in a dedicated encrypted HttpOnly session bound to server-verified customer, tenant, license, installation and current password hash; revalidate the license on every operation and clear the cookie on explicit Lock. Never persist the controller password in localStorage or use customer setup to authorize managers.
- License keys: central license server lives in src/lib/license.server.ts, exposed to other apps via /api/public/license (check + identifier-protected manage); keys are bound to a Customer ID and browser-generated device ID because web apps cannot read MAC addresses.
- The WIN & LOSE loss count is the `lossesPerGroup` setting (per group of 6, clamped by `clampLosses`), sent to MT5 with other settings; never hard-code a win/loss ratio, because the user tunes it.
- Only a definitive server rejection (revoked, suspended, expired, deleted, wrong device/customer) locks an activated device or drops it to unlock/pairing; unreachable-server results (`TemporaryFailure`, code `unavailable`, thrown calls) keep the saved setup and retry, because setup must be one-time.
- Execution settings (`EXECUTION_FIELDS`) stay unset until the customer picks them or MT5 reports them, and MT5-reported settings are adopted via `observeRemoteSettings` unless a local edit is in flight, because MT5 Admin and this app drive one execution state and defaults must not overwrite MT5.
- `classifyMT5Failure` decides link loss: only MT5's explicit link/license refusals show pairing again; every other MT5 failure keeps the saved token and last reading and retries with backoff, because the link must be permanent.
- The pairing form returns only after `LINK_REFUSALS_NEEDED` consecutive MT5 refusals and hides again on the next good reading; readings have a watchdog timeout and re-poll on visibility/online, and a new link code replaces the saved token only if MT5 does not refuse it, because one bad answer or stuck request must never drop a working link.
- A customer row with a wrong `push_url` is repaired in place, never rejected, so the saved token survives.
- Reopen shows saved data first: `src/lib/saved-data.ts` owns the browser's one persisted QueryClient (localStorage, 30-day maxAge, success-only, never admin/manager/secret keys; gcTime Infinity). Gate and Controller open on saved activation/setup as display only and re-verify in the background; a server rejection still closes access.
- Saved customer data (customer-scoped keys) is cleared only by a different Customer ID (`rememberCustomer`) or explicit Lock.
- A customer removing their own key (`removeMyLicense`) revokes the license server-side after the usual verification, then clears the saved activation via `LicenseExit`; local data is cleared only after the server confirms, because the key must not keep working on that device without the license manager.
- A busy or silent MT5 is `temporary`: `deliver` and `command()` resend before any error; MT5 ignores a repeated revision.
- Growth pacing (`PACING_FIELDS`, `paceAction`) is app-only: never sent to MT5's strict receiver; it acts through explicit Stop/Start and never restarts a customer-stopped bot.
