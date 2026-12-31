import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.hiringplug.xyz',
  'https://hiringplug.xyz',
];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const DECIMALS_SELECTOR = '0x313ce567';

// BSC Mainnet canonical contracts (can be overridden via env for BSC Testnet)
const DEFAULT_BSC_USDT = '0x55d398326f99059ff775485246999027b3197955';
const DEFAULT_BSC_USDC = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';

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

class RpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RpcError';
  }
}

async function callBscRpc(method: string, params: unknown[]): Promise<unknown> {
  const rpcUrl = Deno.env.get('BSC_RPC_URL')?.trim();
  const bscScanKey = Deno.env.get('BSCSCAN_API_KEY')?.trim();

  if (rpcUrl) {
    let res: Response;
    try {
      res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
    } catch {
      throw new RpcError('Unable to reach BNB Smart Chain RPC right now. Please try again in a moment.');
    }

    if (!res.ok) {
      throw new RpcError(`BNB Smart Chain RPC returned HTTP ${res.status}. Please retry shortly.`);
    }

    let data: { result?: unknown; error?: { message?: string } };
    try {
      data = await res.json();
    } catch {
      throw new RpcError('Invalid response from BNB Smart Chain RPC. Please retry.');
    }

    if (data.error) {
      throw new RpcError(data.error.message || 'BNB Smart Chain RPC error. Please retry.');
    }

    return data.result;
  }

  if (bscScanKey) {
    const base = Deno.env.get('BSCSCAN_API_URL')?.trim() || 'https://api.bscscan.com/api';
    const qs = new URLSearchParams({ module: 'proxy', apikey: bscScanKey });

    if (method === 'eth_getTransactionReceipt') {
      qs.set('action', 'eth_getTransactionReceipt');
      qs.set('txhash', String(params[0]));
    } else if (method === 'eth_getTransactionByHash') {
      qs.set('action', 'eth_getTransactionByHash');
      qs.set('txhash', String(params[0]));
    } else if (method === 'eth_blockNumber') {
      qs.set('action', 'eth_blockNumber');
    } else if (method === 'eth_call') {
      const callObj = params[0] as { to: string; data: string };
      qs.set('action', 'eth_call');
      qs.set('to', callObj.to);
      qs.set('data', callObj.data);
      qs.set('tag', 'latest');
    } else {
      throw new RpcError(`Unsupported BscScan proxy method: ${method}`);
    }

    let res: Response;
    try {
      res = await fetch(`${base}?${qs.toString()}`);
    } catch {
      throw new RpcError('Unable to reach BscScan API right now. Please try again.');
    }

    if (!res.ok) {
      throw new RpcError(`BscScan API returned HTTP ${res.status}. Please retry shortly.`);
    }

    const data = await res.json();
    if (data.error) {
      throw new RpcError(data.error.message || 'BscScan API error. Please retry.');
    }
    return data.result;
  }

  throw new Error('Missing BSC_RPC_URL or BSCSCAN_API_KEY environment variable.');
}

function formatUnits(value: bigint, decimals: number): string {
  const divisor = 10n ** BigInt(decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  if (fraction === 0n) return whole.toString();
  const fracStr = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${whole}.${fracStr.slice(0, 6)}`;
}

async function sendAdminPendingReviewEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  projectId: string,
  verification: Record<string, unknown>,
  amountToken: string,
  tokenSymbol: string,
) {
  try {
    const adminEmail =
      Deno.env.get('ADMIN_EMAIL')?.trim() ||
      (Deno.env.get('ADMIN_EMAILS') || '').split(',').map((s) => s.trim()).filter(Boolean)[0];

    if (!adminEmail) {
      console.warn('[verify-verification-payment] ADMIN_EMAIL not set; skipping admin notification.');
      return;
    }

    const { data: proj } = await supabaseAdmin
      .from('profiles')
      .select('full_name, username, referred_by_bd_id')
      .eq('id', projectId)
      .maybeSingle();

    let bdLabel = 'None';
    if (proj?.referred_by_bd_id) {
      const { data: bd } = await supabaseAdmin
        .from('profiles')
        .select('username, bd_referral_code')
        .eq('id', proj.referred_by_bd_id)
        .maybeSingle();
      if (bd) {
        bdLabel = `@${bd.username || 'bd'} (${bd.bd_referral_code || ''})`;
      }
    }

    const projectName = proj?.full_name || proj?.username || projectId;
    const appUrl = (Deno.env.get('APP_URL')?.trim() || 'https://www.hiringplug.xyz').replace(/\/+$/, '');
    const adminLink = `${appUrl}/3476admin2025?tab=verifications&projectId=${encodeURIComponent(projectId)}`;

    const stepSummary = [
      `Domain: ${verification.domain ? `Provided (${verification.domain})` : verification.domain_skipped ? 'Skipped' : 'Not provided'}`,
      `X Account: ${verification.x_account ? `Provided (${verification.x_account})` : verification.x_skipped ? 'Skipped' : 'Not provided'}`,
      `Founder LinkedIn: ${verification.founder_linkedin ? `Provided (${verification.founder_linkedin})` : verification.founder_skipped ? 'Skipped' : 'Not provided'}`,
      `Token Contract: ${verification.token_contract ? `Provided (${verification.token_contract})` : verification.contract_skipped ? 'Skipped' : 'Not provided'}`,
    ];

    const feeDisplay = `${amountToken} ${tokenSymbol} ($${((Number(verification.total_fee_cents) || 0) / 100).toFixed(2)})`;
    const subject = `Verification Pending Review: ${projectName}`;
    const text = [
      `Project "${projectName}" has paid for verification and is pending review.`,
      '',
      `Fee Paid: ${feeDisplay}`,
      `Referring BD: ${bdLabel}`,
      '',
      'Steps:',
      ...stepSummary.map((s) => `- ${s}`),
      '',
      `Review in Admin Queue: ${adminLink}`,
    ].join('\n');

    const html = `
      <div style="font-family: sans-serif; color: #222; max-width: 560px; margin: 0 auto;">
        <h2 style="color: #ED5000;">Project Verification Pending Review</h2>
        <p><strong>${projectName}</strong> has completed on-chain payment and is ready for review.</p>
        <p><strong>Fee Paid:</strong> ${feeDisplay}<br/><strong>Referring BD:</strong> ${bdLabel}</p>
        <ul>${stepSummary.map((s) => `<li>${s}</li>`).join('')}</ul>
        <p style="margin-top: 20px;">
          <a href="${adminLink}" style="background:#ED5000;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;">
            Review in Admin Queue
          </a>
        </p>
      </div>
    `;

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
      console.log(`[MOCK ADMIN EMAIL] To=${adminEmail}, Subject=${subject}, Link=${adminLink}`);
      return;
    }

    const fromAddress = Deno.env.get('RESEND_FROM_EMAIL') || 'Hiring Plug <notifications@hiringplug.xyz>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({ from: fromAddress, to: adminEmail, subject, html, text }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[verify-verification-payment] Admin email error:', res.status, errBody);
    }
  } catch (err) {
    console.error('[verify-verification-payment] Failed to send admin notification:', err);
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
  const receivingWalletRaw = Deno.env.get('VERIFICATION_RECEIVING_WALLET')?.trim();

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !receivingWalletRaw) {
    return jsonResponse(
      { error: 'Payment verification is not configured on the server (missing receiving wallet).' },
      500,
      corsHeaders,
    );
  }

  const receivingWallet = receivingWalletRaw.toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(receivingWallet)) {
    return jsonResponse({ error: 'Invalid server receiving wallet configuration.' }, 500, corsHeaders);
  }

  // 1. Require login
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
    // 2. Own-project check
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
      return jsonResponse({ error: 'Only project accounts can submit verification payments.' }, 403, corsHeaders);
    }

    const { data: verification, error: verifErr } = await supabaseAdmin
      .from('project_verifications')
      .select('*')
      .eq('project_id', user.id)
      .maybeSingle();

    if (verifErr) throw verifErr;
    if (!verification || verification.project_id !== user.id) {
      return jsonResponse({ error: 'No verification record found for your project.' }, 404, corsHeaders);
    }

    if (['paid', 'pending_review', 'verified'].includes(verification.status)) {
      return jsonResponse(
        { error: 'Verification payment has already been completed.', code: 'ALREADY_PAID' },
        409,
        corsHeaders,
      );
    }

    if (verification.status !== 'awaiting_payment') {
      return jsonResponse(
        { error: 'Complete or skip the 4 verification steps before submitting payment.' },
        400,
        corsHeaders,
      );
    }

    const body = await req.json();
    const rawTxHash = typeof body?.txHash === 'string' ? body.txHash.trim() : '';
    if (!TX_HASH_RE.test(rawTxHash)) {
      return jsonResponse(
        { error: 'Please enter a valid transaction hash (0x followed by 64 hex characters).', code: 'INVALID_HASH' },
        400,
        corsHeaders,
      );
    }
    const txHash = rawTxHash.toLowerCase();

    // 3. Reject hash already used on any project
    const { data: duplicateRow } = await supabaseAdmin
      .from('project_verifications')
      .select('id, project_id')
      .ilike('payment_tx_hash', txHash)
      .maybeSingle();

    if (duplicateRow) {
      return jsonResponse(
        { error: 'This transaction hash has already been used for another verification.', code: 'TX_ALREADY_USED' },
        409,
        corsHeaders,
      );
    }

    // 4. On-chain verification
    const usdtContract = (Deno.env.get('BSC_USDT_CONTRACT')?.trim() || DEFAULT_BSC_USDT).toLowerCase();
    const usdcContract = (Deno.env.get('BSC_USDC_CONTRACT')?.trim() || DEFAULT_BSC_USDC).toLowerCase();
    const acceptedContracts: Record<string, string> = {
      [usdtContract]: 'USDT',
      [usdcContract]: 'USDC',
    };
    const minConfirmations = Math.max(1, Number(Deno.env.get('BSC_MIN_CONFIRMATIONS') || 3));

    const receipt = (await callBscRpc('eth_getTransactionReceipt', [txHash])) as {
      status?: string;
      blockNumber?: string;
      logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
    } | null;

    if (!receipt) {
      const pendingTx = (await callBscRpc('eth_getTransactionByHash', [txHash])) as {
        blockNumber?: string | null;
      } | null;
      if (pendingTx) {
        return jsonResponse(
          {
            error: 'Transaction is still pending confirmation on BNB Smart Chain. Wait a moment and retry.',
            code: 'TX_PENDING',
          },
          409,
          corsHeaders,
        );
      }
      return jsonResponse(
        {
          error: 'Transaction not found on BNB Smart Chain yet. If you just sent it, wait a few seconds and retry.',
          code: 'TX_PENDING',
        },
        409,
        corsHeaders,
      );
    }

    if (receipt.status !== '0x1') {
      return jsonResponse(
        { error: 'This transaction failed or reverted on-chain.', code: 'TX_FAILED' },
        400,
        corsHeaders,
      );
    }

    const latestBlockHex = (await callBscRpc('eth_blockNumber', [])) as string;
    const latestBlock = Number(BigInt(latestBlockHex));
    const receiptBlock = Number(BigInt(receipt.blockNumber || '0x0'));
    const confirmations = Math.max(0, latestBlock - receiptBlock + 1);

    if (confirmations < minConfirmations) {
      return jsonResponse(
        {
          error: `Transaction has ${confirmations} of ${minConfirmations} required confirmations. Please wait a moment and retry.`,
          code: 'INSUFFICIENT_CONFIRMATIONS',
          confirmations,
          required_confirmations: minConfirmations,
        },
        409,
        corsHeaders,
      );
    }

    const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
    const transferLogs = logs.filter(
      (log) =>
        Array.isArray(log.topics) &&
        log.topics.length >= 3 &&
        log.topics[0]?.toLowerCase() === TRANSFER_TOPIC,
    );

    if (transferLogs.length === 0) {
      return jsonResponse(
        { error: 'No USDT or USDC token transfer was found in this transaction.', code: 'WRONG_TOKEN' },
        400,
        corsHeaders,
      );
    }

    const acceptedTokenLogs = transferLogs.filter(
      (log) => log.address && acceptedContracts[log.address.toLowerCase()],
    );

    if (acceptedTokenLogs.length === 0) {
      return jsonResponse(
        { error: 'Wrong token: only USDT or USDC on BNB Smart Chain are accepted.', code: 'WRONG_TOKEN' },
        400,
        corsHeaders,
      );
    }

    const matchingRecipientLogs = acceptedTokenLogs.filter((log) => {
      const topicTo = log.topics?.[2]?.toLowerCase() || '';
      const recipientAddr = topicTo.length >= 40 ? `0x${topicTo.slice(-40)}` : '';
      return recipientAddr === receivingWallet;
    });

    if (matchingRecipientLogs.length === 0) {
      return jsonResponse(
        { error: 'Wrong recipient: transfer was not sent to our receiving wallet address.', code: 'WRONG_RECIPIENT' },
        400,
        corsHeaders,
      );
    }

    // Read token decimals directly from the contract (do not assume)
    const tokenAddress = matchingRecipientLogs[0].address!.toLowerCase();
    const tokenSymbol = acceptedContracts[tokenAddress];

    const decimalsHex = (await callBscRpc('eth_call', [
      { to: tokenAddress, data: DECIMALS_SELECTOR },
      'latest',
    ])) as string;

    const decimals = Number(BigInt(decimalsHex || '0x0'));
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
      throw new RpcError('Could not read token decimals from contract. Please retry.');
    }

    // Sum transferred amount for this token to our receiving wallet
    let totalTransferredUnits = 0n;
    for (const log of matchingRecipientLogs) {
      if (log.address?.toLowerCase() === tokenAddress && log.data && log.data !== '0x') {
        totalTransferredUnits += BigInt(log.data);
      }
    }

    const requiredCents = BigInt(verification.total_fee_cents);
    const requiredUnits = (requiredCents * (10n ** BigInt(decimals))) / 100n;
    const transferredFormatted = formatUnits(totalTransferredUnits, decimals);
    const requiredFormatted = (Number(verification.total_fee_cents) / 100).toFixed(2);

    if (totalTransferredUnits < requiredUnits) {
      return jsonResponse(
        {
          error: `Underpayment: received ${transferredFormatted} ${tokenSymbol}, but ${requiredFormatted} ${tokenSymbol} is required.`,
          code: 'UNDERPAYMENT',
          received: transferredFormatted,
          required: requiredFormatted,
          token: tokenSymbol,
        },
        400,
        corsHeaders,
      );
    }

    // 5. Record payment: set status to 'paid' then 'pending_review'
    const nowIso = new Date().toISOString();
    const { error: paidErr } = await supabaseAdmin
      .from('project_verifications')
      .update({
        status: 'paid',
        payment_tx_hash: txHash,
        payment_token: tokenSymbol,
        payment_amount_token: transferredFormatted,
        payment_amount_cents: verification.total_fee_cents,
        payment_chain: 'bsc',
        paid_at: nowIso,
      })
      .eq('project_id', user.id);

    if (paidErr) {
      if (paidErr.code === '23505') {
        return jsonResponse(
          { error: 'This transaction hash has already been used for another verification.', code: 'TX_ALREADY_USED' },
          409,
          corsHeaders,
        );
      }
      throw paidErr;
    }

    const { data: finalVerification, error: reviewErr } = await supabaseAdmin
      .from('project_verifications')
      .update({ status: 'pending_review' })
      .eq('project_id', user.id)
      .select('*')
      .single();

    if (reviewErr) throw reviewErr;

    // Non-blocking admin email notification
    await sendAdminPendingReviewEmail(
      supabaseAdmin,
      user.id,
      finalVerification,
      transferredFormatted,
      tokenSymbol,
    );

    return jsonResponse(
      {
        verification: finalVerification,
        confirmations,
      },
      200,
      corsHeaders,
    );
  } catch (err) {
    if (err instanceof RpcError) {
      return jsonResponse({ error: err.message, code: 'RPC_ERROR' }, 503, corsHeaders);
    }
    console.error('verify-verification-payment error:', err);
    return jsonResponse({ error: 'Internal server error.' }, 500, corsHeaders);
  }
});
