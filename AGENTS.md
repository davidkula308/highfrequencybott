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

- Controller controls flow through partial `publishConfig` patches and password/license-checked server functions to the fixed MetaTrader endpoint; read back authoritative account snapshots after every write and during polling, never POST cached balances or funding totals. This prevents stale remote state overwriting the trading account.
- MetaTrader owner access requires the verified OWNER-MAIN license session, registered central subject/device and a persisted owner-link tenant; never promote an ordinary customer to the owner account. Server-only transport and separate customer scopes preserve isolation.

- Installability is manifest-only (public/manifest.webmanifest, no service worker) so previews never cache stale builds.
- Licensing is centralized in Exness at https://exnessbroker.lovable.app/api/public/licenses using server-only LICENSE_HUB_LINK_KEY; this app activates as app "remote" with a persistent installation UUID. Raw license credentials live only in an encrypted, device-bound HttpOnly session and are rechecked on every protected action. License management links to Exness; never ship the hub key or manager identifier to the browser.
