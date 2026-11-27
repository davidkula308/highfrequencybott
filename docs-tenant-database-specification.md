# High-Frequency Tenant Database Specification

**Status: implementation-ready, not applied.**

## Local tenant ownership

```sql
ALTER TABLE public.licenses
  ADD COLUMN tenant_id uuid,
  ADD COLUMN installation_id text;

ALTER TABLE public.controller_state
  ADD COLUMN tenant_id uuid,
  ADD COLUMN license_id uuid,
  ADD COLUMN installation_id text;

CREATE UNIQUE INDEX controller_state_tenant_idx
  ON public.controller_state(tenant_id)
  WHERE tenant_id IS NOT NULL;

CREATE UNIQUE INDEX licenses_tenant_license_idx
  ON public.licenses(tenant_id, id);
```

## Scope compatibility

- Canonical scope: `tenant:<tenant UUID>`.
- Legacy compatibility scope: `license:<license UUID>` only during migration.
- Never accept a browser-supplied tenant or scope as proof.
- Resolve tenant and installation server-side from license and authority mapping.

## Controller relay requirements

- Verify tenant, license, installation and target scope.
- Validate remote receiver hostname.
- Require isolation acknowledgement fields.
- Sign command payloads with per-app HMAC key.
- Store and atomically consume nonces.

## Replay table

```sql
CREATE TABLE public.relay_nonces (
  app_id text NOT NULL,
  tenant_id uuid NOT NULL,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (app_id, tenant_id, nonce)
);
```

## RLS

No browser policy should expose `controller_state`, push keys or license manager data.

```sql
ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.controller_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relay_nonces ENABLE ROW LEVEL SECURITY;
```

## Backfill

- Add tenant and installation mappings after central authority reconciliation.
- Preserve legacy `default` controller only for initial password verification.
- Never use it as a configuration or delivery fallback after cutover.

## Rollback

- Preserve legacy scope fields.
- Keep old `REMOTE_CONTROL_KEY` in a dual-credential period.
- Roll back tenant delivery enforcement before deleting compatibility fields.
