/**
 * Sorts jobs so that hot (`is_high_demand`) listings always appear first,
 * and within each group (hot / non-hot) jobs are ordered newest-first by `created_at`.
 * When `is_high_demand` is disabled, a job automatically falls back to its
 * chronological position by `created_at`.
 */
export function sortJobsHotFirst(a, b) {
    const hotDiff = Number(Boolean(b?.is_high_demand)) - Number(Boolean(a?.is_high_demand));
    if (hotDiff !== 0) return hotDiff;

    const timeA = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b?.created_at ? new Date(b.created_at).getTime() : 0;
    return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
}
