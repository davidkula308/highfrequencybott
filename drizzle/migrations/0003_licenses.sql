CREATE TABLE public.licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key text NOT NULL UNIQUE,
  app_id text NOT NULL DEFAULT 'hfcb',
  label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active',
  plan text NOT NULL DEFAULT 'lifetime',
  expires_at timestamptz,
  device_id text,
  activated_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.licenses TO service_role;
ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.license_settings (
  id text PRIMARY KEY,
  manager_hash text NOT NULL
);
GRANT ALL ON public.license_settings TO service_role;
ALTER TABLE public.license_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.license_settings (id, manager_hash) VALUES ('default', encode(sha256('dave2345'::bytea), 'hex')) ON CONFLICT DO NOTHING;