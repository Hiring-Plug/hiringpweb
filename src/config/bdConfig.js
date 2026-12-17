// Centralized configuration for the Business Developer (BD) referral & commission system.
// All amounts, percentages, hold periods, and thresholds live here (mirrored on the server).

export const BD_CONFIG = Object.freeze({
    TOKEN_SYMBOL: 'HPLUG',
    TOKEN_UPFRONT_AMOUNT: 50,         // 50 HPLUG after verification payment confirmed + admin approved
    TOKEN_UPFRONT_HOLD_DAYS: 7,       // Held for 7 days
    VERIFICATION_FEE_PCT: 10,         // 10% USD on verification fee
    TOKEN_AFTER_SPEND_AMOUNT: 150,    // 150 HPLUG when cumulative service spend >= threshold
    SPEND_THRESHOLD_CENTS: 30000,     // $300.00 default threshold (excluding verification fee)
    SERVICE_SPEND_PCT: 10,            // 10% USD on confirmed platform service spend
    SERVICE_SPEND_WINDOW_MONTHS: 3,   // 3 months starting from project's first confirmed payment
});

export function formatCommissionAmount(amount, currency) {
    const num = Number(amount) || 0;
    if (currency === 'USD') {
        return `$${num.toFixed(2)}`;
    }
    return `${Number.isInteger(num) ? num : num.toFixed(2)} ${currency || BD_CONFIG.TOKEN_SYMBOL}`;
}
