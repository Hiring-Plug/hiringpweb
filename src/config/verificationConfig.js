// Centralized pricing and step configuration for Project Paid Verification.
// Keep base fee and per-skip amount here (and mirrored on the server) — never hardcode in UI components.

export const VERIFICATION_PRICING = Object.freeze({
    BASE_FEE_CENTS: 1900, // $19.00
    SKIP_FEE_CENTS: 750,  // $7.50 per skipped step (max $49.00 if all 4 skipped)
    CURRENCY: 'USD',
});

export const JOB_POST_LIMITS = Object.freeze({
    FREE_PROJECT_MAX_JOBS: 3,
    // When true, every created/published job permanently uses a slot; deleting or closing does not refund it.
    COUNT_DELETED_AND_CLOSED: true,
});

export const PAYMENT_CONFIG = Object.freeze({
    CHAIN_NAME: 'BNB Smart Chain (BSC)',
    ACCEPTED_TOKENS: ['USDT', 'USDC'],
    RECEIVING_WALLET: (import.meta.env.VITE_VERIFICATION_RECEIVING_WALLET || '').trim(),
});

export const VERIFICATION_STEPS = [
    {
        key: 'domain',
        field: 'domain',
        skippedField: 'domain_skipped',
        shortLabel: 'Domain',
        title: 'Project Domain',
        subtitle: 'Enter your project’s official website domain so our team can verify ownership.',
        placeholder: 'e.g. uniswap.org or https://app.uniswap.org',
        helper: 'Must be a valid domain name (e.g. yourproject.xyz). Format is checked now; ownership is reviewed after payment.',
    },
    {
        key: 'x_account',
        field: 'x_account',
        skippedField: 'x_skipped',
        shortLabel: 'X',
        title: 'Project X Account',
        subtitle: 'Provide your project’s official X (Twitter) handle or profile URL.',
        placeholder: 'e.g. @yourproject or https://x.com/yourproject',
        helper: 'Accepted formats: @handle or https://x.com/handle (1–15 letters, numbers, or underscores).',
    },
    {
        key: 'founder_linkedin',
        field: 'founder_linkedin',
        skippedField: 'founder_skipped',
        shortLabel: 'Founder',
        title: 'Founder LinkedIn',
        subtitle: 'Share the LinkedIn profile URL of a founder or core team lead.',
        placeholder: 'e.g. https://www.linkedin.com/in/founder-name',
        helper: 'Must be a valid LinkedIn profile URL (linkedin.com/in/...).',
    },
    {
        key: 'token_contract',
        field: 'token_contract',
        skippedField: 'contract_skipped',
        shortLabel: 'Contract',
        title: 'Token Contract Address',
        subtitle: 'Provide your token’s deployed smart contract address on any supported chain.',
        placeholder: 'e.g. 0x... (EVM/Move), Solana mint, TON, Tron, or Cosmos address',
        helper: 'Supports EVM (0x + 40 hex), Solana, Sui/Aptos, TON, Tron, Cosmos (bech32), and NEAR.',
    },
];

export const VERIFICATION_STATUS_META = {
    unverified: { label: 'Unverified', variant: 'default' },
    draft: { label: 'Draft', variant: 'default' },
    awaiting_payment: { label: 'Awaiting Payment', variant: 'warning' },
    paid: { label: 'Paid', variant: 'orange' },
    pending_review: { label: 'Pending Review', variant: 'orange' },
    verified: { label: 'Verified', variant: 'success' },
    rejected: { label: 'Rejected', variant: 'danger' },
};

export function getJobLimitState(totalJobsPosted, verification) {
    const isVerified = verification?.status === 'verified';
    const used = Math.max(0, Number(totalJobsPosted) || 0);
    const limit = JOB_POST_LIMITS.FREE_PROJECT_MAX_JOBS;
    const isLimitReached = !isVerified && used >= limit;
    const remaining = isVerified ? Infinity : Math.max(0, limit - used);
    return { isVerified, used, limit, isLimitReached, remaining };
}

export function formatUsdFromCents(cents) {
    const safeCents = Number.isFinite(Number(cents)) ? Number(cents) : 0;
    const dollars = safeCents / 100;
    return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

export function getProvidedChecks(verification) {
    if (!verification) return [];
    return VERIFICATION_STEPS.filter((step) => Boolean(verification[step.field]));
}

export function getSkippedChecks(verification) {
    if (!verification) return [];
    return VERIFICATION_STEPS.filter(
        (step) => Boolean(verification[step.skippedField]) && !verification[step.field],
    );
}
