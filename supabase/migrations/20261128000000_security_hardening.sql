-- Security & RLS Hardening Migration
-- 1. Single-use nonces for wallet authentication
CREATE TABLE IF NOT EXISTS wallet_nonces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nonce TEXT NOT NULL UNIQUE,
    wallet_address TEXT NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wallet_nonces_address_expires
    ON wallet_nonces (wallet_address, expires_at);

ALTER TABLE wallet_nonces ENABLE ROW LEVEL SECURITY;
-- No client policies on wallet_nonces: accessed strictly via Edge Functions using service_role.

-- 2. Ensure missing job columns exist in schema
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS is_high_demand BOOLEAN DEFAULT FALSE;

-- 3. Tighten INSERT RLS policies so actors cannot spoof ownership
DROP POLICY IF EXISTS "Users can create gigs." ON gigs;
CREATE POLICY "Users can create gigs."
    ON gigs FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "project can insert jobs." ON jobs;
CREATE POLICY "project can insert jobs."
    ON jobs FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = project_id);

DROP POLICY IF EXISTS "Users can create conversations." ON conversations;
CREATE POLICY "Users can create conversations."
    ON conversations FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = participant1_id OR auth.uid() = participant2_id);

-- 4. Restrict notification inserts to verified relationships involving auth.uid()
DROP POLICY IF EXISTS "Authenticated users can insert notifications." ON notifications;
CREATE POLICY "Users can notify connected counterparties."
    ON notifications FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() <> user_id
        AND (
            EXISTS (
                SELECT 1 FROM applications a
                WHERE a.applicant_id = auth.uid() AND a.project_id = notifications.user_id
            )
            OR EXISTS (
                SELECT 1 FROM conversations c
                WHERE (c.participant1_id = auth.uid() AND c.participant2_id = notifications.user_id)
                   OR (c.participant2_id = auth.uid() AND c.participant1_id = notifications.user_id)
            )
            OR EXISTS (
                SELECT 1 FROM follows f
                WHERE (f.follower_id = auth.uid() AND f.following_id = notifications.user_id)
                   OR (f.following_id = auth.uid() AND f.follower_id = notifications.user_id)
            )
        )
    );

-- 5. Prevent applicants from modifying application status (only project_id owner may change status)
DROP POLICY IF EXISTS "Applicants and owners can update status" ON applications;
DROP POLICY IF EXISTS "Users can update their own applications" ON applications;

CREATE POLICY "Project owners can update application status"
    ON applications FOR UPDATE
    TO authenticated
    USING (auth.uid() = project_id)
    WITH CHECK (auth.uid() = project_id);

CREATE POLICY "Applicants can update their own application details"
    ON applications FOR UPDATE
    TO authenticated
    USING (auth.uid() = applicant_id)
    WITH CHECK (auth.uid() = applicant_id);

CREATE OR REPLACE FUNCTION enforce_application_status_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status
       AND auth.role() <> 'service_role'
       AND auth.uid() IS DISTINCT FROM OLD.project_id THEN
        RAISE EXCEPTION 'Only the project owner can update application status';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_application_status_owner ON applications;
CREATE TRIGGER trg_enforce_application_status_owner
    BEFORE UPDATE ON applications
    FOR EACH ROW
    EXECUTE FUNCTION enforce_application_status_owner();

-- 6. Tighten storage upload policies (require authenticated user + owner-prefixed path)
DROP POLICY IF EXISTS "Anyone can upload an avatar." ON storage.objects;
CREATE POLICY "Authenticated users can upload their own avatar."
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Anyone can upload a banner." ON storage.objects;
CREATE POLICY "Authenticated users can upload their own banner."
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'banners'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Anyone can upload a resume." ON storage.objects;
CREATE POLICY "Authenticated users can upload their own resume."
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'resumes'
        AND (
            (storage.foldername(name))[1] = auth.uid()::text
            OR name LIKE 'resumes/' || auth.uid()::text || '-%'
        )
    );
