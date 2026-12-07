const PENDING_APPLY_KEY = 'hp_pending_apply';

export function savePendingApply({ jobId, sourcePath = '/projects', isExternal = false, externalUrl = null }) {
    if (!jobId) return;
    try {
        sessionStorage.setItem(
            PENDING_APPLY_KEY,
            JSON.stringify({
                jobId: String(jobId),
                returnTo: `/app/jobs/${jobId}?apply=1`,
                sourcePath,
                isExternal: !!isExternal,
                externalUrl: externalUrl || null,
                createdAt: Date.now(),
            }),
        );
    } catch {
        // Ignore storage errors
    }
}

export function getPendingApply() {
    try {
        const raw = sessionStorage.getItem(PENDING_APPLY_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        // Expire stale intents after 1 hour
        if (parsed?.createdAt && Date.now() - parsed.createdAt > 60 * 60 * 1000) {
            sessionStorage.removeItem(PENDING_APPLY_KEY);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function clearPendingApply() {
    try {
        sessionStorage.removeItem(PENDING_APPLY_KEY);
    } catch {
        // Ignore storage errors
    }
}
