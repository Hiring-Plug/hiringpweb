import { supabase } from '../supabaseClient';

async function ensureValidSessionBeforeCall() {
    if (!supabase) return;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        window.dispatchEvent(new CustomEvent('hp-session-expired'));
        throw new Error('Your session has expired. Please sign in again.');
    }
    const expiresAtMs = (session.expires_at || 0) * 1000;
    if (expiresAtMs > 0 && expiresAtMs - Date.now() < 60 * 1000) {
        const { data: refreshed, error } = await supabase.auth.refreshSession();
        if (error || !refreshed?.session) {
            window.dispatchEvent(new CustomEvent('hp-session-expired'));
            throw new Error('Your session has expired. Please sign in again.');
        }
    }
}

async function invokeBdFn(body) {
    if (!supabase) {
        throw new Error('Supabase client is not configured.');
    }

    await ensureValidSessionBeforeCall();
    const { data, error } = await supabase.functions.invoke('bd-commission', { body });

    if (error) {
        let serverMessage = '';
        let status = error?.context?.status;
        try {
            if (error.context && typeof error.context.json === 'function') {
                const parsed = await error.context.json();
                serverMessage = parsed?.error || '';
            }
        } catch {
            // Ignore JSON parse failure
        }
        if (status === 401 || /expired session|invalid.*session|authentication required/i.test(serverMessage)) {
            window.dispatchEvent(new CustomEvent('hp-session-expired'));
        }
        throw new Error(serverMessage || error.message || 'BD commission request failed.');
    }

    if (data?.error) {
        throw new Error(data.error);
    }

    return data;
}

export function fetchBdDashboard() {
    return invokeBdFn({ action: 'bd_get_dashboard' });
}

export function updateBdWallet(walletAddress) {
    return invokeBdFn({ action: 'bd_update_wallet', walletAddress });
}

export function updateBdChannels({ telegram, x, discord, email }) {
    return invokeBdFn({
        action: 'bd_update_channels',
        telegram,
        x,
        discord,
        email,
    });
}

export function adminListBdVerifications() {
    return invokeBdFn({ action: 'admin_list_bd_verifications' });
}

export function adminSetBdStatus(bdUserId, status) {
    return invokeBdFn({ action: 'admin_set_bd_status', bdUserId, status });
}

export function adminUpdateBdChannels(bdUserId, { telegram, x, discord, email }) {
    return invokeBdFn({
        action: 'admin_update_bd_channels',
        bdUserId,
        telegram,
        x,
        discord,
        email,
    });
}

export function adminListVerifications() {
    return invokeBdFn({ action: 'admin_list_verifications' });
}

export function adminApproveVerification(projectId) {
    return invokeBdFn({ action: 'admin_approve_verification', projectId });
}

export function adminRejectVerification(projectId, reason = '') {
    return invokeBdFn({ action: 'admin_reject_verification', projectId, reason });
}

export function adminListLedger() {
    return invokeBdFn({ action: 'admin_list_ledger' });
}

export function adminMarkLedgerPaid(ledgerId, paidNote = '') {
    return invokeBdFn({ action: 'admin_mark_paid', ledgerId, paidNote });
}

export function adminApproveCommission(ledgerId) {
    return invokeBdFn({ action: 'admin_approve_commission', ledgerId });
}

export function adminGetSettings() {
    return invokeBdFn({ action: 'admin_get_settings' });
}

export function adminUpdateSettings(settings) {
    return invokeBdFn({ action: 'admin_update_settings', ...settings });
}

export function adminWaiveVerificationPayment(email) {
    return invokeBdFn({ action: 'admin_waive_verification_payment', email });
}

export function getAccountProfiles() {
    return invokeBdFn({ action: 'get_account_profiles' });
}

export function switchActiveProfile(targetProfile) {
    return invokeBdFn({ action: 'switch_active_profile', targetProfile });
}

export function completeBdSetup({ displayName, walletAddress, termsAccepted }) {
    return invokeBdFn({
        action: 'complete_bd_setup',
        displayName,
        walletAddress,
        termsAccepted,
    });
}

export function adminRecordServicePayment({ projectId, amountCents, description, txHash }) {
    return invokeBdFn({
        action: 'admin_record_service_payment',
        projectId,
        amountCents,
        description,
        txHash,
    });
}
