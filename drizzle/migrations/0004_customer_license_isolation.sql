CREATE TABLE public.license_customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.license_customers TO service_role;
ALTER TABLE public.license_customers ENABLE ROW LEVEL SECURITY;
INSERT INTO public.license_customers (id, customer_id)
SELECT DISTINCT tenant_id, 'CUS-' || upper(replace(tenant_id::text, '-', '')) FROM public.licenses WHERE tenant_id IS NOT NULL ON CONFLICT DO NOTHING;
UPDATE public.licenses SET tenant_id = gen_random_uuid() WHERE tenant_id IS NULL;
INSERT INTO public.license_customers (id, customer_id)
SELECT DISTINCT tenant_id, 'CUS-' || upper(replace(tenant_id::text, '-', '')) FROM public.licenses ON CONFLICT DO NOTHING;
CREATE TABLE public.license_app_usage (
 customer_id uuid NOT NULL REFERENCES public.license_customers(id),
 app_id text NOT NULL,
 license_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE CASCADE,
 first_used_at timestamptz NOT NULL DEFAULT now(),
 last_used_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (customer_id, app_id, license_id)
);
GRANT ALL ON public.license_app_usage TO service_role;
ALTER TABLE public.license_app_usage ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX controller_state_one_customer ON public.controller_state(tenant_id) WHERE tenant_id IS NOT NULL;
COMMENT ON COLUMN public.controller_state.config IS 'Customer-scoped settings. The default row is deprecated for customer data and retained only for administrator connection defaults.';
CREATE OR REPLACE FUNCTION public.activate_customer_license(p_key text, p_customer_id text, p_device_id text, p_app_id text, p_record boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE l public.licenses%ROWTYPE; c public.license_customers%ROWTYPE; apps jsonb;
BEGIN
 SELECT * INTO l FROM public.licenses WHERE license_key=upper(trim(p_key)) FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','not_found','message','License key not found.'); END IF;
 SELECT * INTO c FROM public.license_customers WHERE id=l.tenant_id;
 IF NOT FOUND OR c.customer_id<>trim(p_customer_id) THEN RETURN jsonb_build_object('ok',false,'code','wrong_customer','message','Customer ID does not match this license. Use the ID supplied by admin in all four apps.'); END IF;
 IF p_app_id NOT IN ('hfcb','mt5','binance','exness') OR (l.app_id<>'all' AND l.app_id<>p_app_id) THEN RETURN jsonb_build_object('ok',false,'code','wrong_app','message','This license does not include this app. Contact admin.'); END IF;
 IF l.status<>'active' THEN RETURN jsonb_build_object('ok',false,'code',l.status,'message','This license is not active. Contact admin.'); END IF;
 IF l.expires_at IS NOT NULL AND l.expires_at<=now() THEN RETURN jsonb_build_object('ok',false,'code','expired','message','This license has expired. Contact admin.'); END IF;
 IF length(trim(p_device_id))<8 THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Device ID is required.'); END IF;
 IF l.device_id IS NOT NULL AND l.device_id<>p_device_id THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Device not registered with this key. Contact admin to change your device or get a new key.'); END IF;
 IF l.device_id IS NULL AND NOT p_record THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Activate this license first.'); END IF;
 IF p_record THEN
 UPDATE public.licenses SET device_id=p_device_id, activated_at=coalesce(activated_at,now()),last_seen_at=now() WHERE id=l.id;
 INSERT INTO public.license_app_usage(customer_id,app_id,license_id) VALUES(c.id,p_app_id,l.id) ON CONFLICT(customer_id,app_id,license_id) DO UPDATE SET last_used_at=now();
 END IF;
 SELECT coalesce(jsonb_agg(DISTINCT u.app_id),'[]'::jsonb) INTO apps FROM public.license_app_usage u JOIN public.licenses k ON k.id=u.license_id WHERE u.customer_id=c.id AND k.status='active' AND (k.expires_at IS NULL OR k.expires_at>now());
 RETURN jsonb_build_object('ok',true,'code','ok','message','Licensed','customerId',c.customer_id,'tenantId',c.id,'licenseId',l.id,'apps',apps,'plan',l.plan,'expiresAt',l.expires_at);
END; $$;
REVOKE ALL ON FUNCTION public.activate_customer_license(text,text,text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_customer_license(text,text,text,text,boolean) TO service_role;