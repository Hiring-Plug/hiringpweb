-- Ensure views_count exists and allow visitors (anon & authenticated) to increment it safely via RPC
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS views_count INTEGER NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.increment_profile_views(target_profile_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    new_count INTEGER;
BEGIN
    UPDATE public.profiles
    SET views_count = COALESCE(views_count, 0) + 1
    WHERE id = target_profile_id
    RETURNING views_count INTO new_count;

    RETURN COALESCE(new_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.increment_profile_views(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_profile_views(UUID) TO anon, authenticated;
