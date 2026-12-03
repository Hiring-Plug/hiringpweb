import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';
import { verifyMessage } from 'npm:viem';

const VERSION = '9.0.0';
const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;
const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.hiringplug.xyz',
  'https://hiringplug.xyz',
];

const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const LOCALHOST_HOST_RE = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;

function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...DEFAULT_ALLOWED_ORIGINS, ...extra];
}

function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return false;
  if (LOCALHOST_ORIGIN_RE.test(origin)) return true;
  return getAllowedOrigins().includes(origin);
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowOrigin = isOriginAllowed(origin) ? origin! : DEFAULT_ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function isDomainAllowed(domain: string, reqOrigin: string | null): boolean {
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain) return false;

  if (reqOrigin && isOriginAllowed(reqOrigin)) {
    try {
      const originHost = new URL(reqOrigin).host.toLowerCase();
      if (cleanDomain !== originHost) return false;
    } catch {
      return false;
    }
  }

  if (LOCALHOST_HOST_RE.test(cleanDomain)) return true;
  const allowedHosts = getAllowedOrigins().map((o) => {
    try {
      return new URL(o).host.toLowerCase();
    } catch {
      return o.toLowerCase();
    }
  });
  return allowedHosts.includes(cleanDomain);
}

function parseSignedMessage(message: string) {
  const extract = (label: string): string | null => {
    const match = message.match(new RegExp(`^${label}:\\s*(.+)$`, 'm'));
    return match ? match[1].trim() : null;
  };
  return {
    domain: extract('Domain'),
    address: extract('Address'),
    nonce: extract('Nonce'),
    issuedAt: extract('Issued At'),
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
    const match = users.find((u: { email?: string }) => u.email?.toLowerCase() === email.toLowerCase());
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', version: VERSION }, 405, corsHeaders);
  }

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Server configuration error', version: VERSION }, 500, corsHeaders);
  }

  try {
    const body = await req.json();
    const { action, address, signature, message, user_token, redirectTo } = body || {};

    if (!address || typeof address !== 'string' || !ETH_ADDRESS_RE.test(address)) {
      return jsonResponse({ error: 'Valid Ethereum wallet address is required.', version: VERSION }, 400, corsHeaders);
    }

    const cleanAddress = address.toLowerCase();
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // 1. NONCE CHALLENGE ISSUANCE
    if (action === 'nonce') {
      const nonce = crypto.randomUUID().replace(/-/g, '');
      const now = Date.now();
      const issuedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + NONCE_TTL_MS).toISOString();

      await supabaseAdmin
        .from('wallet_nonces')
        .delete()
        .eq('wallet_address', cleanAddress)
        .lt('expires_at', issuedAt);

      const { error: nonceInsertError } = await supabaseAdmin
        .from('wallet_nonces')
        .insert([{
          nonce,
          wallet_address: cleanAddress,
          expires_at: expiresAt,
        }]);

      if (nonceInsertError) throw nonceInsertError;

      return jsonResponse({
        nonce,
        issued_at: issuedAt,
        expires_at: expiresAt,
        version: VERSION,
      }, 200, corsHeaders);
    }

    // 2. SIGNATURE + CHALLENGE VALIDATION
    if (!signature || typeof signature !== 'string' || !message || typeof message !== 'string') {
      return jsonResponse({ error: 'Missing address, signature, or message.', version: VERSION }, 400, corsHeaders);
    }

    const parsed = parseSignedMessage(message);
    if (!parsed.domain || !parsed.address || !parsed.nonce || !parsed.issuedAt) {
      return jsonResponse({ error: 'Malformed authentication message.', version: VERSION }, 400, corsHeaders);
    }

    if (parsed.address.toLowerCase() !== cleanAddress) {
      return jsonResponse({ error: 'Message address does not match wallet address.', version: VERSION }, 400, corsHeaders);
    }

    if (!isDomainAllowed(parsed.domain, req.headers.get('Origin'))) {
      return jsonResponse({ error: 'Invalid authentication domain.', version: VERSION }, 403, corsHeaders);
    }

    const issuedAtMs = Date.parse(parsed.issuedAt);
    const nowMs = Date.now();
    if (Number.isNaN(issuedAtMs) || nowMs - issuedAtMs > NONCE_TTL_MS || issuedAtMs - nowMs > MAX_FUTURE_SKEW_MS) {
      return jsonResponse({ error: 'Authentication message expired. Please sign again.', version: VERSION }, 401, corsHeaders);
    }

    // Verify cryptographic signature before consuming the single-use nonce
    const isValid = await verifyMessage({
      address: address as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    });

    if (!isValid) {
      return jsonResponse({ error: 'Invalid signature.', version: VERSION }, 401, corsHeaders);
    }

    // Atomically consume single-use nonce
    const nowIso = new Date(nowMs).toISOString();
    const { data: consumedNonce, error: nonceConsumeError } = await supabaseAdmin
      .from('wallet_nonces')
      .update({ used_at: nowIso })
      .eq('nonce', parsed.nonce)
      .eq('wallet_address', cleanAddress)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .select('id')
      .maybeSingle();

    if (nonceConsumeError) throw nonceConsumeError;
    if (!consumedNonce) {
      return jsonResponse({ error: 'Invalid, expired, or already-used nonce. Please try again.', version: VERSION }, 401, corsHeaders);
    }

    // 3. LINKING FLOW (Authenticated user linking a wallet)
    if (user_token) {
      const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(user_token);

      if (authError || !userData?.user) {
        return jsonResponse({ error: 'UNAUTHORIZED_LINKING', version: VERSION }, 401, corsHeaders);
      }

      const userId = userData.user.id;
      const { data: existing, error: findError } = await supabaseAdmin
        .from('wallets')
        .select('user_id, wallet_address')
        .ilike('wallet_address', cleanAddress)
        .maybeSingle();

      if (findError) throw findError;

      if (existing) {
        if (existing.user_id === userId) {
          return jsonResponse({ success: true, message: 'Already linked.', version: VERSION }, 200, corsHeaders);
        }
        return jsonResponse({ error: 'Wallet linked to another account.', version: VERSION }, 400, corsHeaders);
      }

      const { error: insertError } = await supabaseAdmin
        .from('wallets')
        .insert([{ user_id: userId, wallet_address: cleanAddress }]);

      if (insertError) throw insertError;

      return jsonResponse({ success: true, message: 'Wallet linked successfully!', version: VERSION }, 200, corsHeaders);
    }

    // 4. LOGIN / SIGNUP FLOW
    const { data: walletData, error: walletError } = await supabaseAdmin
      .from('wallets')
      .select('user_id')
      .ilike('wallet_address', cleanAddress)
      .maybeSingle();

    if (walletError) throw walletError;

    let targetEmail: string;
    let finalUserId: string;
    let isSignup = false;

    if (!walletData) {
      isSignup = true;
      targetEmail = `${cleanAddress}@wallet.local`;
      const defaultUsername = address.slice(0, 8);

      const existing = await findAuthUserByEmail(supabaseAdmin, targetEmail);

      if (!existing) {
        const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
          email: targetEmail,
          email_confirm: true,
          user_metadata: {
            wallet_address: cleanAddress,
            role: 'talent',
            username: defaultUsername,
          },
        });
        if (createError) throw createError;

        finalUserId = newUser.user.id;

        const { error: walletInsertErr } = await supabaseAdmin
          .from('wallets')
          .insert([{ user_id: finalUserId, wallet_address: cleanAddress }]);
        if (walletInsertErr) throw walletInsertErr;

        const { error: profileUpsertErr } = await supabaseAdmin
          .from('profiles')
          .upsert([{
            id: finalUserId,
            username: defaultUsername,
            role: 'talent',
            updated_at: nowIso,
          }], { onConflict: 'id' });
        if (profileUpsertErr) {
          console.error('[Wallet-Auth] Profile upsert error:', profileUpsertErr.message);
        }
      } else {
        finalUserId = existing.id;
        const { error: repairWalletErr } = await supabaseAdmin
          .from('wallets')
          .upsert([{ user_id: finalUserId, wallet_address: cleanAddress }], { onConflict: 'wallet_address' });
        if (repairWalletErr) throw repairWalletErr;
      }
    } else {
      finalUserId = walletData.user_id;
      const { data: userAuth, error: userError } = await supabaseAdmin.auth.admin.getUserById(finalUserId);

      if (userError || !userAuth?.user?.email) {
        return jsonResponse({ error: 'Account associated with this wallet not found.', version: VERSION }, 404, corsHeaders);
      }

      targetEmail = userAuth.user.email;
    }

    let safeRedirectTo: string | undefined;
    if (typeof redirectTo === 'string' && redirectTo.trim()) {
      try {
        const parsedRedirect = new URL(redirectTo);
        if (isOriginAllowed(parsedRedirect.origin)) {
          safeRedirectTo = redirectTo;
        }
      } catch {
        // Ignore invalid redirectTo
      }
    }

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
      options: {
        redirectTo: safeRedirectTo,
      },
    });

    if (linkError) throw linkError;

    return jsonResponse({
      success: true,
      is_signup: isSignup,
      target_email: targetEmail,
      user_id: finalUserId,
      action_link: linkData.properties.action_link,
      version: VERSION,
    }, 200, corsHeaders);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Authentication failed';
    console.error(`[Wallet-Auth Error] ${message}`);
    return jsonResponse({ error: message, version: VERSION }, 400, corsHeaders);
  }
});
