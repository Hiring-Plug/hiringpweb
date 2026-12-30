import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

// Mirrored from src/config/verificationConfig.js (JOB_POST_LIMITS)
const JOB_POST_LIMITS = {
  FREE_PROJECT_MAX_JOBS: 3,
  COUNT_DELETED_AND_CLOSED: true,
};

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

async function broadcastNewJobEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  posterUserId: string,
  job: Record<string, unknown>,
) {
  try {
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const fromAddress = Deno.env.get('RESEND_FROM_EMAIL') || 'Hiring Plug <notifications@hiringplug.xyz>';
    const appBaseUrl = (Deno.env.get('APP_BASE_URL') || Deno.env.get('APP_URL') || 'https://www.hiringplug.xyz').replace(/\/+$/, '');

    const title = String(job.title || 'New Role');
    const company = String(job.company || 'A Hiring Plug Project');
    const location = String(job.location || 'Remote');
    const type = String(job.type || 'full-time');
    const jobUrl = `${appBaseUrl}/app/jobs/${job.id}`;

    const subject = `New Job Posted: ${title} at ${company}`;
    const text = `${company} just posted a new role on Hiring Plug:\n\n${title} (${type} • ${location})\n\nView & apply: ${jobUrl}`;
    const html = `
      <div style="font-family: sans-serif; color: #222; max-width: 540px; margin: 0 auto;">
        <h2 style="color: #ED5000;">New Job Opportunity</h2>
        <p><strong>${company}</strong> just posted a new role on Hiring Plug:</p>
        <div style="background: #f5f5f5; padding: 14px 16px; border-radius: 8px; margin: 14px 0;">
          <strong style="font-size: 16px;">${title}</strong><br/>
          <span style="color: #555; font-size: 13px;">${type} &bull; ${location}</span>
        </div>
        <a href="${jobUrl}" style="background: #ED5000; color: #fff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
          View Job
        </a>
      </div>
    `;

    // Collect deliverable emails ONLY for Talent accounts (never send to project or bd-only accounts)
    const { data: talentProfiles, error: talentErr } = await supabaseAdmin
      .from('profiles')
      .select('id, role, account_type')
      .or('account_type.eq.talent,and(account_type.is.null,role.eq.talent)');

    if (talentErr) throw talentErr;

    const talentIds = new Set(
      (talentProfiles || [])
        .filter((p: { role?: string; account_type?: string }) => {
          const acctType = p.account_type || p.role;
          return acctType === 'talent';
        })
        .map((p: { id: string }) => p.id),
    );

    if (talentIds.size === 0) return;

    const recipients: string[] = [];
    let page = 1;
    const perPage = 200;
    while (true) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
      if (error) throw error;
      const users = data?.users || [];
      for (const u of users) {
        if (u.id === posterUserId) continue;
        if (!talentIds.has(u.id)) continue;
        if (u.user_metadata?.account_type === 'project' || u.user_metadata?.role === 'project') continue;
        if (!u.email || u.email.endsWith('@wallet.local')) continue;
        recipients.push(u.email);
      }
      if (users.length < perPage) break;
      page += 1;
    }

    if (recipients.length === 0) return;

    if (!resendApiKey) {
      console.log(`[MOCK NEW_JOB BROADCAST] Recipients=${recipients.length}, Subject=${subject}`);
      return;
    }

    // Send via Resend batch API (100 emails per batch) so each user gets an individual email
    for (let i = 0; i < recipients.length; i += 100) {
      const chunk = recipients.slice(i, i + 100).map((to) => ({
        from: fromAddress,
        to,
        subject,
        html,
        text,
      }));
      const res = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify(chunk),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.error('[create-job] Resend batch error:', res.status, errBody);
      }
    }
  } catch (err) {
    console.error('[create-job] Broadcast new job email failed:', err);
  }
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

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Authentication required.' }, 401, corsHeaders);
  }

  const token = authHeader.slice(7).trim();
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user) {
    return jsonResponse({ error: 'Invalid or expired session.' }, 401, corsHeaders);
  }

  try {
    const [{ data: profile }, { data: verification }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, role, account_type, active_profile, total_jobs_posted')
        .eq('id', user.id)
        .maybeSingle(),
      supabaseAdmin
        .from('project_verifications')
        .select('status')
        .eq('project_id', user.id)
        .maybeSingle(),
    ]);

    const adminEmails = (Deno.env.get('ADMIN_EMAILS') || '')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const isAdmin = Boolean(user.email && adminEmails.includes(user.email.toLowerCase()));
    const activeProfile =
      profile?.active_profile ||
      profile?.account_type ||
      profile?.role ||
      user.user_metadata?.role;
    const isProject = activeProfile === 'project';
    if (!isProject && !isAdmin) {
      return jsonResponse({ error: 'Only project or admin accounts can post jobs.' }, 403, corsHeaders);
    }

    const isVerified = isAdmin || verification?.status === 'verified';

    let usedCount = 0;
    if (JOB_POST_LIMITS.COUNT_DELETED_AND_CLOSED) {
      const { count: existingCount } = await supabaseAdmin
        .from('jobs')
        .select('*', { count: 'exact', head: true })
        .eq('project_id', user.id);
      usedCount = Math.max(Number(profile?.total_jobs_posted) || 0, existingCount || 0);
    } else {
      const { count: openCount } = await supabaseAdmin
        .from('jobs')
        .select('*', { count: 'exact', head: true })
        .eq('project_id', user.id)
        .eq('status', 'open');
      usedCount = openCount || 0;
    }

    if (!isVerified && usedCount >= JOB_POST_LIMITS.FREE_PROJECT_MAX_JOBS) {
      return jsonResponse(
        {
          error: `You've used your ${JOB_POST_LIMITS.FREE_PROJECT_MAX_JOBS} free job posts. Verify your project to post more.`,
          code: 'JOB_POST_LIMIT_REACHED',
          used: usedCount,
          limit: JOB_POST_LIMITS.FREE_PROJECT_MAX_JOBS,
        },
        403,
        corsHeaders,
      );
    }

    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return jsonResponse({ error: 'Job title is required.' }, 400, corsHeaders);
    }

    const jobPayload = {
      title,
      type: typeof body?.type === 'string' ? body.type.trim() : 'full-time',
      location: typeof body?.location === 'string' ? body.location.trim() : 'Remote',
      category: typeof body?.category === 'string' ? body.category.trim() : 'DeFi',
      salary_range: typeof body?.salary_range === 'string' ? body.salary_range.trim() : '',
      description: typeof body?.description === 'string' ? body.description : '',
      requirements: typeof body?.requirements === 'string' ? body.requirements : '',
      logo_url: typeof body?.logo_url === 'string' ? body.logo_url : '',
      project_id: user.id,
      company: typeof body?.company === 'string' && body.company.trim()
        ? body.company.trim()
        : 'Hiring Partner',
      status: body?.status === 'draft' ? 'draft' : 'open',
      external_platform: typeof body?.external_platform === 'string' && body.external_platform.trim()
        ? body.external_platform.trim()
        : null,
      external_apply_url: typeof body?.external_apply_url === 'string' && body.external_apply_url.trim()
        ? body.external_apply_url.trim()
        : null,
      is_high_demand: Boolean(body?.is_high_demand),
      clicks_count: 0,
      tags: Array.isArray(body?.tags) ? body.tags : [],
    };

    const { data: createdJob, error: insertErr } = await supabaseAdmin
      .from('jobs')
      .insert([jobPayload])
      .select('*')
      .single();

    if (insertErr) throw insertErr;

    if (createdJob.status === 'open') {
      await broadcastNewJobEmail(supabaseAdmin, user.id, createdJob);
    }

    return jsonResponse(
      {
        job: createdJob,
        used: usedCount + 1,
        limit: JOB_POST_LIMITS.FREE_PROJECT_MAX_JOBS,
        is_verified: isVerified,
      },
      201,
      corsHeaders,
    );
  } catch (err) {
    console.error('create-job error:', err);
    return jsonResponse({ error: 'Internal server error.' }, 500, corsHeaders);
  }
});
