-- Per-IP rate-limit state for public /verify-bd lookups
CREATE TABLE IF NOT EXISTS public.bd_verify_rate_limits (
    ip_hash TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
    request_count INTEGER NOT NULL DEFAULT 1
);

ALTER TABLE public.bd_verify_rate_limits ENABLE ROW LEVEL SECURITY;
