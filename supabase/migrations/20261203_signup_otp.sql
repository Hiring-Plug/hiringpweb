-- 6-digit email verification OTPs for signup
CREATE TABLE IF NOT EXISTS public.signup_otps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL,
    user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    code_hash text NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL,
    used_at timestamptz NULL,
    locked_until timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signup_otps_email_created_at
    ON public.signup_otps (email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_signup_otps_email_locked_until
    ON public.signup_otps (email, locked_until DESC)
    WHERE locked_until IS NOT NULL;

ALTER TABLE public.signup_otps ENABLE ROW LEVEL SECURITY;
-- Accessed exclusively via service_role in the signup-otp Edge Function.
