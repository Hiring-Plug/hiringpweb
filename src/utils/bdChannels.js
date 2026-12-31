/**
 * Shared BD official-channel normalization helpers.
 * Used by BD profile saving and reused by the public verification page.
 */

export const BD_CHANNEL_TYPES = ['telegram', 'x', 'discord', 'email'];

/**
 * Strip URL query parameters (e.g. tracking params like ?s=20, ?utm_source=...)
 * hash fragments, and trailing slashes.
 */
function stripTrackingAndSlashes(value) {
    return value
        .replace(/[?#].*$/, '')
        .replace(/\/+$/, '')
        .trim();
}

/**
 * Normalize a single BD official channel entry.
 * Returns null if the input is empty.
 *
 * Examples:
 * - telegram: "t.me/Name", "@Name", "https://telegram.me/name" -> "telegram:name"
 * - x: "x.com/Handle", "https://twitter.com/Handle?s=20", "@Handle" -> "x:handle"
 * - discord: "UserName" -> "username"
 * - email: " User@Example.com " -> "user@example.com"
 *
 * @param {'telegram'|'x'|'discord'|'email'} type
 * @param {string|null|undefined} rawValue
 * @returns {string|null}
 */
export function normalizeBdChannel(type, rawValue) {
    if (rawValue === null || rawValue === undefined) return null;
    const trimmed = String(rawValue).trim();
    if (!trimmed) return null;

    const cleaned = stripTrackingAndSlashes(trimmed).toLowerCase();
    if (!cleaned) return null;

    switch (type) {
        case 'telegram': {
            let handle = cleaned;
            if (handle.startsWith('telegram:')) {
                handle = handle.slice('telegram:'.length);
            }
            handle = handle
                .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|telegram\.dog)\//, '')
                .replace(/^(www\.)?(t\.me|telegram\.me|telegram\.dog)\//, '')
                .replace(/^@+/, '')
                .replace(/^\/+|\/+$/g, '')
                .trim();
            return handle ? `telegram:${handle}` : null;
        }

        case 'x': {
            let handle = cleaned;
            if (handle.startsWith('x:')) {
                handle = handle.slice('x:'.length);
            } else if (handle.startsWith('twitter:')) {
                handle = handle.slice('twitter:'.length);
            }
            handle = handle
                .replace(/^https?:\/\/(www\.|mobile\.)?(x\.com|twitter\.com)\//, '')
                .replace(/^(www\.|mobile\.)?(x\.com|twitter\.com)\//, '')
                .replace(/^@+/, '')
                .replace(/^\/+|\/+$/g, '')
                .trim();
            return handle ? `x:${handle}` : null;
        }

        case 'discord': {
            let handle = cleaned;
            if (handle.startsWith('discord:')) {
                handle = handle.slice('discord:'.length);
            }
            handle = handle
                .replace(/^@+/, '')
                .replace(/^\/+|\/+$/g, '')
                .trim();
            return handle || null;
        }

        case 'email': {
            const email = cleaned
                .replace(/^mailto:/, '')
                .replace(/\/+$/, '')
                .trim();
            return email || null;
        }

        default:
            return cleaned;
    }
}

/**
 * Normalize all four BD official channel fields at once.
 * @param {{ telegram?: string, x?: string, discord?: string, email?: string }} input
 * @returns {{ telegram: string|null, x: string|null, discord: string|null, email: string|null }}
 */
export function normalizeBdChannels(input = {}) {
    return {
        telegram: normalizeBdChannel('telegram', input.telegram),
        x: normalizeBdChannel('x', input.x),
        discord: normalizeBdChannel('discord', input.discord),
        email: normalizeBdChannel('email', input.email),
    };
}
