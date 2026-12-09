const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FREE_EMAIL_DOMAINS = new Set([
    // Google
    'gmail.com',
    'googlemail.com',
    // Microsoft
    'outlook.com',
    'hotmail.com',
    'live.com',
    'msn.com',
    'passport.com',
    // Yahoo
    'yahoo.com',
    'yahoo.co.uk',
    'yahoo.fr',
    'yahoo.de',
    'yahoo.ca',
    'yahoo.in',
    'ymail.com',
    'rocketmail.com',
    // Apple
    'icloud.com',
    'me.com',
    'mac.com',
    // Proton / Tuta / Zoho / GMX / AOL / Fastmail / Yandex / Mail.ru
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
    // Internal / Disposable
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
