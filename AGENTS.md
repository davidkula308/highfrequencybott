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

- Controller settings flow through `publishConfig` to `controller_state` IDs derived server-side from a verified, active, device-bound license; local config/history/password keys use the same license scope so another customer's activity cannot leak. Never use the legacy `default` config or connection; it supplies only the initial password check for new private accounts.
- Cross-app delivery requires a scope-aware GET handshake and matching scope acknowledgements before sending settings; the read-only feed requires the scope's private pairing token. Refuse legacy/global receivers to prevent cross-customer broadcasts, and send the project transport secret only to its intended deployment.

- Installability is manifest-only (public/manifest.webmanifest, no service worker) so previews never cache stale builds.
- License keys: central license server lives in src/lib/license.server.ts, exposed to other apps via /api/public/license (check + identifier-protected manage); keys are bound to a browser-generated device ID because web apps cannot read MAC addresses.
- Controller access requires a tenantId from the central license service (`/api/public/licenses/access`, app `remote`, LICENSE_REMOTE_RELAY_KEY); rows are bound to tenant_id and every MT5 request carries X-Ecosystem-Tenant, so no request runs without a verified customer.
