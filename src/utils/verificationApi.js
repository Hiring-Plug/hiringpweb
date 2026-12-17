import { supabase } from '../supabaseClient';

async function invokeVerificationFn(body) {
    if (!supabase) {
        throw new Error('Supabase client is not configured.');
    }

    const { data, error } = await supabase.functions.invoke('project-verification', {
        body,
    });

    if (error) {
        let serverMessage = '';
        try {
            if (error.context && typeof error.context.json === 'function') {
                const parsed = await error.context.json();
                serverMessage = parsed?.error || '';
            }
        } catch {
            // Ignore JSON parse failure
        }
        throw new Error(serverMessage || error.message || 'Verification request failed.');
    }

    if (data?.error) {
        throw new Error(data.error);
    }

    return data;
}

export async function fetchProjectVerification() {
    return invokeVerificationFn({ action: 'get' });
}

export async function saveVerificationStep({ step, value, skipped, nextStep }) {
    return invokeVerificationFn({
        action: 'save_step',
        step,
        value: skipped ? null : value,
        skipped: Boolean(skipped),
        next_step: nextStep,
    });
}

export async function saveVerificationProgress({ lastStep }) {
    return invokeVerificationFn({
        action: 'save_progress',
        last_step: lastStep,
    });
}

export async function proceedToVerificationPayment() {
    return invokeVerificationFn({ action: 'proceed_to_payment' });
}

export async function addSkippedVerificationStep({ step, value }) {
    return invokeVerificationFn({
        action: 'add_skipped_step',
        step,
        value,
    });
}

export async function submitVerificationPayment({ txHash }) {
    if (!supabase) {
        throw new Error('Supabase client is not configured.');
    }

    const { data, error } = await supabase.functions.invoke('verify-verification-payment', {
        body: { txHash },
    });

    if (error) {
        let serverMessage = '';
        let errorCode = '';
        try {
            if (error.context && typeof error.context.json === 'function') {
                const parsed = await error.context.json();
                serverMessage = parsed?.error || '';
                errorCode = parsed?.code || '';
            }
        } catch {
            // Ignore JSON parse failure
        }
        const err = new Error(serverMessage || error.message || 'Payment verification failed.');
        err.code = errorCode;
        throw err;
    }

    if (data?.error) {
        const err = new Error(data.error);
        err.code = data.code || '';
        throw err;
    }

    return data;
}
