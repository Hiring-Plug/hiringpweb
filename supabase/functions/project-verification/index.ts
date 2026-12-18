import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

// Server-authoritative pricing config (mirrored from src/config/verificationConfig.js).
// Fees are ALWAYS calculated on the server from saved step data; client fees are never trusted.
const VERIFICATION_PRICING = {
  BASE_FEE_CENTS: 1900, // $19.00
  SKIP_FEE_CENTS: 750,  // $7.50 per skipped step
  CURRENCY: 'USD',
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

// --- Format validators (mirror src/utils/verificationValidation.js) ---
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const X_HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const MOVE_ADDRESS_RE = /^0x[a-fA-F0-9]{64}$/;
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TON_ADDRESS_RE = /^(?:EQ|UQ)[A-Za-z0-9_-]{46}$/;
const TRON_ADDRESS_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const COSMOS_ADDRESS_RE = /^[a-z]{2,12}1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,58}$/;
const NEAR_ADDRESS_RE = /^[a-z0-9._-]{2,64}\.(?:near|testnet)$/;

function validateStepValue(stepKey: string, rawValue: unknown): { valid: boolean; normalized: string; error?: string } {
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!raw) {
    return { valid: false, normalized: '', error: 'Value is required unless skipping.' };
  }

  if (stepKey === 'domain') {
    let hostname = '';
    try {
      const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      hostname = new URL(withProtocol).hostname.toLowerCase();
    } catch {
      return { valid: false, normalized: '', error: 'Please enter a valid domain.' };
    }
    if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || IPV4_RE.test(hostname) || !DOMAIN_RE.test(hostname)) {
      return { valid: false, normalized: '', error: 'Please enter a valid public domain name.' };
    }
    return { valid: true, normalized: hostname };
  }

  if (stepKey === 'x_account') {
    let handle = '';
    if (/^https?:\/\//i.test(raw) || /^(?:www\.)?(?:x\.com|twitter\.com)\//i.test(raw)) {
      try {
        const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        const url = new URL(withProtocol);
        const host = url.hostname.toLowerCase().replace(/^www\./, '');
        if (host !== 'x.com' && host !== 'twitter.com') {
          return { valid: false, normalized: '', error: 'X URL must be on x.com or twitter.com.' };
        }
        const segments = url.pathname.split('/').filter(Boolean);
        handle = (segments[0] || '').replace(/^@/, '');
        const reserved = new Set(['home', 'explore', 'search', 'notifications', 'messages', 'i', 'intent', 'share']);
        if (!handle || reserved.has(handle.toLowerCase())) {
          return { valid: false, normalized: '', error: 'Please provide a specific X profile URL.' };
        }
      } catch {
        return { valid: false, normalized: '', error: 'Please enter a valid X handle or URL.' };
      }
    } else {
      handle = raw.replace(/^@/, '');
    }
    if (!X_HANDLE_RE.test(handle)) {
      return { valid: false, normalized: '', error: 'X handles must be 1–15 alphanumeric/underscore characters.' };
    }
    return { valid: true, normalized: `@${handle}` };
  }

  if (stepKey === 'founder_linkedin') {
    try {
      const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const url = new URL(withProtocol);
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
        return { valid: false, normalized: '', error: 'Please enter a valid linkedin.com profile URL.' };
      }
      const path = url.pathname.replace(/\/+$/, '');
      if (!/^\/(?:in|pub)\/[A-Za-z0-9%._-]+/i.test(path)) {
        return { valid: false, normalized: '', error: 'LinkedIn URL must point to a founder profile (/in/...).' };
      }
      return { valid: true, normalized: `https://www.linkedin.com${path}` };
    } catch {
      return { valid: false, normalized: '', error: 'Please enter a valid LinkedIn profile URL.' };
    }
  }

  if (stepKey === 'token_contract') {
    if (/\s/.test(raw)) {
      return { valid: false, normalized: '', error: 'Contract address cannot contain spaces.' };
    }
    const isValid =
      EVM_ADDRESS_RE.test(raw) ||
      MOVE_ADDRESS_RE.test(raw) ||
      TON_ADDRESS_RE.test(raw) ||
      TRON_ADDRESS_RE.test(raw) ||
      COSMOS_ADDRESS_RE.test(raw) ||
      NEAR_ADDRESS_RE.test(raw) ||
      SOLANA_ADDRESS_RE.test(raw);
    if (!isValid) {
      return { valid: false, normalized: '', error: 'Invalid token contract address format.' };
    }
    return { valid: true, normalized: raw };
  }

  return { valid: false, normalized: '', error: 'Unknown verification step.' };
}

const STEP_COLUMNS: Record<string, { valueCol: string; skipCol: string }> = {
  domain: { valueCol: 'domain', skipCol: 'domain_skipped' },
  x_account: { valueCol: 'x_account', skipCol: 'x_skipped' },
  founder_linkedin: { valueCol: 'founder_linkedin', skipCol: 'founder_skipped' },
  token_contract: { valueCol: 'token_contract', skipCol: 'contract_skipped' },
};

const STEP_INDEX: Record<string, number> = {
  domain: 0,
  x_account: 1,
  founder_linkedin: 2,
  token_contract: 3,
};

function computeServerFee(
  row: Record<string, unknown>,
  baseFeeCents = VERIFICATION_PRICING.BASE_FEE_CENTS,
  skipFeeCents = VERIFICATION_PRICING.SKIP_FEE_CENTS,
) {
  const skippedCount = Object.values(STEP_COLUMNS).reduce((acc, cols) => {
    const isSkipped = Boolean(row[cols.skipCol]) && !row[cols.valueCol];
    return acc + (isSkipped ? 1 : 0);
  }, 0);
  const totalFeeCents = baseFeeCents + skippedCount * skipFeeCents;
  return {
    base_fee_cents: baseFeeCents,
    skip_fee_cents: skipFeeCents,
    skipped_count: skippedCount,
    total_fee_cents: totalFeeCents,
  };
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
    // Verify active profile is a project account
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, role, account_type, active_profile')
      .eq('id', user.id)
      .maybeSingle();

    const activeProfile =
      profile?.active_profile ||
      profile?.account_type ||
      profile?.role ||
      user.user_metadata?.role;
    if (activeProfile !== 'project') {
      return jsonResponse({ error: 'Only project accounts can access project verification.' }, 403, corsHeaders);
    }

    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : 'get';

    const [{ data: existing, error: fetchErr }, { data: settingsRow }] = await Promise.all([
      supabaseAdmin
        .from('project_verifications')
        .select('*')
        .eq('project_id', user.id)
        .maybeSingle(),
      supabaseAdmin
        .from('platform_settings')
        .select('base_fee_cents, skip_fee_cents')
        .eq('id', 'default')
        .maybeSingle(),
    ]);

    if (fetchErr) throw fetchErr;

    const livePricing = {
      BASE_FEE_CENTS: settingsRow?.base_fee_cents ?? VERIFICATION_PRICING.BASE_FEE_CENTS,
      SKIP_FEE_CENTS: settingsRow?.skip_fee_cents ?? VERIFICATION_PRICING.SKIP_FEE_CENTS,
      CURRENCY: 'USD',
    };

    if (action === 'get') {
      return jsonResponse(
        {
          verification: existing || null,
          pricing: livePricing,
        },
        200,
        corsHeaders,
      );
    }

    if (action === 'save_step') {
      const step = typeof body?.step === 'string' ? body.step : '';
      const skipped = Boolean(body?.skipped);
      const cols = STEP_COLUMNS[step];

      if (!cols) {
        return jsonResponse({ error: 'Invalid verification step.' }, 400, corsHeaders);
      }

      if (existing && !['unverified', 'draft', 'awaiting_payment'].includes(existing.status)) {
        return jsonResponse(
          { error: 'Verification cannot be edited after payment.' },
          409,
          corsHeaders,
        );
      }

      let nextValue: string | null = null;
      if (!skipped) {
        const check = validateStepValue(step, body?.value);
        if (!check.valid) {
          return jsonResponse({ error: check.error || 'Invalid format.' }, 400, corsHeaders);
        }
        nextValue = check.normalized;
      }

      const nextStatus = existing?.status === 'awaiting_payment' ? 'awaiting_payment' : 'draft';
      const defaultNextStep = Math.min((STEP_INDEX[step] ?? 0) + 1, 4);
      const nextStep = typeof body?.next_step === 'number' ? body.next_step : defaultNextStep;

      const mergedRow: Record<string, unknown> = {
        project_id: user.id,
        status: nextStatus,
        last_step: nextStep,
        domain: existing?.domain ?? null,
        domain_skipped: existing?.domain_skipped ?? false,
        x_account: existing?.x_account ?? null,
        x_skipped: existing?.x_skipped ?? false,
        founder_linkedin: existing?.founder_linkedin ?? null,
        founder_skipped: existing?.founder_skipped ?? false,
        token_contract: existing?.token_contract ?? null,
        contract_skipped: existing?.contract_skipped ?? false,
      };

      mergedRow[cols.valueCol] = nextValue;
      mergedRow[cols.skipCol] = skipped;

      const isWaived = Boolean(existing?.payment_waived);
      const fees = isWaived
        ? { base_fee_cents: 0, skip_fee_cents: 0, skipped_count: 0, total_fee_cents: 0 }
        : computeServerFee(mergedRow, livePricing.BASE_FEE_CENTS, livePricing.SKIP_FEE_CENTS);

      const { data: saved, error: upsertErr } = await supabaseAdmin
        .from('project_verifications')
        .upsert({ ...mergedRow, ...fees }, { onConflict: 'project_id' })
        .select('*')
        .single();

      if (upsertErr) throw upsertErr;

      return jsonResponse({ verification: saved, pricing: livePricing }, 200, corsHeaders);
    }

    if (action === 'save_progress') {
      const lastStep = typeof body?.last_step === 'number' ? Math.max(0, Math.min(4, Math.floor(body.last_step))) : 0;

      if (!existing) {
        // Skipping from intro screen without starting: stay unverified (or create unverified record)
        return jsonResponse({ verification: null, pricing: VERIFICATION_PRICING }, 200, corsHeaders);
      }

      if (!['unverified', 'draft', 'awaiting_payment'].includes(existing.status)) {
        return jsonResponse({ verification: existing, pricing: VERIFICATION_PRICING }, 200, corsHeaders);
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('project_verifications')
        .update({ last_step: lastStep })
        .eq('project_id', user.id)
        .select('*')
        .single();

      if (updateErr) throw updateErr;
      return jsonResponse({ verification: updated, pricing: livePricing }, 200, corsHeaders);
    }

    if (action === 'proceed_to_payment') {
      if (!existing) {
        return jsonResponse({ error: 'Please complete or skip the 4 verification steps first.' }, 400, corsHeaders);
      }

      const missingStep = Object.entries(STEP_COLUMNS).find(
        ([, cols]) => !existing[cols.valueCol] && !existing[cols.skipCol],
      );
      if (missingStep) {
        return jsonResponse(
          { error: `Please complete or skip "${missingStep[0]}" before proceeding to payment.` },
          400,
          corsHeaders,
        );
      }

      if (!['unverified', 'draft', 'awaiting_payment'].includes(existing.status)) {
        return jsonResponse({ verification: existing, pricing: VERIFICATION_PRICING }, 200, corsHeaders);
      }

      const isWaived = Boolean(existing.payment_waived);
      const fees = isWaived
        ? { base_fee_cents: 0, skip_fee_cents: 0, skipped_count: 0, total_fee_cents: 0 }
        : computeServerFee(existing, livePricing.BASE_FEE_CENTS, livePricing.SKIP_FEE_CENTS);

      const targetStatus = isWaived ? 'pending_review' : 'awaiting_payment';

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('project_verifications')
        .update({
          status: targetStatus,
          last_step: 4,
          ...fees,
        })
        .eq('project_id', user.id)
        .select('*')
        .single();

      if (updateErr) throw updateErr;

      return jsonResponse({ verification: updated, pricing: livePricing }, 200, corsHeaders);
    }

    if (action === 'add_skipped_step') {
      if (!existing) {
        return jsonResponse({ error: 'No verification record found.' }, 404, corsHeaders);
      }

      const step = typeof body?.step === 'string' ? body.step : '';
      const cols = STEP_COLUMNS[step];
      if (!cols) {
        return jsonResponse({ error: 'Invalid verification step.' }, 400, corsHeaders);
      }

      if (existing[cols.valueCol]) {
        return jsonResponse({ error: 'This check has already been provided.' }, 409, corsHeaders);
      }

      const check = validateStepValue(step, body?.value);
      if (!check.valid) {
        return jsonResponse({ error: check.error || 'Invalid format.' }, 400, corsHeaders);
      }

      // Free to add skipped steps later, with NO refund of the skip charge:
      // total_fee_cents and skipped_count remain as billed.
      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('project_verifications')
        .update({
          [cols.valueCol]: check.normalized,
          [cols.skipCol]: false,
        })
        .eq('project_id', user.id)
        .select('*')
        .single();

      if (updateErr) throw updateErr;

      return jsonResponse({ verification: updated, pricing: livePricing }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400, corsHeaders);
  } catch (err) {
    console.error('project-verification error:', err);
    return jsonResponse({ error: 'Internal server error.' }, 500, corsHeaders);
  }
});
