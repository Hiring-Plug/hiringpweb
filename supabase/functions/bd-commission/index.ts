import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

// Mirrored from src/config/bdConfig.js
const BD_CONFIG = {
  TOKEN_SYMBOL: 'HPLUG',
  TOKEN_UPFRONT_AMOUNT: 50,
  TOKEN_UPFRONT_HOLD_DAYS: 7,
  VERIFICATION_FEE_PCT: 10,
  TOKEN_AFTER_SPEND_AMOUNT: 150,
  SPEND_THRESHOLD_CENTS: 30000, // $300.00
  SERVICE_SPEND_PCT: 10,
  SERVICE_SPEND_WINDOW_MONTHS: 3,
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

function isAdminEmail(email: string | undefined): boolean {
  if (!email) return false;
  const list = (Deno.env.get('ADMIN_EMAILS') || '')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
) {
  let page = 1;
  const perPage = 200;
  const target = email.trim().toLowerCase();
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    const match = users.find((u: { email?: string }) => u.email?.toLowerCase() === target);
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function addMonthsDate(baseIso: string, months: number): Date {
  const d = new Date(baseIso);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = 'HP';
  for (const b of bytes) {
    code += chars[b % chars.length];
  }
  return code;
}

function getLiveSettings(supabaseAdmin: ReturnType<typeof createClient>) {
  return _getLiveSettings(supabaseAdmin);
}

// Mirrored from src/utils/bdChannels.js
function stripTrackingAndSlashes(value: string): string {
  return value.replace(/[?#].*$/, '').replace(/\/+$/, '').trim();
}

function normalizeBdChannel(
  type: 'telegram' | 'x' | 'discord' | 'email',
  rawValue: unknown,
): string | null {
  if (rawValue === null || rawValue === undefined) return null;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;

  const cleaned = stripTrackingAndSlashes(trimmed).toLowerCase();
  if (!cleaned) return null;

  switch (type) {
    case 'telegram': {
      let handle = cleaned.startsWith('telegram:') ? cleaned.slice('telegram:'.length) : cleaned;
      handle = handle
        .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|telegram\.dog)\//, '')
        .replace(/^(www\.)?(t\.me|telegram\.me|telegram\.dog)\//, '')
        .replace(/^@+/, '')
        .replace(/^\/+|\/+$/g, '')
        .trim();
      return handle ? `telegram:${handle}` : null;
    }
    case 'x': {
      let handle = cleaned.startsWith('x:')
        ? cleaned.slice('x:'.length)
        : cleaned.startsWith('twitter:')
          ? cleaned.slice('twitter:'.length)
          : cleaned;
      handle = handle
        .replace(/^https?:\/\/(www\.|mobile\.)?(x\.com|twitter\.com)\//, '')
        .replace(/^(www\.|mobile\.)?(x\.com|twitter\.com)\//, '')
        .replace(/^@+/, '')
        .replace(/^\/+|\/+$/g, '')
        .trim();
      return handle ? `x:${handle}` : null;
    }
    case 'discord': {
      let handle = cleaned.startsWith('discord:') ? cleaned.slice('discord:'.length) : cleaned;
      handle = handle.replace(/^@+/, '').replace(/^\/+|\/+$/g, '').trim();
      return handle || null;
    }
    case 'email': {
      const email = cleaned.replace(/^mailto:/, '').replace(/\/+$/, '').trim();
      return email || null;
    }
  }
}

async function logBdVerificationEvent(
  supabaseAdmin: ReturnType<typeof createClient>,
  params: {
    bdUserId: string;
    actorUserId?: string | null;
    actorEmail?: string | null;
    action: string;
    previousStatus?: string | null;
    newStatus?: string | null;
    details?: Record<string, unknown>;
  },
) {
  const { error } = await supabaseAdmin.from('bd_verification_logs').insert([{
    bd_user_id: params.bdUserId,
    actor_user_id: params.actorUserId ?? null,
    actor_email: params.actorEmail ?? null,
    action: params.action,
    previous_status: params.previousStatus ?? null,
    new_status: params.newStatus ?? null,
    details: params.details ?? {},
  }]);
  if (error) {
    console.error('[bd-commission] Failed to write verification log:', error);
  }
}

async function _getLiveSettings(supabaseAdmin: ReturnType<typeof createClient>) {
  const { data } = await supabaseAdmin
    .from('platform_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();

  return {
    base_fee_cents: data?.base_fee_cents ?? 1900,
    skip_fee_cents: data?.skip_fee_cents ?? 750,
    spend_threshold_cents: data?.spend_threshold_cents ?? BD_CONFIG.SPEND_THRESHOLD_CENTS,
    token_upfront_hold_days: data?.token_upfront_hold_days ?? BD_CONFIG.TOKEN_UPFRONT_HOLD_DAYS,
    auto_approve_bds: Boolean(data?.auto_approve_bds),
  };
}

async function sendProjectOutcomeEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  projectId: string,
  outcome: 'approved' | 'rejected',
  reason = '',
) {
  try {
    const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(projectId);
    const toEmail = userRes?.user?.email;
    if (!toEmail || toEmail.endsWith('@wallet.local')) return;

    const { data: proj } = await supabaseAdmin
      .from('profiles')
      .select('full_name, username')
      .eq('id', projectId)
      .maybeSingle();

    const projectName = proj?.full_name || proj?.username || 'Your Project';
    const appUrl = (Deno.env.get('APP_URL')?.trim() || 'https://www.hiringplug.xyz').replace(/\/+$/, '');
    const subject =
      outcome === 'approved'
        ? `Project Verified: ${projectName}`
        : `Verification Update: ${projectName}`;

    const text =
      outcome === 'approved'
        ? `Congratulations! ${projectName} has been verified on Hiring Plug. Your gold checkmark and verified checks badge are now live, and unlimited job postings are unlocked.\n\nView your profile: ${appUrl}/app/profile`
        : `Your verification submission for ${projectName} was not approved.${reason ? `\n\nReason: ${reason}` : ''}\n\nPlease review and contact support or update your details: ${appUrl}/app/verification`;

    const html =
      outcome === 'approved'
        ? `<div style="font-family:sans-serif;color:#222;max-width:540px;margin:0 auto;">
            <h2 style="color:#ED5000;">Project Verified!</h2>
            <p><strong>${projectName}</strong> has been verified on Hiring Plug.</p>
            <p>Your gold verification checkmark and verified checks badge are now live, and unlimited job postings are unlocked.</p>
            <p><a href="${appUrl}/app/profile" style="background:#ED5000;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;">View Company Profile</a></p>
          </div>`
        : `<div style="font-family:sans-serif;color:#222;max-width:540px;margin:0 auto;">
            <h2 style="color:#ef4444;">Verification Not Approved</h2>
            <p>Your verification submission for <strong>${projectName}</strong> was rejected.</p>
            ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ''}
            <p><a href="${appUrl}/app/verification" style="background:#ED5000;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;">View Verification</a></p>
          </div>`;

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
      console.log(`[MOCK PROJECT EMAIL] To=${toEmail}, Subject=${subject}, Outcome=${outcome}`);
      return;
    }

    const fromAddress = Deno.env.get('RESEND_FROM_EMAIL') || 'Hiring Plug <notifications@hiringplug.xyz>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({ from: fromAddress, to: toEmail, subject, html, text }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[bd-commission] Project outcome email error:', res.status, errBody);
    }
  } catch (err) {
    console.error('[bd-commission] Failed to send project outcome email:', err);
  }
}

async function insertLedgerIdempotent(
  supabaseAdmin: ReturnType<typeof createClient>,
  entry: Record<string, unknown>,
) {
  const { error } = await supabaseAdmin
    .from('bd_commission_ledger')
    .upsert(entry, {
      onConflict: 'project_id,type,source_key',
      ignoreDuplicates: true,
    });
  if (error) throw error;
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
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    // --- ACCOUNT PROFILE DISCOVERY, SWITCHER & BD SETUP ---
    if (action === 'get_account_profiles') {
      const [{ data: prof }, { data: bdRow }] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, role, account_type, active_profile, username, full_name, bd_referral_code, bd_wallet_address')
          .eq('id', user.id)
          .maybeSingle(),
        supabaseAdmin
          .from('bd_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      const accountType = prof?.account_type || prof?.role || user.user_metadata?.role || 'talent';
      const hasProject = accountType === 'project';
      const hasTalent = !hasProject && accountType === 'talent';
      const hasBd = !hasProject && Boolean(bdRow || accountType === 'bd');
      const activeProfile = hasProject
        ? 'project'
        : (prof?.active_profile || (hasBd && !hasTalent ? 'bd' : 'talent'));

      return jsonResponse({
        account_type: accountType,
        active_profile: activeProfile,
        has_talent: hasTalent,
        has_bd: hasBd,
        has_project: hasProject,
        bd_profile: bdRow || null,
      }, 200, corsHeaders);
    }

    if (action === 'switch_active_profile') {
      const target = body?.targetProfile === 'bd' ? 'bd' : body?.targetProfile === 'talent' ? 'talent' : '';
      if (!target) {
        return jsonResponse({ error: 'Invalid target profile.' }, 400, corsHeaders);
      }

      const [{ data: prof }, { data: bdRow }] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, role, account_type, active_profile')
          .eq('id', user.id)
          .maybeSingle(),
        supabaseAdmin
          .from('bd_profiles')
          .select('id, status')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      const accountType = prof?.account_type || prof?.role || user.user_metadata?.role || 'talent';
      if (accountType === 'project') {
        return jsonResponse({ error: 'Project accounts cannot switch profiles.' }, 403, corsHeaders);
      }

      if (target === 'bd' && !bdRow && accountType !== 'bd') {
        return jsonResponse({ error: 'No BD profile is linked to this account.' }, 403, corsHeaders);
      }
      if (target === 'talent' && accountType !== 'talent') {
        return jsonResponse({ error: 'This BD-only account does not have a Talent profile.' }, 403, corsHeaders);
      }

      const { error: upErr } = await supabaseAdmin
        .from('profiles')
        .update({ active_profile: target })
        .eq('id', user.id);
      if (upErr) throw upErr;

      await supabaseAdmin.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...user.user_metadata,
          active_profile: target,
        },
      });

      return jsonResponse({ active_profile: target }, 200, corsHeaders);
    }

    if (action === 'complete_bd_setup') {
      const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
      const walletAddress = typeof body?.walletAddress === 'string' ? body.walletAddress.trim() : '';
      const termsAccepted = Boolean(body?.termsAccepted);

      if (!displayName || displayName.length < 2) {
        return jsonResponse({ error: 'Please enter your name or partner display name.' }, 400, corsHeaders);
      }
      if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
        return jsonResponse({ error: 'Please enter a valid 0x BSC wallet address.' }, 400, corsHeaders);
      }
      if (!termsAccepted) {
        return jsonResponse({ error: 'You must accept the BD partner terms to continue.' }, 400, corsHeaders);
      }

      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, role, account_type, bd_referral_code')
        .eq('id', user.id)
        .maybeSingle();

      const accountType = prof?.account_type || prof?.role || user.user_metadata?.role;
      if (accountType === 'project') {
        return jsonResponse(
          { error: 'This email is registered as a project. Please use a different email for a BD profile.' },
          403,
          corsHeaders,
        );
      }

      const [{ data: existingBd }, liveSettings] = await Promise.all([
        supabaseAdmin
          .from('bd_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
        getLiveSettings(supabaseAdmin),
      ]);

      const nowIso = new Date().toISOString();
      const referralCode = existingBd?.referral_code || prof?.bd_referral_code || generateReferralCode();
      const currentVerifStatus = existingBd?.verification_status || 'pending';
      const nextVerifStatus =
        currentVerifStatus === 'pending' && liveSettings.auto_approve_bds
          ? 'approved'
          : currentVerifStatus;

      const { data: savedBd, error: bdErr } = await supabaseAdmin
        .from('bd_profiles')
        .upsert({
          user_id: user.id,
          display_name: displayName,
          referral_code: referralCode,
          wallet_address: walletAddress,
          status: 'active',
          verification_status: nextVerifStatus,
          terms_accepted_at: existingBd?.terms_accepted_at || nowIso,
          updated_at: nowIso,
        }, { onConflict: 'user_id' })
        .select('*')
        .single();

      if (bdErr) throw bdErr;

      if (currentVerifStatus !== 'approved' && nextVerifStatus === 'approved') {
        await logBdVerificationEvent(supabaseAdmin, {
          bdUserId: user.id,
          actorUserId: user.id,
          actorEmail: 'system (auto-approve)',
          action: 'auto_approved',
          previousStatus: currentVerifStatus,
          newStatus: 'approved',
          details: { trigger: 'complete_bd_setup' },
        });
      }

      await supabaseAdmin
        .from('profiles')
        .update({
          active_profile: 'bd',
          bd_referral_code: referralCode,
          bd_wallet_address: walletAddress,
        })
        .eq('id', user.id);

      await supabaseAdmin.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...user.user_metadata,
          active_profile: 'bd',
          onboarding_completed: true,
        },
      });

      return jsonResponse({ bd_profile: savedBd, active_profile: 'bd' }, 200, corsHeaders);
    }

    // --- BD SELF-SERVICE ACTIONS ---
    if (action === 'bd_get_dashboard' || action === 'bd_update_wallet' || action === 'bd_update_channels') {
      const [{ data: baseProfile, error: profErr }, { data: bdRow }] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, role, account_type, active_profile, username, bd_referral_code, bd_wallet_address')
          .eq('id', user.id)
          .maybeSingle(),
        supabaseAdmin
          .from('bd_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (profErr) throw profErr;

      const accountType = baseProfile?.account_type || baseProfile?.role || user.user_metadata?.role;
      const activeProfile = baseProfile?.active_profile || accountType;
      const hasBd = accountType !== 'project' && Boolean(bdRow || accountType === 'bd');

      if (!hasBd || activeProfile !== 'bd') {
        return jsonResponse(
          { error: 'BD access requires an active BD profile.' },
          403,
          corsHeaders,
        );
      }

      let referralCode = bdRow?.referral_code || baseProfile?.bd_referral_code || '';
      if (!referralCode) {
        referralCode = generateReferralCode();
        await supabaseAdmin
          .from('bd_profiles')
          .upsert({
            user_id: user.id,
            referral_code: referralCode,
            wallet_address: baseProfile?.bd_wallet_address || null,
            status: 'active',
          }, { onConflict: 'user_id' });
        await supabaseAdmin
          .from('profiles')
          .update({ bd_referral_code: referralCode })
          .eq('id', user.id);
      }

      if (action === 'bd_update_wallet') {
        const wallet = typeof body?.walletAddress === 'string' ? body.walletAddress.trim() : '';
        if (wallet && !/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
          return jsonResponse({ error: 'Enter a valid EVM/BSC wallet address (0x...).' }, 400, corsHeaders);
        }
        const [{ error: upBdErr }, { error: upProfErr }] = await Promise.all([
          supabaseAdmin
            .from('bd_profiles')
            .update({ wallet_address: wallet || null, updated_at: new Date().toISOString() })
            .eq('user_id', user.id),
          supabaseAdmin
            .from('profiles')
            .update({ bd_wallet_address: wallet || null })
            .eq('id', user.id),
        ]);
        if (upBdErr) throw upBdErr;
        if (upProfErr) throw upProfErr;
      }

      if (action === 'bd_update_channels') {
        const telegram = normalizeBdChannel('telegram', body?.telegram);
        const x = normalizeBdChannel('x', body?.x);
        const discord = normalizeBdChannel('discord', body?.discord);
        const email = normalizeBdChannel('email', body?.email);

        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonResponse({ error: 'Please enter a valid email address.' }, 400, corsHeaders);
        }

        const checks: Array<{ col: string; label: string; val: string | null }> = [
          { col: 'telegram_channel', label: 'Telegram', val: telegram },
          { col: 'x_channel', label: 'X', val: x },
          { col: 'discord_channel', label: 'Discord', val: discord },
          { col: 'email_channel', label: 'Email', val: email },
        ];

        for (const item of checks) {
          if (!item.val) continue;
          const { data: conflict, error: conflictErr } = await supabaseAdmin
            .from('bd_profiles')
            .select('user_id')
            .eq(item.col, item.val)
            .neq('user_id', user.id)
            .maybeSingle();
          if (conflictErr) throw conflictErr;
          if (conflict) {
            return jsonResponse(
              { error: `${item.label} channel "${item.val}" is already registered to another BD.` },
              409,
              corsHeaders,
            );
          }
        }

        const liveSettings = await getLiveSettings(supabaseAdmin);
        const prevStatus = bdRow?.verification_status || 'pending';
        const nextStatus =
          prevStatus === 'pending' && liveSettings.auto_approve_bds
            ? 'approved'
            : prevStatus;

        const { data: savedBd, error: saveErr } = await supabaseAdmin
          .from('bd_profiles')
          .upsert({
            user_id: user.id,
            referral_code: referralCode,
            telegram_channel: telegram,
            x_channel: x,
            discord_channel: discord,
            email_channel: email,
            verification_status: nextStatus,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' })
          .select('*')
          .single();

        if (saveErr) {
          if ((saveErr as { code?: string }).code === '23505') {
            return jsonResponse(
              { error: 'One of these official channels is already registered to another BD.' },
              409,
              corsHeaders,
            );
          }
          throw saveErr;
        }

        await logBdVerificationEvent(supabaseAdmin, {
          bdUserId: user.id,
          actorUserId: user.id,
          actorEmail: user.email || null,
          action: prevStatus !== 'approved' && nextStatus === 'approved' ? 'auto_approved' : 'channels_updated',
          previousStatus: prevStatus,
          newStatus: nextStatus,
          details: {
            telegram_channel: telegram,
            x_channel: x,
            discord_channel: discord,
            email_channel: email,
          },
        });

        return jsonResponse({ bd_profile: savedBd }, 200, corsHeaders);
      }

      const [{ data: updatedProfile }, { data: updatedBdRow }, { data: referredProjects }, { data: ledger }, liveSettings] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, username, bd_referral_code, bd_wallet_address')
          .eq('id', user.id)
          .maybeSingle(),
        supabaseAdmin
          .from('bd_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
        supabaseAdmin
          .from('profiles')
          .select('id, username, full_name, referred_at, cumulative_service_spend_cents, first_confirmed_payment_at')
          .eq('referred_by_bd_id', user.id)
          .order('referred_at', { ascending: false }),
        supabaseAdmin
          .from('bd_commission_ledger')
          .select('*, project:project_id(id, username, full_name)')
          .eq('bd_id', user.id)
          .order('created_at', { ascending: false }),
        getLiveSettings(supabaseAdmin),
      ]);

      const projIds = (referredProjects || []).map((p: { id: string }) => p.id);
      let verificationsByProject: Record<string, unknown> = {};
      if (projIds.length > 0) {
        const { data: verifRows } = await supabaseAdmin
          .from('project_verifications')
          .select('project_id, status, payment_amount_cents, total_fee_cents, paid_at')
          .in('project_id', projIds);
        for (const v of verifRows || []) {
          verificationsByProject[v.project_id] = v;
        }
      }

      const enrichedProjects = (referredProjects || []).map((p: Record<string, unknown>) => ({
        ...p,
        verification: verificationsByProject[String(p.id)] || null,
      }));

      return jsonResponse(
        {
          profile: updatedProfile,
          bd_profile: updatedBdRow,
          referred_projects: enrichedProjects,
          ledger: ledger || [],
          config: { ...BD_CONFIG, ...liveSettings },
        },
        200,
        corsHeaders,
      );
    }

    // --- ADMIN ACTIONS ---
    if (!isAdminEmail(user.email)) {
      return jsonResponse({ error: 'Admin access required.' }, 403, corsHeaders);
    }

    if (action === 'admin_list_verifications') {
      const { data: verifications, error: vErr } = await supabaseAdmin
        .from('project_verifications')
        .select('*, project:project_id(id, username, full_name, referred_by_bd_id, cumulative_service_spend_cents)')
        .order('updated_at', { ascending: false });
      if (vErr) throw vErr;

      const bdIds = Array.from(
        new Set((verifications || []).map((v: Record<string, unknown>) => (v.project as Record<string, unknown> | null)?.referred_by_bd_id).filter(Boolean)),
      ) as string[];

      let bdMap: Record<string, unknown> = {};
      if (bdIds.length > 0) {
        const { data: bds } = await supabaseAdmin
          .from('profiles')
          .select('id, username, bd_referral_code')
          .in('id', bdIds);
        for (const b of bds || []) {
          bdMap[b.id] = b;
        }
      }

      const enriched = (verifications || []).map((v: Record<string, unknown>) => {
        const proj = v.project as Record<string, unknown> | null;
        const bdId = proj?.referred_by_bd_id ? String(proj.referred_by_bd_id) : '';
        return {
          ...v,
          referring_bd: bdId ? bdMap[bdId] || null : null,
        };
      });

      return jsonResponse({ verifications: enriched }, 200, corsHeaders);
    }

    if (action === 'admin_waive_verification_payment') {
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@')) {
        return jsonResponse({ error: 'Please enter a valid project email address.' }, 400, corsHeaders);
      }

      const targetUser = await findAuthUserByEmail(supabaseAdmin, email);
      if (!targetUser) {
        return jsonResponse({ error: `No account found for ${email}.` }, 404, corsHeaders);
      }

      const { data: targetProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, role, username, full_name')
        .eq('id', targetUser.id)
        .maybeSingle();

      const isProject = targetUser.user_metadata?.role === 'project' || targetProfile?.role === 'project';
      if (!isProject) {
        return jsonResponse({ error: `${email} is not a project account.` }, 400, corsHeaders);
      }

      const { data: existingVerif } = await supabaseAdmin
        .from('project_verifications')
        .select('*')
        .eq('project_id', targetUser.id)
        .maybeSingle();

      const nowIso = new Date().toISOString();
      const nextStatus = existingVerif?.status === 'awaiting_payment'
        ? 'pending_review'
        : (existingVerif?.status || 'draft');

      const { data: saved, error: upErr } = await supabaseAdmin
        .from('project_verifications')
        .upsert({
          project_id: targetUser.id,
          status: nextStatus,
          payment_waived: true,
          waived_by_email: user.email || null,
          waived_at: nowIso,
          base_fee_cents: 0,
          skip_fee_cents: 0,
          total_fee_cents: 0,
        }, { onConflict: 'project_id' })
        .select('*')
        .single();

      if (upErr) throw upErr;
      return jsonResponse({ verification: saved, project_email: email }, 200, corsHeaders);
    }

    if (action === 'admin_approve_verification') {
      const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
      if (!projectId) {
        return jsonResponse({ error: 'projectId is required.' }, 400, corsHeaders);
      }

      const { data: verif, error: vErr } = await supabaseAdmin
        .from('project_verifications')
        .select('*')
        .eq('project_id', projectId)
        .maybeSingle();

      if (vErr) throw vErr;
      if (!verif) {
        return jsonResponse({ error: 'Verification not found.' }, 404, corsHeaders);
      }

      if (!['paid', 'pending_review', 'verified'].includes(verif.status) && !verif.payment_waived) {
        return jsonResponse(
          { error: 'Verification payment must be confirmed before approval.' },
          400,
          corsHeaders,
        );
      }

      const nowIso = new Date().toISOString();
      if (verif.status !== 'verified') {
        const { error: upErr } = await supabaseAdmin
          .from('project_verifications')
          .update({ status: 'verified', reviewed_at: nowIso })
          .eq('project_id', projectId);
        if (upErr) throw upErr;
      }

      // Check if project has a referring BD
      const [{ data: projectProfile }, liveSettings] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, referred_by_bd_id, first_confirmed_payment_at')
          .eq('id', projectId)
          .maybeSingle(),
        getLiveSettings(supabaseAdmin),
      ]);

      if (projectProfile?.referred_by_bd_id) {
        const paidAt = verif.paid_at || nowIso;
        if (!projectProfile.first_confirmed_payment_at) {
          await supabaseAdmin
            .from('profiles')
            .update({ first_confirmed_payment_at: paidAt })
            .eq('id', projectId)
            .is('first_confirmed_payment_at', null);
        }

        const feeCents = Number(verif.payment_amount_cents ?? verif.total_fee_cents) || 0;
        const usdCommission = Number(((feeCents * BD_CONFIG.VERIFICATION_FEE_PCT) / 100 / 100).toFixed(4));

        // Idempotent ledger entries
        await insertLedgerIdempotent(supabaseAdmin, {
          bd_id: projectProfile.referred_by_bd_id,
          project_id: projectId,
          type: 'token_upfront',
          amount: BD_CONFIG.TOKEN_UPFRONT_AMOUNT,
          currency: BD_CONFIG.TOKEN_SYMBOL,
          status: 'pending',
          hold_until: addDaysIso(nowIso, liveSettings.token_upfront_hold_days),
          source_key: 'verification',
        });

        if (usdCommission > 0) {
          await insertLedgerIdempotent(supabaseAdmin, {
            bd_id: projectProfile.referred_by_bd_id,
            project_id: projectId,
            type: 'verification_fee_pct',
            amount: usdCommission,
            currency: 'USD',
            status: 'approved',
            source_key: 'verification',
          });
        }
      }

      await sendProjectOutcomeEmail(supabaseAdmin, projectId, 'approved');
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    if (action === 'admin_reject_verification') {
      const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!projectId) {
        return jsonResponse({ error: 'projectId is required.' }, 400, corsHeaders);
      }

      const { error: upErr } = await supabaseAdmin
        .from('project_verifications')
        .update({
          status: 'rejected',
          reviewed_at: new Date().toISOString(),
          rejection_reason: reason || null,
        })
        .eq('project_id', projectId);

      if (upErr) throw upErr;
      await sendProjectOutcomeEmail(supabaseAdmin, projectId, 'rejected', reason);
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    if (action === 'admin_record_service_payment') {
      const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
      const amountCents = Math.round(Number(body?.amountCents) || 0);
      const description = typeof body?.description === 'string' ? body.description.trim() : 'Platform service';
      const txHash = typeof body?.txHash === 'string' ? body.txHash.trim() : null;

      if (!projectId || amountCents <= 0) {
        return jsonResponse({ error: 'Valid projectId and positive amountCents are required.' }, 400, corsHeaders);
      }

      const nowIso = new Date().toISOString();

      // 1. Record confirmed service payment (never count unconfirmed)
      const { data: payment, error: payErr } = await supabaseAdmin
        .from('project_service_payments')
        .insert([{
          project_id: projectId,
          amount_cents: amountCents,
          currency: 'USD',
          status: 'confirmed',
          description,
          tx_hash: txHash,
          confirmed_at: nowIso,
        }])
        .select('*')
        .single();

      if (payErr) throw payErr;

      // 2. Update cumulative service spend & first_confirmed_payment_at
      const { data: proj } = await supabaseAdmin
        .from('profiles')
        .select('id, referred_by_bd_id, cumulative_service_spend_cents, first_confirmed_payment_at')
        .eq('id', projectId)
        .maybeSingle();

      const newCumulative = (Number(proj?.cumulative_service_spend_cents) || 0) + amountCents;
      const firstPaymentAt = proj?.first_confirmed_payment_at || nowIso;

      await supabaseAdmin
        .from('profiles')
        .update({
          cumulative_service_spend_cents: newCumulative,
          first_confirmed_payment_at: firstPaymentAt,
        })
        .eq('id', projectId);

      const liveSettings = await getLiveSettings(supabaseAdmin);

      // 3. Create idempotent BD commissions if project has a referrer
      if (proj?.referred_by_bd_id) {
        const windowEnd = addMonthsDate(firstPaymentAt, BD_CONFIG.SERVICE_SPEND_WINDOW_MONTHS);
        if (new Date(nowIso) <= windowEnd) {
          const usdAmount = Number(((amountCents * BD_CONFIG.SERVICE_SPEND_PCT) / 100 / 100).toFixed(4));
          await insertLedgerIdempotent(supabaseAdmin, {
            bd_id: proj.referred_by_bd_id,
            project_id: projectId,
            type: 'service_spend_pct',
            amount: usdAmount,
            currency: 'USD',
            status: 'approved',
            source_key: `payment:${payment.id}`,
          });
        }

        if (newCumulative >= liveSettings.spend_threshold_cents) {
          await insertLedgerIdempotent(supabaseAdmin, {
            bd_id: proj.referred_by_bd_id,
            project_id: projectId,
            type: 'token_after_spend',
            amount: BD_CONFIG.TOKEN_AFTER_SPEND_AMOUNT,
            currency: BD_CONFIG.TOKEN_SYMBOL,
            status: 'approved',
            source_key: 'spend_threshold',
          });
        }
      }

      return jsonResponse({ payment, cumulative_service_spend_cents: newCumulative }, 200, corsHeaders);
    }

    if (action === 'admin_list_ledger') {
      const [{ data: ledger, error: lErr }, { data: projects }, { data: bds }, liveSettings] = await Promise.all([
        supabaseAdmin
          .from('bd_commission_ledger')
          .select('*, bd:bd_id(id, username, bd_referral_code, bd_wallet_address), project:project_id(id, username, full_name)')
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('profiles')
          .select('id, username, full_name, referred_by_bd_id, cumulative_service_spend_cents')
          .eq('role', 'project')
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('profiles')
          .select('id, username, bd_referral_code')
          .eq('role', 'bd')
          .order('username', { ascending: true }),
        getLiveSettings(supabaseAdmin),
      ]);
      if (lErr) throw lErr;
      return jsonResponse(
        {
          ledger: ledger || [],
          projects: projects || [],
          bds: bds || [],
          settings: liveSettings,
          config: BD_CONFIG,
        },
        200,
        corsHeaders,
      );
    }

    if (action === 'admin_approve_commission') {
      const ledgerId = typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '';
      if (!ledgerId) {
        return jsonResponse({ error: 'ledgerId is required.' }, 400, corsHeaders);
      }
      const { data: updated, error: upErr } = await supabaseAdmin
        .from('bd_commission_ledger')
        .update({ status: 'approved' })
        .eq('id', ledgerId)
        .eq('status', 'pending')
        .select('*')
        .single();
      if (upErr) throw upErr;
      return jsonResponse({ entry: updated }, 200, corsHeaders);
    }

    if (action === 'admin_get_settings') {
      const settings = await getLiveSettings(supabaseAdmin);
      return jsonResponse({ settings }, 200, corsHeaders);
    }

    if (action === 'admin_list_bd_verifications') {
      const [{ data: bdRows, error: bdErr }, { data: logs, error: logErr }] = await Promise.all([
        supabaseAdmin
          .from('bd_profiles')
          .select('*')
          .order('updated_at', { ascending: false }),
        supabaseAdmin
          .from('bd_verification_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      if (bdErr) throw bdErr;
      if (logErr) throw logErr;

      const userIds = Array.from(
        new Set([
          ...(bdRows || []).map((b: { user_id: string }) => b.user_id),
          ...(logs || []).map((l: { bd_user_id: string }) => l.bd_user_id),
        ].filter(Boolean)),
      );

      let profileMap: Record<string, { username?: string; full_name?: string }> = {};
      if (userIds.length > 0) {
        const { data: profs } = await supabaseAdmin
          .from('profiles')
          .select('id, username, full_name')
          .in('id', userIds);
        for (const p of profs || []) {
          profileMap[p.id] = p;
        }
      }

      const bds = (bdRows || []).map((b: Record<string, unknown>) => {
        const prof = profileMap[String(b.user_id)] || {};
        return {
          ...b,
          username: prof.username || null,
          full_name: prof.full_name || null,
        };
      });

      const enrichedLogs = (logs || []).map((l: Record<string, unknown>) => {
        const bdMatch = (bdRows || []).find((b: { user_id: string }) => b.user_id === l.bd_user_id);
        const prof = profileMap[String(l.bd_user_id)] || {};
        return {
          ...l,
          bd_name: bdMatch?.display_name || prof.full_name || prof.username || String(l.bd_user_id),
        };
      });

      return jsonResponse({ bds, logs: enrichedLogs }, 200, corsHeaders);
    }

    if (action === 'admin_set_bd_status') {
      const bdUserId = typeof body?.bdUserId === 'string' ? body.bdUserId.trim() : '';
      const nextStatus = body?.status === 'approved' ? 'approved' : body?.status === 'revoked' ? 'revoked' : '';
      if (!bdUserId || !nextStatus) {
        return jsonResponse({ error: 'bdUserId and status (approved or revoked) are required.' }, 400, corsHeaders);
      }

      const { data: existingBd, error: fetchErr } = await supabaseAdmin
        .from('bd_profiles')
        .select('*')
        .eq('user_id', bdUserId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existingBd) {
        return jsonResponse({ error: 'BD profile not found.' }, 404, corsHeaders);
      }

      const previousStatus = existingBd.verification_status || 'pending';
      const { data: updatedBd, error: upErr } = await supabaseAdmin
        .from('bd_profiles')
        .update({
          verification_status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', bdUserId)
        .select('*')
        .single();

      if (upErr) throw upErr;

      await logBdVerificationEvent(supabaseAdmin, {
        bdUserId,
        actorUserId: user.id,
        actorEmail: user.email || null,
        action: nextStatus,
        previousStatus,
        newStatus: nextStatus,
      });

      return jsonResponse({ bd_profile: updatedBd }, 200, corsHeaders);
    }

    if (action === 'admin_update_bd_channels') {
      const bdUserId = typeof body?.bdUserId === 'string' ? body.bdUserId.trim() : '';
      if (!bdUserId) {
        return jsonResponse({ error: 'bdUserId is required.' }, 400, corsHeaders);
      }

      const { data: existingBd, error: fetchErr } = await supabaseAdmin
        .from('bd_profiles')
        .select('*')
        .eq('user_id', bdUserId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existingBd) {
        return jsonResponse({ error: 'BD profile not found.' }, 404, corsHeaders);
      }

      const telegram = normalizeBdChannel('telegram', body?.telegram);
      const x = normalizeBdChannel('x', body?.x);
      const discord = normalizeBdChannel('discord', body?.discord);
      const email = normalizeBdChannel('email', body?.email);

      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonResponse({ error: 'Please enter a valid email address.' }, 400, corsHeaders);
      }

      const checks: Array<{ col: string; label: string; val: string | null }> = [
        { col: 'telegram_channel', label: 'Telegram', val: telegram },
        { col: 'x_channel', label: 'X', val: x },
        { col: 'discord_channel', label: 'Discord', val: discord },
        { col: 'email_channel', label: 'Email', val: email },
      ];

      for (const item of checks) {
        if (!item.val) continue;
        const { data: conflict, error: conflictErr } = await supabaseAdmin
          .from('bd_profiles')
          .select('user_id')
          .eq(item.col, item.val)
          .neq('user_id', bdUserId)
          .maybeSingle();
        if (conflictErr) throw conflictErr;
        if (conflict) {
          return jsonResponse(
            { error: `${item.label} channel "${item.val}" is already registered to another BD.` },
            409,
            corsHeaders,
          );
        }
      }

      const { data: updatedBd, error: upErr } = await supabaseAdmin
        .from('bd_profiles')
        .update({
          telegram_channel: telegram,
          x_channel: x,
          discord_channel: discord,
          email_channel: email,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', bdUserId)
        .select('*')
        .single();

      if (upErr) {
        if ((upErr as { code?: string }).code === '23505') {
          return jsonResponse(
            { error: 'One of these official channels is already registered to another BD.' },
            409,
            corsHeaders,
          );
        }
        throw upErr;
      }

      await logBdVerificationEvent(supabaseAdmin, {
        bdUserId,
        actorUserId: user.id,
        actorEmail: user.email || null,
        action: 'admin_channels_updated',
        previousStatus: existingBd.verification_status || 'pending',
        newStatus: existingBd.verification_status || 'pending',
        details: {
          telegram_channel: telegram,
          x_channel: x,
          discord_channel: discord,
          email_channel: email,
        },
      });

      return jsonResponse({ bd_profile: updatedBd }, 200, corsHeaders);
    }

    if (action === 'admin_update_settings') {
      const baseFeeCents = Math.max(0, Math.round(Number(body?.base_fee_cents) || 0));
      const skipFeeCents = Math.max(0, Math.round(Number(body?.skip_fee_cents) || 0));
      const spendThresholdCents = Math.max(0, Math.round(Number(body?.spend_threshold_cents) || 0));
      const holdDays = Math.max(0, Math.round(Number(body?.token_upfront_hold_days) || 0));
      const autoApproveBds = Boolean(body?.auto_approve_bds);

      const { data: saved, error: upErr } = await supabaseAdmin
        .from('platform_settings')
        .upsert({
          id: 'default',
          base_fee_cents: baseFeeCents,
          skip_fee_cents: skipFeeCents,
          spend_threshold_cents: spendThresholdCents,
          token_upfront_hold_days: holdDays,
          auto_approve_bds: autoApproveBds,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'id' })
        .select('*')
        .single();
      if (upErr) throw upErr;
      return jsonResponse({ settings: saved }, 200, corsHeaders);
    }

    if (action === 'admin_mark_paid') {
      const ledgerId = typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '';
      const paidNote = typeof body?.paidNote === 'string' ? body.paidNote.trim() : '';
      if (!ledgerId) {
        return jsonResponse({ error: 'ledgerId is required.' }, 400, corsHeaders);
      }

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('bd_commission_ledger')
        .update({
          status: 'paid',
          paid_at: new Date().toISOString(),
          paid_note: paidNote || null,
        })
        .eq('id', ledgerId)
        .select('*')
        .single();

      if (upErr) throw upErr;
      return jsonResponse({ entry: updated }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400, corsHeaders);
  } catch (err) {
    console.error('bd-commission error:', err);
    return jsonResponse({ error: 'Internal server error.' }, 500, corsHeaders);
  }
});
