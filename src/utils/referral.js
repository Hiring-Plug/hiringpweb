const REF_STORAGE_KEY = 'hp_ref_code';
const REF_COOKIE_NAME = 'hp_ref_code';
const REF_CODE_RE = /^[A-Za-z0-9_-]{3,32}$/;

function readCookie(name) {
    if (typeof document === 'undefined') return '';
    const prefix = `${name}=`;
    const parts = document.cookie.split(';');
    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
            return decodeURIComponent(trimmed.slice(prefix.length));
        }
    }
    return '';
}

function writeCookie(name, value, days = 30) {
    if (typeof document === 'undefined') return;
    const maxAge = days * 24 * 60 * 60;
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function getStoredReferralCode() {
    let code = '';
    try {
        code = localStorage.getItem(REF_STORAGE_KEY) || '';
    } catch {
        code = '';
    }
    if (!code) {
        code = readCookie(REF_COOKIE_NAME);
    }
    return code && REF_CODE_RE.test(code.trim()) ? code.trim().toUpperCase() : '';
}

/**
 * Captures ?ref=CODE from any landing page URL.
 * First referrer wins: if a code is already stored, it is NOT overwritten.
 */
export function captureReferralFromUrl(search) {
    if (!search) return getStoredReferralCode();
    const params = new URLSearchParams(search);
    const rawRef = (params.get('ref') || '').trim();
    if (!rawRef || !REF_CODE_RE.test(rawRef)) {
        return getStoredReferralCode();
    }

    const existing = getStoredReferralCode();
    if (existing) {
        return existing;
    }

    const normalized = rawRef.toUpperCase();
    try {
        localStorage.setItem(REF_STORAGE_KEY, normalized);
    } catch {
        // Ignore storage errors
    }
    writeCookie(REF_COOKIE_NAME, normalized, 30);
    return normalized;
}
