-- Admin-configurable verification & BD commission settings
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id TEXT PRIMARY KEY DEFAULT 'default',
    base_fee_cents INTEGER NOT NULL DEFAULT 1900 CHECK (base_fee_cents >= 0),
    skip_fee_cents INTEGER NOT NULL DEFAULT 750 CHECK (skip_fee_cents >= 0),
    spend_threshold_cents INTEGER NOT NULL DEFAULT 30000 CHECK (spend_threshold_cents >= 0),
    token_upfront_hold_days INTEGER NOT NULL DEFAULT 7 CHECK (token_upfront_hold_days >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (id, base_fee_cents, skip_fee_cents, spend_threshold_cents, token_upfront_hold_days)
VALUES ('default', 1900, 750, 30000, 7)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read platform settings" ON public.platform_settings;
CREATE POLICY "Public can read platform settings"
    ON public.platform_settings
    FOR SELECT
    USING (true);
