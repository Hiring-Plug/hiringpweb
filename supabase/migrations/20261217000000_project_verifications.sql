-- Project Paid Verification schema
CREATE TABLE IF NOT EXISTS public.project_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (
        status IN ('draft', 'awaiting_payment', 'paid', 'pending_review', 'verified', 'rejected')
    ),

    -- 4 Verification Steps (format-validated, never auto-confirmed as verified)
    domain TEXT,
    domain_skipped BOOLEAN NOT NULL DEFAULT FALSE,

    x_account TEXT,
    x_skipped BOOLEAN NOT NULL DEFAULT FALSE,

    founder_linkedin TEXT,
    founder_skipped BOOLEAN NOT NULL DEFAULT FALSE,

    token_contract TEXT,
    contract_skipped BOOLEAN NOT NULL DEFAULT FALSE,

    -- Server-calculated pricing (cents)
    base_fee_cents INTEGER NOT NULL DEFAULT 1900,
    skip_fee_cents INTEGER NOT NULL DEFAULT 750,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    total_fee_cents INTEGER NOT NULL DEFAULT 1900,

    -- Lifecycle timestamps & review notes
    paid_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_verifications_project_id
    ON public.project_verifications(project_id);

CREATE INDEX IF NOT EXISTS idx_project_verifications_status
    ON public.project_verifications(status);

-- Automatically maintain updated_at
CREATE OR REPLACE FUNCTION public.set_project_verifications_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_project_verifications_updated_at ON public.project_verifications;
CREATE TRIGGER trg_project_verifications_updated_at
    BEFORE UPDATE ON public.project_verifications
    FOR EACH ROW
    EXECUTE FUNCTION public.set_project_verifications_updated_at();

-- Row Level Security:
-- Public profiles can read verification status & provided checks.
-- All writes are performed exclusively by the project-verification Edge Function (service_role)
-- so clients cannot tamper with fees or verification status.
ALTER TABLE public.project_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view project verifications" ON public.project_verifications;
CREATE POLICY "Public can view project verifications"
    ON public.project_verifications
    FOR SELECT
    USING (true);
