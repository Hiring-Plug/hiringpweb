import blockedDomains from '../config/blockedEmailDomains.json';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FREE_EMAIL_DOMAINS = new Set(
    (Array.isArray(blockedDomains) ? blockedDomains : []).map((d) => String(d).trim().toLowerCase()),
);

export function getEmailDomain(email) {
    if (typeof email !== 'string') return '';
    const trimmed = email.trim().toLowerCase();
    const atIndex = trimmed.lastIndexOf('@');
    if (atIndex === -1) return '';
    return trimmed.slice(atIndex + 1);
}

export function isBusinessEmail(email) {
    if (typeof email !== 'string') return false;
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) return false;
    const domain = getEmailDomain(trimmed);
    if (!domain || FREE_EMAIL_DOMAINS.has(domain)) return false;
    return true;
}

export function validateProjectEmail(email) {
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        return {
            valid: false,
            error: 'Please enter a valid business email address.',
        };
    }

    if (!isBusinessEmail(email)) {
        return {
            valid: false,
            error: 'Project accounts must use a company or business email address (personal providers like Gmail, Yahoo, or Outlook are not allowed).',
        };
    }

    return { valid: true };
}
