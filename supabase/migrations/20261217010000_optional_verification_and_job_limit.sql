-- Optional verification status ('unverified' + last_step) & free project job posting limit

ALTER TABLE public.project_verifications
    DROP CONSTRAINT IF EXISTS project_verifications_status_check;

ALTER TABLE public.project_verifications
    ADD CONSTRAINT project_verifications_status_check CHECK (
        status IN ('unverified', 'draft', 'awaiting_payment', 'paid', 'pending_review', 'verified', 'rejected')
    );

ALTER TABLE public.project_verifications
    ALTER COLUMN status SET DEFAULT 'unverified';

ALTER TABLE public.project_verifications
    ADD COLUMN IF NOT EXISTS last_step INTEGER NOT NULL DEFAULT 0;

-- Track cumulative job posts per project (deleting or closing does NOT free a slot)
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS total_jobs_posted INTEGER NOT NULL DEFAULT 0;

-- Backfill existing counts from jobs table; existing projects with > 3 keep their jobs
UPDATE public.profiles p
SET total_jobs_posted = COALESCE((
    SELECT COUNT(*)::INTEGER
    FROM public.jobs j
    WHERE j.project_id = p.id
), 0)
WHERE p.role = 'project';

-- Increment total_jobs_posted on every INSERT into jobs (never decrement on DELETE or close)
CREATE OR REPLACE FUNCTION public.increment_project_total_jobs_posted()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.project_id IS NOT NULL THEN
        UPDATE public.profiles
        SET total_jobs_posted = COALESCE(total_jobs_posted, 0) + 1
        WHERE id = NEW.project_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_increment_project_total_jobs_posted ON public.jobs;
CREATE TRIGGER trg_increment_project_total_jobs_posted
    AFTER INSERT ON public.jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.increment_project_total_jobs_posted();
