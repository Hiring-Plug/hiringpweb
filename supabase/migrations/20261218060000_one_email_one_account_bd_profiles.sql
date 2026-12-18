-- Segment A: One email = one user account; Talent can also hold a BD profile; Project is strictly isolated.
-- Safe to re-run (idempotent) with zero data loss.

-- 1. Create dedicated bd_profiles table linked to auth.users(id) / profiles(id)
CREATE TABLE IF NOT EXISTS public.bd_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    display_name TEXT,
    referral_code TEXT NOT NULL,
    wallet_address TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_setup', 'active', 'suspended')),
    terms_accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bd_profiles_referral_code
    ON public.bd_profiles (UPPER(referral_code));

ALTER TABLE public.bd_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own bd profile" ON public.bd_profiles;
CREATE POLICY "Users can view own bd profile"
    ON public.bd_profiles
    FOR SELECT
    USING (auth.uid() = user_id);

-- 2. Add account_type and active_profile to public.profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS account_type TEXT,
    ADD COLUMN IF NOT EXISTS active_profile TEXT;

-- Backfill existing users safely without overwriting any already-set values
UPDATE public.profiles
SET account_type = COALESCE(
        account_type,
        CASE
            WHEN role = 'project' THEN 'project'
            WHEN role = 'bd' THEN 'bd'
            ELSE 'talent'
        END
    ),
    active_profile = COALESCE(
        active_profile,
        CASE
            WHEN role = 'project' THEN 'project'
            WHEN role = 'bd' THEN 'bd'
            ELSE 'talent'
        END
    )
WHERE account_type IS NULL OR active_profile IS NULL;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_account_type_check CHECK (account_type IN ('talent', 'project', 'bd'));

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_active_profile_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_active_profile_check CHECK (active_profile IN ('talent', 'bd', 'project'));

-- Backfill existing BD users into bd_profiles (idempotent)
INSERT INTO public.bd_profiles (user_id, display_name, referral_code, wallet_address, status, created_at)
SELECT
    p.id,
    COALESCE(NULLIF(p.full_name, ''), p.username),
    COALESCE(NULLIF(p.bd_referral_code, ''), 'HP' || UPPER(SUBSTRING(REPLACE(p.id::TEXT, '-', '') FROM 1 FOR 6))),
    p.bd_wallet_address,
    'active',
    COALESCE(p.updated_at, NOW())
FROM public.profiles p
WHERE (p.account_type = 'bd' OR p.role = 'bd')
ON CONFLICT (user_id) DO NOTHING;

-- 3. Backend mutual-exclusion triggers
-- Project accounts can NEVER hold a BD or talent profile.
CREATE OR REPLACE FUNCTION public.prevent_project_bd_profile()
RETURNS TRIGGER AS $$
DECLARE
    acct_type TEXT;
    legacy_role TEXT;
BEGIN
    SELECT account_type, role INTO acct_type, legacy_role
    FROM public.profiles
    WHERE id = NEW.user_id;

    IF acct_type = 'project' OR legacy_role = 'project' THEN
        RAISE EXCEPTION 'Project accounts cannot hold a BD profile.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_project_bd_profile ON public.bd_profiles;
CREATE TRIGGER trg_prevent_project_bd_profile
    BEFORE INSERT OR UPDATE ON public.bd_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_project_bd_profile();

-- Lock account_type boundary: project <-> talent/bd can never cross
CREATE OR REPLACE FUNCTION public.lock_account_type_boundary()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.account_type IS NOT NULL AND NEW.account_type IS DISTINCT FROM OLD.account_type THEN
        IF OLD.account_type = 'project' OR NEW.account_type = 'project' THEN
            RAISE EXCEPTION 'Cannot switch account_type between project and talent/bd.';
        END IF;
    END IF;

    IF COALESCE(NEW.account_type, NEW.role) = 'project' AND NEW.active_profile IS DISTINCT FROM 'project' THEN
        NEW.active_profile := 'project';
    END IF;

    IF COALESCE(NEW.account_type, NEW.role) IN ('talent', 'bd') AND NEW.active_profile = 'project' THEN
        RAISE EXCEPTION 'Talent or BD accounts cannot activate a project profile.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_account_type_boundary ON public.profiles;
CREATE TRIGGER trg_lock_account_type_boundary
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.lock_account_type_boundary();
