// Format validators for the 4 project verification steps.
// Note: These validate format only — they NEVER auto-confirm that a check is verified.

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

export function validateDomain(rawValue) {
    const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!raw) {
        return { valid: false, normalized: '', error: 'Please enter a project domain or click Skip.' };
    }

    let hostname = raw;
    try {
        const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        const url = new URL(withProtocol);
        hostname = url.hostname.toLowerCase();
    } catch {
        return { valid: false, normalized: '', error: 'Please enter a valid domain (e.g. yourproject.xyz).' };
    }

    if (
        !hostname ||
        hostname === 'localhost' ||
        hostname.endsWith('.local') ||
        IPV4_RE.test(hostname) ||
        !DOMAIN_RE.test(hostname)
    ) {
        return {
            valid: false,
            normalized: '',
            error: 'Please enter a valid public domain name (e.g. yourproject.xyz).',
        };
    }

    return { valid: true, normalized: hostname, error: null };
}

export function validateXAccount(rawValue) {
    const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!raw) {
        return { valid: false, normalized: '', error: 'Please enter an X handle or URL, or click Skip.' };
    }

    let handle = '';
    if (/^https?:\/\//i.test(raw) || /^(?:www\.)?(?:x\.com|twitter\.com)\//i.test(raw)) {
        try {
            const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
            const url = new URL(withProtocol);
            const host = url.hostname.toLowerCase().replace(/^www\./, '');
            if (host !== 'x.com' && host !== 'twitter.com') {
                return {
                    valid: false,
                    normalized: '',
                    error: 'X URL must be on x.com or twitter.com.',
                };
            }
            const segments = url.pathname.split('/').filter(Boolean);
            handle = (segments[0] || '').replace(/^@/, '');
            const reserved = new Set(['home', 'explore', 'search', 'notifications', 'messages', 'i', 'intent', 'share']);
            if (!handle || reserved.has(handle.toLowerCase())) {
                return {
                    valid: false,
                    normalized: '',
                    error: 'Please provide a specific X profile URL (e.g. https://x.com/yourproject).',
                };
            }
        } catch {
            return { valid: false, normalized: '', error: 'Please enter a valid X handle or URL.' };
        }
    } else {
        handle = raw.replace(/^@/, '');
    }

    if (!X_HANDLE_RE.test(handle)) {
        return {
            valid: false,
            normalized: '',
            error: 'X handles must be 1–15 characters (letters, numbers, or underscores only).',
        };
    }

    return { valid: true, normalized: `@${handle}`, error: null };
}

export function validateFounderLinkedin(rawValue) {
    const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!raw) {
        return { valid: false, normalized: '', error: 'Please enter a founder LinkedIn URL or click Skip.' };
    }

    try {
        const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        const url = new URL(withProtocol);
        const host = url.hostname.toLowerCase().replace(/^www\./, '');
        if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
            return {
                valid: false,
                normalized: '',
                error: 'Please enter a valid linkedin.com profile URL.',
            };
        }
        const path = url.pathname.replace(/\/+$/, '');
        if (!/^\/(?:in|pub)\/[A-Za-z0-9%._-]+/i.test(path)) {
            return {
                valid: false,
                normalized: '',
                error: 'LinkedIn URL must point to a founder profile (e.g. https://linkedin.com/in/name).',
            };
        }
        return {
            valid: true,
            normalized: `https://www.linkedin.com${path}`,
            error: null,
        };
    } catch {
        return {
            valid: false,
            normalized: '',
            error: 'Please enter a valid LinkedIn profile URL (e.g. https://linkedin.com/in/name).',
        };
    }
}

export function validateTokenContract(rawValue) {
    const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!raw) {
        return { valid: false, normalized: '', error: 'Please enter a token contract address or click Skip.' };
    }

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
        return {
            valid: false,
            normalized: '',
            error: 'Enter a valid contract address (EVM 0x..., Solana, Sui/Aptos, TON, Tron, Cosmos, or NEAR).',
        };
    }

    return { valid: true, normalized: raw, error: null };
}

export function validateVerificationStep(stepKey, value) {
    switch (stepKey) {
        case 'domain':
            return validateDomain(value);
        case 'x_account':
            return validateXAccount(value);
        case 'founder_linkedin':
            return validateFounderLinkedin(value);
        case 'token_contract':
            return validateTokenContract(value);
        default:
            return { valid: false, normalized: '', error: 'Unknown verification step.' };
    }
}
