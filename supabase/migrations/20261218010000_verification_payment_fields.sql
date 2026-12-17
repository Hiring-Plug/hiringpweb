-- Add on-chain payment tracking fields and unique transaction hash constraint
ALTER TABLE public.project_verifications
    ADD COLUMN IF NOT EXISTS payment_tx_hash TEXT,
    ADD COLUMN IF NOT EXISTS payment_token TEXT,
    ADD COLUMN IF NOT EXISTS payment_amount_token TEXT,
    ADD COLUMN IF NOT EXISTS payment_amount_cents INTEGER,
    ADD COLUMN IF NOT EXISTS payment_chain TEXT DEFAULT 'bsc';

-- Prevent any transaction hash from being reused across any project (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS idx_project_verifications_unique_tx_hash
    ON public.project_verifications (LOWER(payment_tx_hash))
    WHERE payment_tx_hash IS NOT NULL;
