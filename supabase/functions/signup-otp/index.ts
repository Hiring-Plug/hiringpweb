import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6}$/;

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'passport.com',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.ca',
  'yahoo.in',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'protonmail.ch',
  'pm.me',
  'tutanota.com',
  'tuta.io',
  'tuta.com',
  'zoho.com',
  'zohomail.com',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'mail.com',
  'aol.com',
  'aim.com',
  'fastmail.com',
  'fastmail.fm',
  'hey.com',
  'duck.com',
  'yandex.com',
  'yandex.ru',
  'ya.ru',
  'mail.ru',
  'inbox.ru',
  'list.ru',
  'bk.ru',
  'wallet.local',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'throwawaymail.com',
  'getnada.com',
  'temp-mail.org',
  'dispostable.com',
]);

function isBusinessEmail(email: string): boolean {
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = email.slice(atIndex + 1).toLowerCase();
  return Boolean(domain) && !FREE_EMAIL_DOMAINS.has(domain);
}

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

function generateSixDigitCode(): string {
  const max = 1_000_000;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(buf[0] % max).padStart(6, '0');
    }
  }
}

async function hashOtp(email: string, code: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${email}:${code}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
) {
  let page = 1;
  const perPage = 200;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    const match = users.find((u: { email?: string }) => u.email?.toLowerCase() === email);
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

async function getActiveLock(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
  nowMs: number,
) {
  const nowIso = new Date(nowMs).toISOString();
  const { data, error } = await supabaseAdmin
    .from('signup_otps')
    .select('locked_until')
    .eq('email', email)
    .gt('locked_until', nowIso)
    .order('locked_until', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data?.locked_until) return null;

  const lockedUntilMs = Date.parse(data.locked_until);
  const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000));
  return { lockedUntil: data.locked_until, retryAfterSeconds };
}

async function getResendCooldownRemaining(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
  nowMs: number,
): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('signup_otps')
    .select('created_at')
    .eq('email', email)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data?.created_at) return 0;

  const elapsed = nowMs - Date.parse(data.created_at);
  if (elapsed < RESEND_COOLDOWN_MS) {
    return Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000));
  }
  return 0;
}

async function sendOtpEmail(email: string, code: string) {
  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const subject = 'Your Hiring Plug verification code';
  const text = `Your Hiring Plug verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`;
  const html = `
    <div style="font-family: sans-serif; color: #222; max-width: 480px; margin: 0 auto;">
      <h2 style="color: #ed5000; margin-bottom: 12px;">Verify your email</h2>
      <p>Enter this 6-digit verification code to complete your Hiring Plug signup:</p>
      <div style="background: #f5f5f5; border-radius: 8px; padding: 18px; text-align: center; margin: 20px 0;">
        <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #111;">${code}</span>
      </div>
      <p style="font-size: 13px; color: #666;">This code expires in 10 minutes and can only be used once.</p>
    </div>
  `;

  if (!resendApiKey) {
    console.log(`[MOCK OTP EMAIL] To=${email}, Code=${code}`);
    return { mock: true };
  }

  const fromAddress = Deno.env.get('RESEND_FROM_EMAIL') || 'Hiring Plug <notifications@hiringplug.xyz>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resendApiKey}`,
    },
    body: JSON.stringify({
      from: fromAddress,
      to: email,
      subject,
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    console.error('Resend API error:', res.status, errBody);
    throw new Error('Failed to send verification email. Please try again.');
  }

  return { mock: false };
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

  const otpSecret = Deno.env.get('OTP_SECRET') || SUPABASE_SERVICE_ROLE_KEY;
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const body = await req.json();
    const action = body?.action;
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!rawEmail || !EMAIL_RE.test(rawEmail)) {
      return jsonResponse({ error: 'Please enter a valid email address.', code: 'INVALID_EMAIL' }, 400, corsHeaders);
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Check 15-minute lockout before any action
    const activeLock = await getActiveLock(supabaseAdmin, rawEmail, nowMs);
    if (activeLock) {
      const mins = Math.ceil(activeLock.retryAfterSeconds / 60);
      return jsonResponse({
        error: `Too many incorrect attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
        code: 'OTP_LOCKED',
        locked_until: activeLock.lockedUntil,
        retry_after_seconds: activeLock.retryAfterSeconds,
      }, 429, corsHeaders);
    }

    // 1. SEND / RESEND / LOGIN CODE / BD_SEND
    if (action === 'send' || action === 'resend' || action === 'login_send' || action === 'bd_send') {
      const cooldownRemaining = await getResendCooldownRemaining(supabaseAdmin, rawEmail, nowMs);
      if (cooldownRemaining > 0) {
        return jsonResponse({
          error: `Please wait ${cooldownRemaining}s before requesting another code.`,
          code: 'RESEND_COOLDOWN',
          retry_after_seconds: cooldownRemaining,
        }, 429, corsHeaders);
      }

      const existingUser = await findAuthUserByEmail(supabaseAdmin, rawEmail);
      let userId: string;

      if (action === 'bd_send') {
        // Never reveal whether the email exists or what role it has before OTP verification.
        if (existingUser) {
          userId = existingUser.id;
        } else {
          const randomPass = crypto.randomUUID() + '!Aa1';
          const baseUsername = rawEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'bdpartner';
          const uniqueUsername = `${baseUsername}_${Math.floor(1000 + Math.random() * 9000)}`;
          const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
            email: rawEmail,
            password: randomPass,
            email_confirm: false,
            user_metadata: {
              username: uniqueUsername,
              role: 'bd',
              account_type: 'bd',
              active_profile: 'bd',
              primary_skill: 'bd',
              onboarding_completed: true,
            },
          });
          if (createErr) throw createErr;
          userId = created.user.id;
        }
      } else if (action === 'login_send') {
        if (!existingUser) {
          return jsonResponse({
            error: 'No account found with this email. Please sign up first.',
            code: 'USER_NOT_FOUND',
          }, 404, corsHeaders);
        }
        userId = existingUser.id;
      } else if (action === 'send') {
        const password = typeof body?.password === 'string' ? body.password : '';
        const username = typeof body?.username === 'string' ? body.username.trim() : '';
        const role = body?.role === 'project' ? 'project' : body?.role === 'bd' ? 'bd' : 'talent';
        const primarySkill = typeof body?.primary_skill === 'string' ? body.primary_skill.trim() : '';
        const referralCode = typeof body?.referral_code === 'string' ? body.referral_code.trim().toUpperCase() : '';
        const bdWalletAddress = typeof body?.bd_wallet_address === 'string' ? body.bd_wallet_address.trim() : '';

        if (role === 'project' && !isBusinessEmail(rawEmail)) {
          return jsonResponse({
            error: 'Project accounts must use a company or business email address (personal providers like Gmail, Yahoo, or Outlook are not allowed).',
            code: 'BUSINESS_EMAIL_REQUIRED',
          }, 400, corsHeaders);
        }

        if (!password || password.length < 8) {
          return jsonResponse({
            error: 'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.',
            code: 'WEAK_PASSWORD',
          }, 400, corsHeaders);
        }

        if (existingUser) {
          if (existingUser.email_confirmed_at) {
            if (role === 'bd') {
              // Allow adding a BD profile to an existing confirmed account after OTP verification
              // without mutating or revealing account details beforehand.
              userId = existingUser.id;
            } else {
              return jsonResponse({
                error: 'An account with this email already exists. Please log in instead.',
                code: 'EMAIL_EXISTS',
              }, 409, corsHeaders);
            }
          } else {
            const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
              password,
              user_metadata: {
                ...existingUser.user_metadata,
                username: username || existingUser.user_metadata?.username,
                role,
                primary_skill: primarySkill,
                referral_code: referralCode || existingUser.user_metadata?.referral_code || '',
                bd_wallet_address: bdWalletAddress || existingUser.user_metadata?.bd_wallet_address || '',
                onboarding_completed: role === 'bd',
              },
            });
            if (updateErr) throw updateErr;
            userId = existingUser.id;
          }
        } else {
          const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
            email: rawEmail,
            password,
            email_confirm: false,
            user_metadata: {
              username,
              role,
              primary_skill: primarySkill,
              referral_code: referralCode,
              bd_wallet_address: bdWalletAddress,
              onboarding_completed: role === 'bd',
            },
          });
          if (createErr) throw createErr;
          userId = created.user.id;
        }
      } else {
        // action === 'resend'
        if (!existingUser) {
          return jsonResponse({
            error: 'No pending signup found for this email. Please start signup again.',
            code: 'NO_PENDING_SIGNUP',
          }, 404, corsHeaders);
        }
        if (existingUser.email_confirmed_at) {
          return jsonResponse({
            error: 'This email is already verified. Please log in.',
            code: 'EMAIL_EXISTS',
          }, 409, corsHeaders);
        }
        userId = existingUser.id;
      }

      // Invalidate any prior unused codes for this email
      await supabaseAdmin
        .from('signup_otps')
        .update({ used_at: nowIso })
        .eq('email', rawEmail)
        .is('used_at', null);

      const code = generateSixDigitCode();
      const codeHash = await hashOtp(rawEmail, code, otpSecret);
      const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();

      const { error: insertErr } = await supabaseAdmin
        .from('signup_otps')
        .insert([{
          email: rawEmail,
          user_id: userId,
          code_hash: codeHash,
          attempts: 0,
          expires_at: expiresAt,
        }]);

      if (insertErr) throw insertErr;

      await sendOtpEmail(rawEmail, code);

      return jsonResponse({
        success: true,
        email: rawEmail,
        expires_in_seconds: OTP_TTL_MS / 1000,
        cooldown_seconds: RESEND_COOLDOWN_MS / 1000,
      }, 200, corsHeaders);
    }

    // 2. VERIFY CODE
    if (action === 'verify') {
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!OTP_RE.test(code)) {
        return jsonResponse({
          error: 'Please enter a valid 6-digit code.',
          code: 'OTP_INVALID',
        }, 400, corsHeaders);
      }

      const { data: otpRow, error: fetchErr } = await supabaseAdmin
        .from('signup_otps')
        .select('*')
        .eq('email', rawEmail)
        .is('used_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!otpRow) {
        return jsonResponse({
          error: 'No active verification code found. Please request a new code.',
          code: 'OTP_INVALID',
        }, 400, corsHeaders);
      }

      if (Date.parse(otpRow.expires_at) <= nowMs) {
        return jsonResponse({
          error: 'This verification code has expired. Please request a new code.',
          code: 'OTP_EXPIRED',
        }, 400, corsHeaders);
      }

      const expectedHash = await hashOtp(rawEmail, code, otpSecret);
      if (!constantTimeEqual(expectedHash, otpRow.code_hash)) {
        const nextAttempts = (otpRow.attempts || 0) + 1;

        if (nextAttempts >= MAX_ATTEMPTS) {
          const lockedUntil = new Date(nowMs + LOCKOUT_MS).toISOString();
          await supabaseAdmin
            .from('signup_otps')
            .update({ attempts: nextAttempts, locked_until: lockedUntil })
            .eq('id', otpRow.id);

          return jsonResponse({
            error: 'Too many incorrect attempts. Verification is locked for 15 minutes.',
            code: 'OTP_LOCKED',
            locked_until: lockedUntil,
            retry_after_seconds: LOCKOUT_MS / 1000,
            attempts: nextAttempts,
            max_attempts: MAX_ATTEMPTS,
          }, 429, corsHeaders);
        }

        await supabaseAdmin
          .from('signup_otps')
          .update({ attempts: nextAttempts })
          .eq('id', otpRow.id);

        const remaining = MAX_ATTEMPTS - nextAttempts;
        return jsonResponse({
          error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
          code: 'OTP_INVALID',
          attempts_remaining: remaining,
        }, 400, corsHeaders);
      }

      // Atomically mark OTP as used (single-use enforcement)
      const { data: consumed, error: consumeErr } = await supabaseAdmin
        .from('signup_otps')
        .update({ used_at: nowIso })
        .eq('id', otpRow.id)
        .is('used_at', null)
        .select('id')
        .maybeSingle();

      if (consumeErr) throw consumeErr;
      if (!consumed) {
        return jsonResponse({
          error: 'This verification code has already been used.',
          code: 'OTP_INVALID',
        }, 400, corsHeaders);
      }

      const intent = typeof body?.intent === 'string' ? body.intent : '';
      const bodyBdWallet = typeof body?.bd_wallet_address === 'string' ? body.bd_wallet_address.trim() : '';
      const bodyBdName = typeof body?.bd_display_name === 'string' ? body.bd_display_name.trim() : '';

      const authUser = otpRow.user_id
        ? (await supabaseAdmin.auth.admin.getUserById(otpRow.user_id)).data?.user
        : await findAuthUserByEmail(supabaseAdmin, rawEmail);

      if (!authUser) {
        return jsonResponse({
          error: 'Account not found for this verification code.',
          code: 'USER_NOT_FOUND',
        }, 404, corsHeaders);
      }

      // Fetch existing profile before making any changes
      const { data: existingProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, role, account_type, active_profile, bd_referral_code, bd_wallet_address, referred_by_bd_id')
        .eq('id', authUser.id)
        .maybeSingle();

      const meta = authUser.user_metadata || {};
      const resolvedAccountType = existingProfile?.account_type || existingProfile?.role || meta.role || 'talent';

      // BD signup intent: block project accounts ONLY after OTP verification
      if (intent === 'bd_signup' && resolvedAccountType === 'project') {
        return jsonResponse({
          error: 'This email is registered as a project. Please use a different email for a BD profile.',
          code: 'PROJECT_EMAIL_BLOCKED',
        }, 403, corsHeaders);
      }

      const { error: confirmErr } = await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
        email_confirm: true,
      });
      if (confirmErr) throw confirmErr;

      const userRole = resolvedAccountType;
      const genCode = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        return 'HP' + Array.from(bytes).map((b) => chars[b % chars.length]).join('');
      };

      let generatedBdCode: string | null = existingProfile?.bd_referral_code || null;
      if ((userRole === 'bd' || intent === 'bd_signup') && !generatedBdCode) {
        generatedBdCode = genCode();
      }

      let referredByBdId: string | null = existingProfile?.referred_by_bd_id || null;
      let referredAt: string | null = null;
      if (userRole === 'project' && !referredByBdId && meta.referral_code) {
        const cleanRef = String(meta.referral_code).trim();
        const { data: bdFromTable } = await supabaseAdmin
          .from('bd_profiles')
          .select('user_id')
          .ilike('referral_code', cleanRef)
          .eq('status', 'active')
          .neq('user_id', authUser.id)
          .maybeSingle();

        if (bdFromTable?.user_id) {
          referredByBdId = bdFromTable.user_id;
          referredAt = nowIso;
        } else {
          const { data: bdRow } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .ilike('bd_referral_code', cleanRef)
            .in('role', ['bd', 'talent'])
            .neq('id', authUser.id)
            .maybeSingle();
          if (bdRow?.id) {
            referredByBdId = bdRow.id;
            referredAt = nowIso;
          }
        }
      }

      const targetActiveProfile =
        intent === 'bd_signup'
          ? 'bd'
          : (existingProfile?.active_profile || userRole);

      if (!existingProfile) {
        const { error: profileErr } = await supabaseAdmin
          .from('profiles')
          .insert([{
            id: authUser.id,
            username: meta.username || rawEmail.split('@')[0],
            role: userRole,
            account_type: userRole,
            active_profile: targetActiveProfile,
            primary_skill: meta.primary_skill || '',
            bd_referral_code: generatedBdCode,
            bd_wallet_address: userRole === 'bd' && meta.bd_wallet_address ? meta.bd_wallet_address : null,
            referred_by_bd_id: referredByBdId,
            referred_at: referredAt,
            updated_at: nowIso,
          }]);

        if (profileErr) {
          console.error('[signup-otp] Profile insert error:', profileErr.message);
        }
      } else {
        const patch: Record<string, unknown> = {
          account_type: existingProfile.account_type || userRole,
          active_profile: targetActiveProfile,
          updated_at: nowIso,
        };
        if ((userRole === 'bd' || intent === 'bd_signup') && generatedBdCode && !existingProfile.bd_referral_code) {
          patch.bd_referral_code = generatedBdCode;
        }
        if (userRole === 'bd' && meta.bd_wallet_address && !existingProfile.bd_wallet_address) {
          patch.bd_wallet_address = meta.bd_wallet_address;
        }
        if (userRole === 'project' && referredByBdId && !existingProfile.referred_by_bd_id) {
          patch.referred_by_bd_id = referredByBdId;
          patch.referred_at = referredAt;
        }
        const { error: updateProfErr } = await supabaseAdmin
          .from('profiles')
          .update(patch)
          .eq('id', authUser.id);
        if (updateProfErr) {
          console.error('[signup-otp] Profile update error:', updateProfErr.message);
        }
      }

      // Ensure bd_profiles row exists for BD-only or bd_signup (pending_setup until short setup form is completed)
      let bdRow: { status?: string } | null = null;
      const { data: existingBd } = await supabaseAdmin
        .from('bd_profiles')
        .select('id, status, referral_code')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (existingBd) {
        bdRow = existingBd;
      } else if (userRole === 'bd' || intent === 'bd_signup') {
        const resolvedWallet = /^0x[a-fA-F0-9]{40}$/.test(bodyBdWallet)
          ? bodyBdWallet
          : /^0x[a-fA-F0-9]{40}$/.test(String(meta.bd_wallet_address || ''))
            ? String(meta.bd_wallet_address)
            : null;
        const resolvedName = bodyBdName || meta.username || rawEmail.split('@')[0];
        const bdStatus = resolvedWallet ? 'active' : 'pending_setup';
        const { data: insertedBd, error: bdInsErr } = await supabaseAdmin
          .from('bd_profiles')
          .insert([{
            user_id: authUser.id,
            display_name: resolvedName,
            referral_code: generatedBdCode || genCode(),
            wallet_address: resolvedWallet,
            status: bdStatus,
          }])
          .select('id, status, referral_code')
          .maybeSingle();
        if (bdInsErr) {
          console.error('[signup-otp] bd_profiles insert error:', bdInsErr.message);
        } else {
          bdRow = insertedBd;
        }
      }

      if (intent === 'bd_signup') {
        await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
          user_metadata: {
            ...meta,
            active_profile: 'bd',
          },
        });
      }

      const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: rawEmail,
      });
      if (linkErr) throw linkErr;

      const hasProject = userRole === 'project';
      const hasTalent = userRole === 'talent';
      const hasBd = !hasProject && Boolean(bdRow || userRole === 'bd');

      return jsonResponse({
        success: true,
        user_id: authUser.id,
        action_link: linkData.properties.action_link,
        needs_bd_setup: (intent === 'bd_signup' || userRole === 'bd') && bdRow?.status !== 'active',
        profiles_summary: {
          account_type: userRole,
          active_profile: targetActiveProfile,
          has_talent: hasTalent,
          has_bd: hasBd,
          has_project: hasProject,
          bd_status: bdRow?.status || null,
        },
      }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'Invalid action' }, 400, corsHeaders);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Verification request failed';
    console.error('[signup-otp] Error:', message);
    return jsonResponse({ error: message }, 400, corsHeaders);
  }
});
