import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { supabase } from '../supabaseClient';
import Button from '../components/Button';
import { FaGoogle, FaGithub, FaWallet, FaArrowRight, FaArrowLeft, FaQuoteLeft, FaStar } from 'react-icons/fa';
import logo from '../assets/banner-dark-transparent.png';
import { useAccount, useSignMessage } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useToast } from '../context/useToast';
import { hasMissingWizardSteps } from '../utils/profileCompletion';
import { getPendingApply } from '../utils/pendingApply';
import { getAccountProfiles, switchActiveProfile } from '../utils/bdApi';
import { FaUser, FaUserTie } from 'react-icons/fa';

const Login = () => {
    const { signIn, requestLoginOtp, verifyLoginOtp, requestWalletNonce, signInWithWallet } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();
    const location = useLocation();
    const nextParam = new URLSearchParams(location.search).get('next');
    const pendingApply = getPendingApply();
    const isApplyGate = Boolean(pendingApply || (nextParam && nextParam.includes('apply=1')));

    // Auth Method State
    const [authMethod, setAuthMethod] = useState(null); // 'email' | 'wallet' | null
    const [emailMode, setEmailMode] = useState('code'); // 'code' | 'password'

    // Form State
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [otpStep, setOtpStep] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [errorState, setErrorState] = useState(null); // 'wrong' | 'expired' | 'locked' | null
    const [resendCooldown, setResendCooldown] = useState(0);
    const [lockoutSeconds, setLockoutSeconds] = useState(0);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const [chooserState, setChooserState] = useState(null); // { userObj, profile, remember }
    const [rememberChoice, setRememberChoice] = useState(false);
    const verifyingRef = useRef(false);

    // Web3 Hooks
    const { address, isConnected } = useAccount();
    const { signMessageAsync } = useSignMessage();
    const { openConnectModal } = useConnectModal();

    const [currentTestimonial, setCurrentTestimonial] = useState(0);

    const testimonials = [
        {
            quote: "Hiring Plug has transformed how I find Web3 opportunities. The platform is intuitive and the community is my best place to find web3 friends",
            author: "Sarah Chen",
            role: "Frontend Developer"
        },
        {
            quote: "Hiring Plug's HR dashboard has streamlined our entire recruitment cycle. The quality of Web3 talent we find here is unmatched.",
            author: "Michael Roberts",
            role: "HR Director"
        },
        {
            quote: "Managing multiple hiring projects used to be a nightmare. With Hiring Plug, we've reduced our time-to-hire by 40%.",
            author: "Jane Smith",
            role: "Talent Acquisition Lead"
        }
    ];

    const nextTestimonial = () => setCurrentTestimonial((prev) => (prev + 1) % testimonials.length);
    const prevTestimonial = () => setCurrentTestimonial((prev) => (prev - 1 + testimonials.length) % testimonials.length);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = setInterval(() => {
            setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [resendCooldown]);

    useEffect(() => {
        if (lockoutSeconds <= 0) return;
        const timer = setInterval(() => {
            setLockoutSeconds((prev) => {
                if (prev <= 1) {
                    setErrorState((curr) => (curr === 'locked' ? null : curr));
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [lockoutSeconds]);

    const formatCountdown = (seconds) => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
    };

    const completeRouteForProfile = useCallback((userObj, profile, chosenRole) => {
        try {
            sessionStorage.removeItem('hp_choosing_profile');
        } catch {
            // Ignore
        }
        const completed =
            userObj?.user_metadata?.onboarding_completed === true ||
            profile?.custom_metrics?.onboarding?.completed === true;

        if (chosenRole !== 'bd' && !completed && hasMissingWizardSteps(profile, chosenRole)) {
            navigate('/onboarding');
            return;
        }
        const pending = getPendingApply();
        if (pending?.returnTo && chosenRole === 'talent') {
            navigate(pending.returnTo);
            return;
        }
        if (nextParam && nextParam.startsWith('/')) {
            navigate(nextParam);
            return;
        }
        navigate('/app/dashboard');
    }, [navigate, nextParam]);

    const handleChooseProfile = async (chosenRole) => {
        if (!chooserState?.userObj) return;
        setLoading(true);
        try {
            await switchActiveProfile(chosenRole);
            if (rememberChoice) {
                try {
                    localStorage.setItem(`hp_preferred_profile_${chooserState.userObj.id}`, chosenRole);
                } catch {
                    // Ignore storage error
                }
            }
            window.dispatchEvent(new CustomEvent('hp-profile-updated'));
            completeRouteForProfile(chooserState.userObj, chooserState.profile, chosenRole);
        } catch (err) {
            setError(err.message || 'Could not switch profile.');
        } finally {
            setLoading(false);
        }
    };

    const navigateAfterLogin = useCallback(async (userObj) => {
        if (!userObj?.id || !supabase) {
            navigate('/app/dashboard');
            return;
        }
        let profile = null;
        try {
            const [{ data: prof }, acct] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', userObj.id)
                    .maybeSingle(),
                getAccountProfiles().catch(() => null),
            ]);
            profile = prof;

            const hasBoth = Boolean(acct?.has_talent && acct?.has_bd);
            if (hasBoth) {
                let remembered = '';
                try {
                    remembered = localStorage.getItem(`hp_preferred_profile_${userObj.id}`) || '';
                } catch {
                    remembered = '';
                }
                if (remembered === 'talent' || remembered === 'bd') {
                    await switchActiveProfile(remembered).catch(() => {});
                    completeRouteForProfile(userObj, profile, remembered);
                    return;
                }
                setChooserState({ userObj, profile });
                return;
            }

            const singleRole = acct?.active_profile || profile?.active_profile || profile?.role || userObj.user_metadata?.role || 'talent';
            completeRouteForProfile(userObj, profile, singleRole);
            return;
        } catch (err) {
            console.warn('Post-login profile check error:', err);
        }
        completeRouteForProfile(userObj, profile, userObj.user_metadata?.role || 'talent');
    }, [navigate, completeRouteForProfile]);

    // Email Login Submit (6-digit code or password)
    const handleEmailSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setErrorState(null);
        setLoading(true);
        const normalizedEmail = email.trim().toLowerCase();

        try {
            if (emailMode === 'code') {
                await requestLoginOtp(normalizedEmail);
                setEmail(normalizedEmail);
                setOtpCode('');
                setOtpStep(true);
                setResendCooldown(60);
                showToast('Login code sent! Check your email.', 'success');
            } else {
                try { sessionStorage.setItem('hp_choosing_profile', '1'); } catch { /* ignore */ }
                const { data, error: signInError } = await signIn(normalizedEmail, password);
                if (signInError) throw signInError;
                await navigateAfterLogin(data?.user);
            }
        } catch (err) {
            if (err.code === 'OTP_LOCKED') {
                setErrorState('locked');
                setLockoutSeconds(err.retryAfterSeconds || 900);
            } else if (err.code === 'RESEND_COOLDOWN') {
                setResendCooldown(err.retryAfterSeconds || 60);
                setEmail(normalizedEmail);
                setOtpStep(true);
            }
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyLoginOtp = async (e) => {
        e.preventDefault();
        if (lockoutSeconds > 0 || loading) return;

        const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
        if (cleanCode.length !== 6) {
            setErrorState('wrong');
            setError('Please enter the 6-digit login code.');
            return;
        }

        setError(null);
        setErrorState(null);
        setLoading(true);
        try {
            try { sessionStorage.setItem('hp_choosing_profile', '1'); } catch { /* ignore */ }
            const res = await verifyLoginOtp(email.trim().toLowerCase(), cleanCode);
            showToast('Signed in successfully!', 'success');
            const { data: { user: currentUser } } = await supabase.auth.getUser();
            await navigateAfterLogin(currentUser || { id: res?.user_id });
        } catch (err) {
            if (err.code === 'OTP_LOCKED') {
                setErrorState('locked');
                setLockoutSeconds(err.retryAfterSeconds || 900);
            } else if (err.code === 'OTP_EXPIRED') {
                setErrorState('expired');
            } else {
                setErrorState('wrong');
            }
            setError(err.message || 'Verification failed.');
        } finally {
            setLoading(false);
        }
    };

    const handleResendLoginOtp = async () => {
        if (resendCooldown > 0 || loading || lockoutSeconds > 0) return;
        setError(null);
        setErrorState(null);
        setLoading(true);
        try {
            await requestLoginOtp(email.trim().toLowerCase());
            setOtpCode('');
            setResendCooldown(60);
            showToast('A new 6-digit login code has been sent.', 'success');
        } catch (err) {
            if (err.code === 'OTP_LOCKED') {
                setErrorState('locked');
                setLockoutSeconds(err.retryAfterSeconds || 900);
            } else if (err.code === 'RESEND_COOLDOWN') {
                setResendCooldown(err.retryAfterSeconds || 60);
            }
            setError(err.message || 'Could not resend login code.');
        } finally {
            setLoading(false);
        }
    };

    const handleWalletVerification = useCallback(async () => {
        if (verifyingRef.current || !address) return;
        verifyingRef.current = true;

        setLoading(true);
        setError(null);
        try {
            try { sessionStorage.setItem('hp_choosing_profile', '1'); } catch { /* ignore */ }
            const { nonce, issued_at: issuedAt } = await requestWalletNonce(address);
            const domain = window.location.host;
            const message = `Sign in to Hiring Plug with your wallet\n\nDomain: ${domain}\nAddress: ${address}\nStatement: I am authenticating with my Hiring Plug account.\n\nNonce: ${nonce}\nIssued At: ${issuedAt}`;

            const signature = await signMessageAsync({ message });
            const res = await signInWithWallet(address, signature, message, true);
            const { data: { user: currentUser } } = await supabase.auth.getUser();
            await navigateAfterLogin(currentUser || { id: res?.data?.user_id });
        } catch (err) {
            console.error("Signature error:", err);
            setError(`Wallet verification failed: ${err.message}`);
        } finally {
            setLoading(false);
            verifyingRef.current = false;
        }
    }, [address, navigateAfterLogin, requestWalletNonce, signInWithWallet, signMessageAsync]);

    useEffect(() => {
        if (authMethod === 'wallet' && isConnected && address && !verifyingRef.current) {
            handleWalletVerification();
        }
    }, [isConnected, address, authMethod, handleWalletVerification]);

    const handleForgotPassword = async () => {
        if (!email.trim()) {
            showToast('Enter your email address above first to reset your password.', 'info');
            return;
        }
        try {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                redirectTo: window.location.origin + '/app/settings',
            });
            if (resetError) throw resetError;
            showToast('Password reset link sent! Check your inbox.', 'success');
        } catch (err) {
            showToast(err.message || 'Could not send reset email.', 'error');
        }
    };

    const startWalletLogin = () => {
        console.log("startWalletLogin clicked. IsConnected:", isConnected, "openConnectModal ready:", !!openConnectModal);
        setError(null);

        if (isConnected) {
            setAuthMethod('wallet');
            // The useEffect will trigger handleWalletVerification() automatically
        } else if (openConnectModal) {
            setAuthMethod('wallet');
            openConnectModal();
        } else {
            console.error("RainbowKit Modal not available yet.");
            setError("Connection modal is initializing. If this persists, please refresh the page.");
        }
    };

    const socialMethods = [
        { icon: <FaGoogle />, name: 'Google', onClick: () => showToast('Google Login - Coming Soon', 'info') },
        { icon: <FaGithub />, name: 'GitHub', onClick: () => showToast('GitHub Login - Coming Soon', 'info') },
    ];

    return (
        <div className="login-container">
            {/* Left Side: Auth Form */}
            <div className="auth-section">
                <div className="auth-content">
                    <Link to="/" className="brand-logo">
                        <img src={logo} alt="Hiring Plug" />
                    </Link>

                    <div className="header-text">
                        <p>
                            {chooserState
                                ? 'Choose how you want to continue'
                                : authMethod === 'email'
                                    ? 'Please Enter your Account details'
                                    : 'Log in to your Account'}
                        </p>
                    </div>

                    {isApplyGate && !chooserState && (
                        <div style={{ background: 'rgba(237, 80, 0, 0.14)', border: '1px solid rgba(237, 80, 0, 0.45)', color: '#fff', padding: '10px 12px', borderRadius: '8px', marginBottom: '15px', fontSize: '0.85rem', fontWeight: 500 }}>
                            Sign in to apply for this job
                        </div>
                    )}

                    {error && <div className="error-msg">{error}</div>}

                    {chooserState ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            <h2 style={{ margin: '0 0 4px', fontSize: '1.35rem', color: '#fff' }}>Continue as</h2>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => handleChooseProfile('talent')}
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '14px',
                                    padding: '16px',
                                    borderRadius: '10px',
                                    border: '1px solid rgba(255,255,255,0.18)',
                                    background: 'rgba(255,255,255,0.04)',
                                    color: '#fff',
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                }}
                            >
                                <span style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '8px',
                                    background: 'rgba(237, 80, 0, 0.16)',
                                    color: '#ED5000',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                }}>
                                    <FaUser />
                                </span>
                                <div>
                                    <strong style={{ display: 'block', fontSize: '1rem', marginBottom: '4px' }}>Talent</strong>
                                    <span style={{ fontSize: '0.82rem', color: '#bbb' }}>
                                        Browse Web3 roles, manage your CV &amp; skills, and track job applications.
                                    </span>
                                </div>
                            </button>

                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => handleChooseProfile('bd')}
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '14px',
                                    padding: '16px',
                                    borderRadius: '10px',
                                    border: '1px solid rgba(237, 80, 0, 0.45)',
                                    background: 'rgba(237, 80, 0, 0.08)',
                                    color: '#fff',
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                }}
                            >
                                <span style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '8px',
                                    background: '#ED5000',
                                    color: '#fff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                }}>
                                    <FaUserTie />
                                </span>
                                <div>
                                    <strong style={{ display: 'block', fontSize: '1rem', marginBottom: '4px' }}>BD Partner</strong>
                                    <span style={{ fontSize: '0.82rem', color: '#bbb' }}>
                                        Share your referral link, track referred projects, and manage HPLUG &amp; USD payouts.
                                    </span>
                                </div>
                            </button>

                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#ccc', cursor: 'pointer', marginTop: '4px' }}>
                                <input
                                    type="checkbox"
                                    checked={rememberChoice}
                                    onChange={(e) => setRememberChoice(e.target.checked)}
                                />
                                <span>Remember my choice on this device</span>
                            </label>
                        </div>
                    ) : (
                    <>

                    {/* METHOD SELECTION SCREEN */}
                    {!authMethod && (
                        <div className="method-selection">
                            <Button variant="outline" className="auth-method-btn" onClick={() => setAuthMethod('email')}>
                                Continue with Email
                            </Button>
                            <Button variant="primary" className="auth-method-btn wallet-btn" onClick={startWalletLogin}>
                                <FaWallet /> Connect Wallet
                            </Button>

                            <div className="auth-footer" style={{ marginTop: '30px' }}>
                                <Link to={nextParam ? `/signup?next=${encodeURIComponent(nextParam)}` : '/signup'}>Don't have an account? Sign up</Link>
                            </div>
                        </div>
                    )}

                    {/* EMAIL LOGIN SCREEN */}
                    {authMethod === 'email' && (
                        <>
                            {otpStep ? (
                                <form onSubmit={handleVerifyLoginOtp} className="login-form">
                                    <p style={{ color: '#aaa', fontSize: '0.88rem', margin: '0 0 8px' }}>
                                        Enter the 6-digit code sent to <strong>{email}</strong>.
                                    </p>
                                    <div className="input-group">
                                        <label>6-Digit Login Code</label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            maxLength={6}
                                            value={otpCode}
                                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                            placeholder="000000"
                                            disabled={lockoutSeconds > 0 || loading}
                                            style={{ textAlign: 'center', fontSize: '1.4rem', fontWeight: 700, letterSpacing: '0.4em' }}
                                            autoFocus
                                            required
                                        />
                                    </div>

                                    {lockoutSeconds > 0 && (
                                        <div style={{ color: '#fca5a5', fontSize: '0.82rem', fontWeight: 600 }}>
                                            Locked — try again in {formatCountdown(lockoutSeconds)}
                                        </div>
                                    )}

                                    <Button variant="primary" type="submit" className="signin-btn" disabled={loading || lockoutSeconds > 0 || otpCode.length !== 6}>
                                        {loading ? 'Verifying...' : lockoutSeconds > 0 ? 'Temporarily Locked' : 'Verify & Sign In'}
                                    </Button>

                                    <button
                                        type="button"
                                        className="back-link-btn"
                                        onClick={handleResendLoginOtp}
                                        disabled={resendCooldown > 0 || loading || lockoutSeconds > 0}
                                        style={{ color: resendCooldown > 0 ? '#666' : 'var(--primary-orange)' }}
                                    >
                                        {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                                    </button>

                                    <button
                                        type="button"
                                        className="back-link-btn"
                                        onClick={() => {
                                            setOtpStep(false);
                                            setOtpCode('');
                                            setError(null);
                                            setErrorState(null);
                                        }}
                                    >
                                        <FaArrowLeft style={{ marginRight: '8px' }} /> Change email
                                    </button>
                                </form>
                            ) : (
                                <form onSubmit={handleEmailSubmit} className="login-form">
                                    <div className="input-group">
                                        <label>Email</label>
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            required
                                            placeholder="johndoe@email.com"
                                        />
                                    </div>

                                    {emailMode === 'password' && (
                                        <>
                                            <div className="input-group">
                                                <label>Password</label>
                                                <input
                                                    type="password"
                                                    value={password}
                                                    onChange={(e) => setPassword(e.target.value)}
                                                    required
                                                    placeholder="••••••••"
                                                />
                                            </div>

                                            <div className="forgot-pass">
                                                <button type="button" onClick={handleForgotPassword} className="back-link-btn" style={{ marginLeft: 'auto', fontSize: '0.85rem' }}>
                                                    Forgot Password
                                                </button>
                                            </div>
                                        </>
                                    )}

                                    <Button variant="primary" type="submit" className="signin-btn" disabled={loading || lockoutSeconds > 0}>
                                        {loading
                                            ? (emailMode === 'code' ? 'Sending Code...' : 'Signing in...')
                                            : (emailMode === 'code' ? 'Send 6-Digit Code' : 'Sign in')}
                                    </Button>

                                    <button
                                        type="button"
                                        className="back-link-btn"
                                        onClick={() => {
                                            setError(null);
                                            setErrorState(null);
                                            setEmailMode(emailMode === 'code' ? 'password' : 'code');
                                        }}
                                    >
                                        {emailMode === 'code' ? 'Sign in with password instead' : 'Sign in with 6-digit code instead'}
                                    </button>
                                </form>
                            )}

                            <div className="social-auth">
                                {socialMethods.map((method, index) => (
                                    <div key={index} className="social-item">
                                        <button className="social-icon-btn" onClick={method.onClick}>
                                            {method.icon}
                                        </button>
                                        <span className="social-tooltip">{method.name}</span>
                                    </div>
                                ))}
                            </div>

                            <div className="auth-footer">
                                <button type="button" className="back-link-btn" onClick={() => setAuthMethod(null)}>
                                    <FaArrowLeft style={{ marginRight: '8px' }} /> Back to options
                                </button>
                            </div>
                        </>
                    )}

                    {/* WALLET LOGIN SCREEN */}
                    {authMethod === 'wallet' && (
                        <div className="wallet-loading-screen">
                            {loading ? (
                                <div className="text-center">
                                    <p>Please sign the message in your wallet...</p>
                                </div>
                            ) : (
                                <div className="text-center">
                                    <Button variant="outline" onClick={() => setAuthMethod(null)}>
                                        <FaArrowLeft /> Cancel
                                    </Button>
                                </div>
                            )}
                        </div>
                    )}
                    </>
                    )}
                </div>
            </div>

            {/* Right Side: Brand Card */}
            <div className="brand-section">
                <div className="brand-card">
                    <div className="testimonial-header">
                        <h2>What's our<br />Talents Said.</h2>
                        <div className="quote-icon"><FaQuoteLeft /></div>
                    </div>

                    <div className="testimonial-body">
                        <p>"{testimonials[currentTestimonial].quote}"</p>

                        <div className="author-info">
                            <h4>{testimonials[currentTestimonial].author}</h4>
                            <p>{testimonials[currentTestimonial].role}</p>
                        </div>
                    </div>

                    <div className="testimonial-nav">
                        <button className="nav-btn prev" onClick={prevTestimonial}><FaArrowLeft /></button>
                        <button className="nav-btn next" onClick={nextTestimonial}><FaArrowRight /></button>
                    </div>

                    <div className="promo-box">
                        <div className="promo-content">
                            <h3>Get your right job and right<br />place apply now</h3>
                            <p>Be among the first founders to experience the easiest way to start run a business.</p>

                            <div className="promo-footer">
                                <div className="promo-trust">
                                    <span className="trust-dot"></span>
                                    <p>Trusted by 10k+ Web3 Professionals</p>
                                </div>
                            </div>
                            <div className="promo-badge">
                                <FaStar />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <style>{`
                .login-container {
                    display: flex;
                    height: calc(100vh - 60px); /* Fits exactly below navbar */
                    margin-top: 60px;
                    background: #000;
                    color: #fff;
                    font-family: var(--font-main);
                    overflow-y: auto; /* Changed from hidden to allow scrolling if needed */
                }

                /* Left Auth Section */
                .auth-section {
                    flex: 1;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    padding: 20px;
                    background: radial-gradient(circle at center, rgba(237, 80, 0, 0.05) 0%, #000 70%);
                }

                .auth-content {
                    width: 100%;
                    max-width: 360px;
                }

                .brand-logo img {
                    height: 32px;
                    margin-bottom: 30px;
                }

                .header-text p {
                    color: #aaa;
                    margin-bottom: 25px;
                    font-size: 0.95rem;
                }

                .method-selection {
                    display: flex;
                    flex-direction: column;
                    gap: 15px;
                    margin-top: 20px;
                }

                .auth-method-btn {
                    width: 100%;
                    padding: 12px 16px !important;
                    font-size: 1rem !important;
                    border-radius: 8px !important;
                    display: flex !important;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    font-weight: 500 !important;
                }

                .wallet-btn {
                    background: #2a2a2a !important; /* Dark grey for wallet */
                    border: 1px solid #444 !important;
                    color: #fff !important;
                }
                
                .wallet-btn:hover {
                    background: #333 !important;
                }

                .back-link-btn {
                    background: none;
                    border: none;
                    color: #aaa;
                    font-size: 0.9rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 100%;
                    margin-top: 20px;
                    transition: color 0.2s;
                }
                
                .back-link-btn:hover {
                    color: #fff;
                }

                .wallet-loading-screen {
                    padding: 40px 0;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 20px;
                }

                .login-form {
                    display: flex;
                    flex-direction: column;
                    gap: 15px;
                }

                .input-group {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }

                .input-group label {
                    font-size: 0.85rem;
                    color: #fff;
                    font-weight: 500;
                }

                .input-group input {
                    background: #fff;
                    border: none;
                    padding: 12px 16px;
                    border-radius: 8px;
                    font-size: 0.9rem;
                    color: #000;
                }

                .forgot-pass {
                    text-align: right;
                }

                .forgot-pass a {
                    color: #fff;
                    font-size: 0.75rem;
                    text-decoration: underline;
                }

                .signin-btn {
                    margin-top: 5px;
                    padding: 12px !important;
                    font-size: 1rem !important;
                    background: #4ade80 !important; /* Green as in reference, button will use var later if needed */
                    background: var(--primary-orange) !important; /* Overriding with brand orange */
                    color: #fff !important;
                    border-radius: 8px !important;
                    font-weight: 600 !important;
                }

                .error-msg {
                    background: rgba(231, 76, 60, 0.1);
                    border: 1px solid #e74c3c;
                    color: #e74c3c;
                    padding: 8px;
                    border-radius: 6px;
                    margin-bottom: 15px;
                    font-size: 0.8rem;
                }

                .social-auth {
                    display: flex;
                    justify-content: center;
                    gap: 15px;
                    margin: 30px 0;
                }

                .social-item {
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }

                .social-icon-btn {
                    width: 44px;
                    height: 44px;
                    border-radius: 50%;
                    border: 1px solid #333;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.2rem;
                    color: #fff;
                    background: transparent;
                    transition: all 0.2s;
                    cursor: pointer;
                }

                .social-icon-btn:hover {
                    background: rgba(255,255,255,0.1);
                    transform: translateY(-2px);
                }

                .social-tooltip {
                    position: absolute;
                    bottom: -25px;
                    font-size: 0.7rem;
                    color: #aaa;
                    opacity: 0;
                    transition: opacity 0.2s;
                    white-space: nowrap;
                }

                .social-item:hover .social-tooltip {
                    opacity: 1;
                }

                .auth-footer {
                    text-align: center;
                    margin-top: 15px;
                }

                .auth-footer a {
                    color: #fff;
                    font-size: 0.9rem;
                    text-decoration: underline;
                }

                /* Right Brand Section */
                .brand-section {
                    flex: 1.2;
                    display: flex;
                    padding: 15px;
                    height: 100%;
                }

                .brand-card {
                    flex: 1;
                    height: 100%;
                    background: var(--primary-orange);
                    border-radius: 30px;
                    padding: 30px;
                    display: flex;
                    flex-direction: column;
                    position: relative;
                    overflow: visible;
                    justify-content: space-between;
                }

                .testimonial-header h2 {
                    font-size: 2.5rem;
                    line-height: 1.1;
                    margin-bottom: 15px;
                    color: #fff;
                }

                .quote-icon {
                    font-size: 2rem;
                    opacity: 0.8;
                }

                .testimonial-body {
                    margin: 20px 0;
                    max-width: 95%;
                    min-height: 120px;
                }

                .testimonial-body p {
                    font-size: 1.1rem;
                    line-height: 1.5;
                    margin-bottom: 25px;
                    font-weight: 400;
                    font-style: italic;
                    color: rgba(255,255,255,0.9);
                }

                .author-info h4 {
                    font-size: 1.2rem;
                    margin-bottom: 3px;
                }

                .author-info p {
                    font-size: 0.85rem;
                    opacity: 0.8;
                }

                .testimonial-nav {
                    display: flex;
                    gap: 12px;
                }

                .nav-btn {
                    width: 44px;
                    height: 44px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }

                .nav-btn.prev {
                    background: rgba(255,255,255,0.2);
                    color: #fff;
                }

                .nav-btn.next {
                    background: #111;
                    color: #fff;
                }

                /* Bottom Promo Box */
                .promo-box {
                    background: #fff;
                    color: #000;
                    border-radius: 20px;
                    padding: 20px;
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    margin-top: 15px; /* Reduced from 25px */
                    position: relative;
                }

                .promo-content h3 {
                    font-size: 1.25rem; /* Reduced from 1.4rem */
                    line-height: 1.2;
                    margin-bottom: 10px;
                }

                .promo-content p {
                    font-size: 0.8rem; /* Reduced from 0.85rem */
                    color: #666;
                    margin-bottom: 15px;
                    max-width: 90%;
                }

                .promo-footer {
                    display: flex;
                    align-items: center;
                    margin-top: 10px;
                }

                .promo-trust {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    white-space: nowrap;
                    line-height: 1; /* Better vertical alignment */
                }

                .trust-dot {
                    width: 6px;
                    height: 6px;
                    background: #4ade80;
                    border-radius: 50%;
                    flex-shrink: 0;
                }

                .promo-trust p {
                    font-size: 0.8rem;
                    color: #777;
                    font-weight: 500;
                    margin: 0; /* Remove potential margins */
                }

                .promo-badge {
                    width: 36px;
                    height: 36px;
                    background: #fff;
                    border: 1px solid #eee;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1rem;
                    color: #000;
                    box-shadow: 0 4px 10px rgba(0,0,0,0.05);
                    position: absolute;
                    top: 20px;
                    right: 20px;
                }

                /* Responsive */
                @media (max-width: 1024px) {
                    .login-container {
                        height: auto;
                        min-height: calc(100vh - 60px);
                        overflow-y: auto;
                    }
                    .brand-section {
                        display: none;
                    }
                    .auth-section {
                        padding: 40px 20px;
                    }
                }
            `}</style>
        </div>
    );
};

export default Login;
