-- Allow admins to waive verification payment for a project by email so they can submit details without payment
ALTER TABLE public.project_verifications
    ADD COLUMN IF NOT EXISTS payment_waived BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS waived_by_email TEXT,
    ADD COLUMN IF NOT EXISTS waived_at TIMESTAMPTZ;
