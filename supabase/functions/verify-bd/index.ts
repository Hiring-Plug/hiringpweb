import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.hiringplug.xyz',
  'https://hiringplug.xyz',
];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 10; // 10 requests per minute per IP
const inMemoryBuckets = new Map<string, { windowStart: number; count: number }>();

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

// Mirrored from src/utils/bdChannels.js (Segment 1 shared normalization)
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

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function isRateLimited(
  supabaseAdmin: ReturnType<typeof createClient>,
  ipHash: string,
): Promise<boolean> {
  const nowMs = Date.now();

  // Fast in-memory check
  const mem = inMemoryBuckets.get(ipHash);
  if (mem && nowMs - mem.windowStart < RATE_LIMIT_WINDOW_MS) {
    mem.count += 1;
    if (mem.count > RATE_LIMIT_MAX_REQUESTS) {
      return true;
    }
  } else {
    inMemoryBuckets.set(ipHash, { windowStart: nowMs, count: 1 });
  }

  // Persistent per-IP window in Supabase
  try {
    const { data: row } = await supabaseAdmin
      .from('bd_verify_rate_limits')
      .select('window_start, request_count')
      .eq('ip_hash', ipHash)
      .maybeSingle();

    const windowStartMs = row?.window_start ? new Date(row.window_start).getTime() : 0;
    if (!row || nowMs - windowStartMs >= RATE_LIMIT_WINDOW_MS) {
      await supabaseAdmin
        .from('bd_verify_rate_limits')
        .upsert({
          ip_hash: ipHash,
          window_start: new Date(nowMs).toISOString(),
          request_count: 1,
        }, { onConflict: 'ip_hash' });
      return false;
    }

    const nextCount = (Number(row.request_count) || 0) + 1;
    await supabaseAdmin
      .from('bd_verify_rate_limits')
      .update({ request_count: nextCount })
      .eq('ip_hash', ipHash);

    return nextCount > RATE_LIMIT_MAX_REQUESTS;
  } catch (err) {
    console.error('[verify-bd] Rate limit DB check failed:', err);
    return false;
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Server configuration error.' }, 500, corsHeaders);
  }

  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const ip = getClientIp(req);
    const ipHash = await sha256Hex(ip);
    if (await isRateLimited(supabaseAdmin, ipHash)) {
      return jsonResponse(
        { error: 'Too many verification requests. Please wait a minute and try again.' },
        429,
        corsHeaders,
      );
    }

    const body = await req.json().catch(() => ({}));

    // Simple bot check: honeypot must be empty & humanCheck must be true
    const honeypot = typeof body?.hp === 'string' ? body.hp.trim() : '';
    if (honeypot !== '' || body?.humanCheck !== true) {
      return jsonResponse({ error: 'Bot check failed. Please confirm you are human.' }, 400, corsHeaders);
    }

    const channel = body?.channel;
    if (channel !== 'telegram' && channel !== 'x' && channel !== 'discord' && channel !== 'email') {
      return jsonResponse({ error: 'Select a valid channel (Telegram, X, Discord, or Email).' }, 400, corsHeaders);
    }

    const normalized = normalizeBdChannel(channel, body?.value);
    if (!normalized) {
      return jsonResponse({ error: 'Enter the username, link, or email to verify.' }, 400, corsHeaders);
    }

    // Exact match only against whitelisted channels of APPROVED BDs
    const { data: match, error: queryErr } = await supabaseAdmin
      .from('bd_whitelisted_channels')
      .select('bd_id, display_name')
      .eq('channel_type', channel)
      .eq('normalized_value', normalized)
      .maybeSingle();

    if (queryErr) throw queryErr;

    if (!match) {
      return jsonResponse({ verified: false }, 200, corsHeaders);
    }

    let bdName = typeof match.display_name === 'string' ? match.display_name.trim() : '';
    if (!bdName && match.bd_id) {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('full_name, username')
        .eq('id', match.bd_id)
        .maybeSingle();
      bdName = prof?.full_name || prof?.username || 'Hiring Plug BD';
    }

    // Return ONLY verification status and BD name (no other channels, wallet, or earnings)
    return jsonResponse(
      {
        verified: true,
        bd_name: bdName || 'Hiring Plug BD',
      },
      200,
      corsHeaders,
    );
  } catch (err) {
    console.error('[verify-bd] Error:', err);
    return jsonResponse({ error: 'Could not verify contact right now. Please try again.' }, 500, corsHeaders);
  }
});
