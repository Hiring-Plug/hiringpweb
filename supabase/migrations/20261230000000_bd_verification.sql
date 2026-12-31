-- BD Verification: official channels, uniqueness, whitelist view, auto-approve setting, and audit logs.

-- 1. Add verification_status and normalized channel columns to bd_profiles
ALTER TABLE public.bd_profiles
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'approved', 'revoked')),
    ADD COLUMN IF NOT EXISTS telegram_channel TEXT,
    ADD COLUMN IF NOT EXISTS x_channel TEXT,
    ADD COLUMN IF NOT EXISTS discord_channel TEXT,
    ADD COLUMN IF NOT EXISTS email_channel TEXT;

-- Enforce uniqueness across all BDs for each normalized channel (ignoring NULLs)
CREATE UNIQUE INDEX IF NOT EXISTS bd_profiles_telegram_channel_uidx
    ON public.bd_profiles (telegram_channel)
    WHERE telegram_channel IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bd_profiles_x_channel_uidx
    ON public.bd_profiles (x_channel)
    WHERE x_channel IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bd_profiles_discord_channel_uidx
    ON public.bd_profiles (discord_channel)
    WHERE discord_channel IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bd_profiles_email_channel_uidx
    ON public.bd_profiles (email_channel)
    WHERE email_channel IS NOT NULL;

-- 2. Add auto_approve_bds setting to platform_settings
ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS auto_approve_bds BOOLEAN NOT NULL DEFAULT false;

-- 3. Whitelist view: a BD's channels are whitelisted ONLY while verification_status = 'approved'.
-- Revoking a BD instantly removes all of their channels from this view.
CREATE OR REPLACE VIEW public.bd_whitelisted_channels AS
SELECT
    bp.user_id AS bd_id,
    bp.display_name,
    bp.referral_code,
    c.channel_type,
    c.normalized_value
FROM public.bd_profiles bp
CROSS JOIN LATERAL (
    VALUES
        ('telegram', bp.telegram_channel),
        ('x', bp.x_channel),
        ('discord', bp.discord_channel),
        ('email', bp.email_channel)
) AS c(channel_type, normalized_value)
WHERE bp.verification_status = 'approved'
  AND c.normalized_value IS NOT NULL;

-- 4. Audit log for BD verification & channel changes
CREATE TABLE IF NOT EXISTS public.bd_verification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bd_user_id UUID NOT NULL,
    actor_user_id UUID,
    actor_email TEXT,
    action TEXT NOT NULL,
    previous_status TEXT,
    new_status TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bd_verification_logs_bd_user_idx
    ON public.bd_verification_logs (bd_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS bd_verification_logs_created_idx
    ON public.bd_verification_logs (created_at DESC);

ALTER TABLE public.bd_verification_logs ENABLE ROW LEVEL SECURITY;
