-- Business Developer (BD) role, referral tracking, and idempotent commission ledger

-- 0. Ensure profiles.role allows 'bd'
DO $$
DECLARE
    c_name TEXT;
BEGIN
    FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.profiles'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%role%'
    LOOP
        EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;
END $$;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('talent', 'project', 'bd'));

-- 1. Extend profiles for BD role & project referral locking
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS bd_referral_code TEXT,
    ADD COLUMN IF NOT EXISTS bd_wallet_address TEXT,
    ADD COLUMN IF NOT EXISTS referred_by_bd_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS first_confirmed_payment_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cumulative_service_spend_cents INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_bd_referral_code
    ON public.profiles (UPPER(bd_referral_code))
    WHERE bd_referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_referred_by_bd_id
    ON public.profiles (referred_by_bd_id)
    WHERE referred_by_bd_id IS NOT NULL;

-- Lock referred_by_bd_id once set (first referrer wins)
CREATE OR REPLACE FUNCTION public.lock_project_referrer()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.referred_by_bd_id IS NOT NULL AND NEW.referred_by_bd_id IS DISTINCT FROM OLD.referred_by_bd_id THEN
        NEW.referred_by_bd_id := OLD.referred_by_bd_id;
        NEW.referred_at := OLD.referred_at;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_project_referrer ON public.profiles;
CREATE TRIGGER trg_lock_project_referrer
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.lock_project_referrer();

-- 2. Confirmed platform service payments (excluding verification fee)
CREATE TABLE IF NOT EXISTS public.project_service_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'failed')),
    description TEXT,
    tx_hash TEXT,
    confirmed_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_service_payments_project_id
    ON public.project_service_payments (project_id);

ALTER TABLE public.project_service_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Projects can view own service payments" ON public.project_service_payments;
CREATE POLICY "Projects can view own service payments"
    ON public.project_service_payments
    FOR SELECT
    USING (auth.uid() = project_id);

-- 3. Idempotent BD Commission Ledger
CREATE TABLE IF NOT EXISTS public.bd_commission_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bd_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (
        type IN ('token_upfront', 'verification_fee_pct', 'token_after_spend', 'service_spend_pct')
    ),
    amount NUMERIC(18, 4) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL CHECK (currency IN ('HPLUG', 'USD')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid')),
    source_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    hold_until TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    paid_note TEXT
);

-- Guarantees idempotency: re-running ledger logic never duplicates entries
CREATE UNIQUE INDEX IF NOT EXISTS idx_bd_commission_ledger_idempotency
    ON public.bd_commission_ledger (project_id, type, source_key);

CREATE INDEX IF NOT EXISTS idx_bd_commission_ledger_bd_id
    ON public.bd_commission_ledger (bd_id);

CREATE INDEX IF NOT EXISTS idx_bd_commission_ledger_status
    ON public.bd_commission_ledger (status);

ALTER TABLE public.bd_commission_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "BDs can view own commission ledger" ON public.bd_commission_ledger;
CREATE POLICY "BDs can view own commission ledger"
    ON public.bd_commission_ledger
    FOR SELECT
    USING (auth.uid() = bd_id);
