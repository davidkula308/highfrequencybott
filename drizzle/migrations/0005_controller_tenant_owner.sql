ALTER TABLE public.controller_state ADD COLUMN IF NOT EXISTS tenant_id uuid, ADD COLUMN IF NOT EXISTS license_id uuid;
ALTER TABLE public.licenses ADD COLUMN IF NOT EXISTS tenant_id uuid;