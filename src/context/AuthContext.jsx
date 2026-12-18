import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { AuthContext } from './useAuth';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const lastActivityRef = useRef(Date.now());
    const refreshingRef = useRef(false);

    const handleSessionExpired = useCallback(async () => {
        if (!supabase) return;
        try {
            await supabase.auth.signOut({ scope: 'local' });
        } catch {
            // Ignore local signOut error
        }
        setUser(null);
        if (window.location.pathname.startsWith('/app') || window.location.pathname === '/onboarding') {
            window.location.assign('/login');
        }
    }, []);

    const ensureFreshSession = useCallback(async () => {
        if (!supabase || refreshingRef.current) return;
        refreshingRef.current = true;
        try {
            const { data: { session }, error } = await supabase.auth.getSession();
            if (error || !session) {
                return;
            }
            const expiresAtMs = (session.expires_at || 0) * 1000;
            const now = Date.now();
            // Refresh if expired or within 5 minutes of expiring
            if (expiresAtMs > 0 && expiresAtMs - now < 5 * 60 * 1000) {
                const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
                if (refreshErr || !refreshed?.session) {
                    await handleSessionExpired();
                } else {
                    setUser(refreshed.session.user || null);
                }
            }
        } catch {
            // Network offline — don't force logout until online check or 401
        } finally {
            refreshingRef.current = false;
        }
    }, [handleSessionExpired]);

    useEffect(() => {
        const getSession = async () => {
            if (!supabase) {
                setLoading(false);
                return;
            }
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (session) {
                    const expiresAtMs = (session.expires_at || 0) * 1000;
                    if (expiresAtMs > 0 && expiresAtMs <= Date.now()) {
                        const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
                        if (refreshErr || !refreshed?.session) {
                            await handleSessionExpired();
                            return;
                        }
                        setUser(refreshed.session.user || null);
                    } else {
                        setUser(session.user || null);
                    }
                } else {
                    setUser(null);
                }
            } catch (err) {
                console.error('Session fetch error:', err);
            } finally {
                setLoading(false);
            }
        };

        getSession();

        if (!supabase) return;

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') {
                setUser(null);
                setLoading(false);
                return;
            }
            setUser(session?.user || null);
            setLoading(false);
        });

        const onForceExpired = () => {
            handleSessionExpired();
        };
        window.addEventListener('hp-session-expired', onForceExpired);

        return () => {
            subscription.unsubscribe();
            window.removeEventListener('hp-session-expired', onForceExpired);
        };
    }, [handleSessionExpired]);

    // Keep session active while user is interacting & online, and check when returning to tab
    useEffect(() => {
        if (!user || !supabase) return;

        const markActivity = () => {
            lastActivityRef.current = Date.now();
        };

        const onVisibilityOrFocus = () => {
            if (document.visibilityState === 'visible' && navigator.onLine) {
                ensureFreshSession();
            }
        };

        const keepAliveTimer = setInterval(() => {
            const recentlyActive = Date.now() - lastActivityRef.current < 10 * 60 * 1000;
            if (recentlyActive && navigator.onLine && document.visibilityState === 'visible') {
                ensureFreshSession();
            }
        }, 4 * 60 * 1000);

        window.addEventListener('pointerdown', markActivity, { passive: true });
        window.addEventListener('keydown', markActivity, { passive: true });
        window.addEventListener('focus', onVisibilityOrFocus);
        window.addEventListener('online', onVisibilityOrFocus);
        document.addEventListener('visibilitychange', onVisibilityOrFocus);

        return () => {
            clearInterval(keepAliveTimer);
            window.removeEventListener('pointerdown', markActivity);
            window.removeEventListener('keydown', markActivity);
            window.removeEventListener('focus', onVisibilityOrFocus);
            window.removeEventListener('online', onVisibilityOrFocus);
            document.removeEventListener('visibilitychange', onVisibilityOrFocus);
        };
    }, [user, ensureFreshSession]);

    // Legacy emailed-link signup (kept intact until confirmed for removal)
    const signUp = async (email, password, metadata) => {
        if (!supabase) throw new Error('Supabase client not initialized');
        return supabase.auth.signUp({
            email,
            password,
            options: {
                data: metadata,
                emailRedirectTo: window.location.origin + '/app/settings',
            },
        });
    };

    const invokeSignupOtp = async (body) => {
        if (!supabase) throw new Error('Supabase client not initialized');
        const { data, error } = await supabase.functions.invoke('signup-otp', { body });
        if (error) {
            let parsed = null;
            try {
                if (error.context && typeof error.context.json === 'function') {
                    parsed = await error.context.json();
                }
            } catch {
                // Ignore JSON parse errors on non-JSON error responses
            }
            const err = new Error(parsed?.error || error.message || 'Verification request failed');
            err.code = parsed?.code || null;
            err.retryAfterSeconds = parsed?.retry_after_seconds || null;
            err.attemptsRemaining = parsed?.attempts_remaining ?? null;
            err.lockedUntil = parsed?.locked_until || null;
            throw err;
        }
        if (data?.error) {
            const err = new Error(data.error);
            err.code = data.code || null;
            err.retryAfterSeconds = data.retry_after_seconds || null;
            err.attemptsRemaining = data.attempts_remaining ?? null;
            err.lockedUntil = data.locked_until || null;
            throw err;
        }
        return data;
    };

    const requestSignupOtp = async (email, password, metadata) => {
        return invokeSignupOtp({
            action: 'send',
            email,
            password,
            username: metadata?.username,
            role: metadata?.role,
            primary_skill: metadata?.primary_skill,
            referral_code: metadata?.referral_code || '',
            bd_wallet_address: metadata?.bd_wallet_address || '',
        });
    };

    const resendSignupOtp = async (email) => {
        return invokeSignupOtp({
            action: 'resend',
            email,
        });
    };

    const requestLoginOtp = async (email) => {
        return invokeSignupOtp({
            action: 'login_send',
            email,
        });
    };

    const requestBdSignupOtp = async (email) => {
        return invokeSignupOtp({
            action: 'bd_send',
            email,
        });
    };

    const verifySignupOtp = async (email, code, intent = '', extra = {}) => {
        const data = await invokeSignupOtp({
            action: 'verify',
            email,
            code,
            intent,
            ...extra,
        });

        if (data?.action_link) {
            const url = new URL(data.action_link);
            const token = url.searchParams.get('token');
            const type = url.searchParams.get('type') || 'magiclink';

            if (token) {
                const { error: verifyError } = await supabase.auth.verifyOtp({
                    token_hash: token,
                    type,
                });
                if (verifyError) throw verifyError;
            }
        }

        return data;
    };

    const signIn = async (email, password) => {
        if (!supabase) throw new Error('Supabase client not initialized');
        return supabase.auth.signInWithPassword({
            email,
            password,
        });
    };

    const requestWalletNonce = async (address) => {
        if (!supabase) throw new Error('Supabase client not initialized');
        const { data, error } = await supabase.functions.invoke('wallet-login', {
            body: { action: 'nonce', address }
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        if (!data?.nonce || !data?.issued_at) {
            throw new Error('Failed to obtain authentication challenge from server.');
        }
        return data;
    };

    const signInWithWallet = async (address, signature, message, siwe = false) => {
        if (!supabase) throw new Error('Supabase client not initialized');
        const { data, error } = await supabase.functions.invoke('wallet-login', {
            body: { address, signature, message, siwe }
        });

        if (error) throw error;

        if (data?.action_link && (!data.version || parseInt(data.version.split('.')[0], 10) < 8)) {
            throw new Error(`LEGACY_FUNCTION_DETECTED: Your Edge Function is version ${data.version || 'LEGACY'}. Please run 'supabase functions deploy wallet-login' to deploy version 8.0.0+`);
        }

        if (data?.error) {
            throw new Error(data.error);
        }

        if (data?.action_link) {
            const url = new URL(data.action_link);
            const token = url.searchParams.get('token');
            const type = url.searchParams.get('type') || 'magiclink';

            if (token) {
                const { error: verifyError } = await supabase.auth.verifyOtp({
                    token_hash: token,
                    type: type
                });

                if (verifyError) throw verifyError;
            } else {
                window.location.href = data.action_link;
            }
        }

        return { data, error: null };
    };

    const signOut = async () => {
        if (!supabase) return;
        try {
            await supabase.auth.signOut();
        } catch (err) {
            console.error('Sign out error:', err);
        } finally {
            setUser(null);
        }
    };

    const value = {
        user,
        loading,
        signUp,
        requestSignupOtp,
        requestBdSignupOtp,
        resendSignupOtp,
        verifySignupOtp,
        requestLoginOtp,
        verifyLoginOtp: verifySignupOtp,
        signIn,
        requestWalletNonce,
        signInWithWallet,
        signOut,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};
