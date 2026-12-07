ALTER TABLE public.licenses ADD COLUMN IF NOT EXISTS max_devices integer NOT NULL DEFAULT 1 CHECK (max_devices BETWEEN 1 AND 50);

CREATE TABLE public.license_devices (
  license_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  PRIMARY KEY (license_id, device_id)
);
GRANT ALL ON public.license_devices TO service_role;
ALTER TABLE public.license_devices ENABLE ROW LEVEL SECURITY;

INSERT INTO public.license_devices(license_id, device_id, added_at, last_seen_at)
SELECT id, device_id, coalesce(activated_at, now()), coalesce(last_seen_at, now())
FROM public.licenses WHERE device_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.activate_customer_license(p_key text, p_customer_id text, p_device_id text, p_app_id text, p_record boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE l public.licenses%ROWTYPE; c public.license_customers%ROWTYPE; d public.license_devices%ROWTYPE; apps jsonb; used integer;
BEGIN
 SELECT * INTO l FROM public.licenses WHERE license_key=upper(trim(p_key)) FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','not_found','message','License key not found.'); END IF;
 SELECT * INTO c FROM public.license_customers WHERE id=l.tenant_id;
 IF NOT FOUND OR c.customer_id<>trim(p_customer_id) THEN RETURN jsonb_build_object('ok',false,'code','wrong_customer','message','Customer ID does not match this license. Use the ID supplied by admin in all four apps.'); END IF;
 IF p_app_id NOT IN ('hfcb','mt5','binance','exness') OR (l.app_id<>'all' AND l.app_id<>p_app_id) THEN RETURN jsonb_build_object('ok',false,'code','wrong_app','message','This license does not include this app. Contact admin.'); END IF;
 IF l.status<>'active' THEN RETURN jsonb_build_object('ok',false,'code',l.status,'message','This license is not active. Contact admin.'); END IF;
 IF l.expires_at IS NOT NULL AND l.expires_at<=now() THEN RETURN jsonb_build_object('ok',false,'code','expired','message','This license has expired. Contact admin.'); END IF;
 IF length(trim(p_device_id))<8 THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Device ID is required.'); END IF;
 SELECT * INTO d FROM public.license_devices WHERE license_id=l.id AND device_id=p_device_id;
 IF FOUND THEN
  IF d.removed_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','This key was removed from this device. Contact admin to allow it again.'); END IF;
 ELSE
  SELECT count(*) INTO used FROM public.license_devices WHERE license_id=l.id AND removed_at IS NULL;
  IF used>=l.max_devices THEN
   IF l.max_devices>1 THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','This key is already used on all '||l.max_devices||' of its allowed devices. Contact admin to add another device.'); END IF;
   RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Device not registered with this key. Contact admin to change your device or get a new key.');
  END IF;
  IF NOT p_record THEN RETURN jsonb_build_object('ok',false,'code','wrong_device','message','Activate this license first.'); END IF;
  INSERT INTO public.license_devices(license_id,device_id) VALUES(l.id,p_device_id);
 END IF;
 IF p_record THEN
 UPDATE public.licenses SET device_id=coalesce(device_id,p_device_id), activated_at=coalesce(activated_at,now()),last_seen_at=now() WHERE id=l.id;
 UPDATE public.license_devices SET last_seen_at=now() WHERE license_id=l.id AND device_id=p_device_id;
 INSERT INTO public.license_app_usage(customer_id,app_id,license_id) VALUES(c.id,p_app_id,l.id) ON CONFLICT(customer_id,app_id,license_id) DO UPDATE SET last_used_at=now();
 END IF;
 SELECT coalesce(jsonb_agg(DISTINCT u.app_id),'[]'::jsonb) INTO apps FROM public.license_app_usage u JOIN public.licenses k ON k.id=u.license_id WHERE u.customer_id=c.id AND k.status='active' AND (k.expires_at IS NULL OR k.expires_at>now());
 RETURN jsonb_build_object('ok',true,'code','ok','message','Licensed','customerId',c.customer_id,'tenantId',c.id,'licenseId',l.id,'apps',apps,'plan',l.plan,'expiresAt',l.expires_at,'maxDevices',l.max_devices);
END; $function$;