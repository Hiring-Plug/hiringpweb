import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.hiringplug.xyz',
  'https://hiringplug.xyz',
];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...DEFAULT_ALLOWED_ORIGINS, ...extra];
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed =
    origin && (LOCALHOST_ORIGIN_RE.test(origin) || getAllowedOrigins().includes(origin));
  return {
    'Access-Control-Allow-Origin': allowed ? origin! : DEFAULT_ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  // 1. Enforce authentication (reject unauthenticated or expired sessions with 401)
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse(
      { error: 'Authentication required. Please sign in to apply.', code: 'UNAUTHORIZED' },
      401,
      corsHeaders,
    );
  }

  const token = authHeader.slice(7).trim();
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user) {
    return jsonResponse(
      { error: 'Your session has expired. Please sign in again to apply.', code: 'SESSION_EXPIRED' },
      401,
      corsHeaders,
    );
  }

  try {
    // Verify active profile is 'talent'
    const { data: applicantProfile } = await supabaseAdmin
      .from('profiles')
      .select('role, account_type, active_profile')
      .eq('id', user.id)
      .maybeSingle();

    const activeProfile =
      applicantProfile?.active_profile ||
      applicantProfile?.role ||
      user.user_metadata?.active_profile ||
      user.user_metadata?.role ||
      'talent';

    if (activeProfile !== 'talent') {
      return jsonResponse(
        { error: 'Only active talent profiles can apply to jobs. Switch to your Talent profile first.', code: 'TALENT_PROFILE_REQUIRED' },
        403,
        corsHeaders,
      );
    }

    const body = await req.json();
    const jobId = typeof body?.jobId === 'string' ? body.jobId.trim() : '';
    const coverLetter = typeof body?.coverLetter === 'string' ? body.coverLetter.trim() : '';
    const resumeUrl = typeof body?.resumeUrl === 'string' && body.resumeUrl.trim() ? body.resumeUrl.trim() : null;

    if (!jobId) {
      return jsonResponse({ error: 'Job ID is required.', code: 'INVALID_JOB' }, 400, corsHeaders);
    }

    // 2. Verify job exists and is still open
    const { data: job, error: jobErr } = await supabaseAdmin
      .from('jobs')
      .select('id, title, project_id, status')
      .eq('id', jobId)
      .maybeSingle();

    if (jobErr) throw jobErr;
    if (!job) {
      return jsonResponse({ error: 'Job not found.', code: 'JOB_NOT_FOUND' }, 404, corsHeaders);
    }

    if (job.status && job.status !== 'open') {
      return jsonResponse(
        { error: 'This job has been closed and is no longer accepting applications.', code: 'JOB_CLOSED' },
        409,
        corsHeaders,
      );
    }

    if (job.project_id === user.id) {
      return jsonResponse(
        { error: 'You cannot apply to your own job posting.', code: 'OWNER_CANNOT_APPLY' },
        400,
        corsHeaders,
      );
    }

    // 3. Prevent duplicate applications
    const { data: existingApp, error: dupErr } = await supabaseAdmin
      .from('applications')
      .select('id')
      .eq('job_id', jobId)
      .eq('applicant_id', user.id)
      .maybeSingle();

    if (dupErr) throw dupErr;
    if (existingApp) {
      return jsonResponse(
        { error: 'You have already applied to this job.', code: 'ALREADY_APPLIED' },
        409,
        corsHeaders,
      );
    }

    // 4. Insert application
    const { data: application, error: insertErr } = await supabaseAdmin
      .from('applications')
      .insert([{
        job_id: jobId,
        applicant_id: user.id,
        project_id: job.project_id,
        job_title: job.title,
        cover_letter: coverLetter,
        resume_url: resumeUrl,
        job_type: 'job',
        status: 'pending',
      }])
      .select()
      .single();

    if (insertErr) throw insertErr;

    return jsonResponse({ success: true, application }, 201, corsHeaders);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to submit application';
    console.error('[apply-job] Error:', message);
    return jsonResponse({ error: message }, 400, corsHeaders);
  }
});
