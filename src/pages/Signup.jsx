import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { getPendingApply } from '../utils/pendingApply';
import { getStoredReferralCode } from '../utils/referral';
import { isBusinessEmail, validateProjectEmail } from '../utils/businessEmail';
import Button from '../components/Button';
import { FaGoogle, FaGithub, FaWallet, FaArrowRight, FaArrowLeft, FaQuoteLeft, FaStar } from 'react-icons/fa';
import logo from '../assets/banner-dark-transparent.png';
import { supabase } from '../supabaseClient';
import { useAccount, useSignMessage } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useToast } from '../context/useToast';

const Signup = () => {
    const { requestSignupOtp, resendSignupOtp, verifySignupOtp, requestWalletNonce, signInWithWallet } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const nextParam = searchParams.get('next');
    const roleParam = searchParams.get('role');
    const refParam = searchParams.get('ref');
    const initialRole = roleParam === 'bd' || roleParam === 'project' || refParam ? (roleParam === 'bd' ? 'bd' : 'project') : 'talent';
    const isApplyGate = Boolean(getPendingApply() || (nextParam && nextParam.includes('apply=1')));

    // Auth Method State
    const [authMethod, setAuthMethod] = useState(roleParam === 'bd' || roleParam === 'project' || refParam ? 'email' : null); // 'email' | 'wallet' | null

    // Form State
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        role: initialRole, // Default role: 'talent' | 'project' | 'bd'
        primarySkill: roleParam === 'bd' ? 'bd' : '',
        bdWalletAddress: '',
    });
    const [acceptedPolicies, setAcceptedPolicies] = useState(false);
    const [acceptedBdTerms, setAcceptedBdTerms] = useState(false);

    // 6-digit OTP Verification State
    const [otpStep, setOtpStep] = useState(false);
    const [pendingEmail, setPendingEmail] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [errorState, setErrorState] = useState(null); // 'wrong' | 'expired' | 'locked' | null
    const [resendCooldown, setResendCooldown] = useState(0);
    const [lockoutSeconds, setLockoutSeconds] = useState(0);
    const [verifyingOtp, setVerifyingOtp] = useState(false);
    const [resendingOtp, setResendingOtp] = useState(false);

    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const [currentTestimonial, setCurrentTestimonial] = useState(0);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const verifyingRef = useRef(false);

    // Web3 Hooks
    const { address, isConnected } = useAccount();
    const { signMessageAsync } = useSignMessage();
    const { openConnectModal } = useConnectModal();

    const skillOptions = [
        { value: 'developer', label: 'Developer' },
        { value: 'designer', label: 'Designer' },
        { value: 'marketing', label: 'Marketing & Growth' },
        { value: 'community', label: 'Community Manager' },
        { value: 'product', label: 'Product Manager' },
        ...(formData.role === 'project' ? [
            { value: 'founder', label: 'Founder / CEO' },
            { value: 'hr', label: 'HR / Recruiter' }
        ] : []),
        ...(formData.role === 'bd' ? [
            { value: 'bd', label: 'Business Development' }
        ] : []),
        { value: 'other', label: 'Other' }
    ];

    const selectSkill = (val) => {
        setFormData({ ...formData, primarySkill: val });
        setIsDropdownOpen(false);
    };

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (isDropdownOpen && !event.target.closest('.custom-dropdown')) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isDropdownOpen]);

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

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (name === 'role' && value === 'bd') {
            setFormData((prev) => ({ ...prev, role: value, primarySkill: 'bd' }));
            return;
        }
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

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

    const handleEmailSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setErrorState(null);

        const cleanUsername = formData.username.trim();
        if (!cleanUsername) {
            setError('Please enter a username.');
            return;
        }
        if (!formData.primarySkill) {
            setError('Please select your primary focus.');
            return;
        }
        if (!acceptedPolicies) {
            setError('Please accept the Terms and Conditions and Privacy Policy to sign up.');
            return;
        }
        if (formData.role === 'bd' && !acceptedBdTerms) {
            setError('Please accept the Business Developer Terms to sign up as a BD.');
            return;
        }

        const normalizedEmail = formData.email.trim().toLowerCase();
        if (formData.role === 'project') {
            const emailCheck = validateProjectEmail(normalizedEmail);
            if (!emailCheck.valid) {
                setError(emailCheck.error);
                return;
            }
        }

        setLoading(true);

        try {
            if (supabase && formData.role !== 'bd') {
                const { data: taken } = await supabase
                    .from('profiles')
                    .select('id')
                    .ilike('username', cleanUsername)
                    .maybeSingle();
                if (taken) {
                    setError('This username is already taken. Please choose another one.');
                    setLoading(false);
                    return;
                }
            }

            if (formData.role === 'bd' && formData.bdWalletAddress.trim() && !/^0x[a-fA-F0-9]{40}$/.test(formData.bdWalletAddress.trim())) {
                setError('Please enter a valid BSC/EVM wallet address (0x...) or leave it blank for now.');
                setLoading(false);
                return;
            }

            await requestSignupOtp(normalizedEmail, formData.password, {
                username: cleanUsername,
                role: formData.role,
                primary_skill: formData.primarySkill,
                referral_code: formData.role === 'project' ? getStoredReferralCode() : '',
                bd_wallet_address: formData.role === 'bd' ? formData.bdWalletAddress.trim() : '',
            });

            setPendingEmail(normalizedEmail);
            setOtpCode('');
            setOtpStep(true);
            setResendCooldown(60);
            showToast('Verification code sent! Check your email.', 'success');
        } catch (err) {
            if (err.code === 'OTP_LOCKED') {
                setErrorState('locked');
                setLockoutSeconds(err.retryAfterSeconds || 900);
            } else if (err.code === 'RESEND_COOLDOWN') {
                setResendCooldown(err.retryAfterSeconds || 60);
                setPendingEmail(formData.email.trim().toLowerCase());
                setOtpStep(true);
            }

            // Supabase password policy errors dump a raw regex character list — intercept
            // and replace with a clear, human-readable message.
            const raw = err.message || '';
            if (
                raw.toLowerCase().includes('password') &&
                (raw.includes('abcdefghijklmnopqrstuvwxyz') ||
                 raw.toLowerCase().includes('should contain') ||
                 raw.toLowerCase().includes('characters of the following'))
            ) {
                setError(
                    'Password must be at least 8 characters and include: an uppercase letter (A–Z), a lowercase letter (a–z), a number (0–9), and a special character (e.g. !@#$%).'
                );
            } else if (raw.toLowerCase().includes('database error creating new user')) {
                setError('Could not create account. That username may already be taken or invalid—please try a different username.');
            } else {
                setError(raw);
            }
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        if (lockoutSeconds > 0 || verifyingOtp) return;

        const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
        if (cleanCode.length !== 6) {
            setErrorState('wrong');
            setError('Please enter the 6-digit verification code.');
            return;
        }

        setError(null);
        setErrorState(null);
        setVerifyingOtp(true);

        try {
            const isBd = formData.role === 'bd';
            const res = await verifySignupOtp(
                pendingEmail,
                cleanCode,
                isBd ? 'bd_signup' : '',
                isBd
                    ? {
                        bd_wallet_address: formData.bdWalletAddress.trim(),
                        bd_display_name: formData.username.trim(),
                    }
                    : {},
            );
            if (isBd) {
                if (res?.needs_bd_setup) {
                    showToast('Email verified! Complete your BD setup.', 'success');
                    navigate('/bd/signup');
                } else {
                    showToast('BD profile activated!', 'success');
                    navigate('/app/dashboard', { replace: true });
                }
                return;
            }
            showToast('Email verified! Let\'s set up your profile.', 'success');
            navigate('/onboarding');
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
            setVerifyingOtp(false);
        }
    };

    const handleResendOtp = async () => {
        if (resendCooldown > 0 || resendingOtp || lockoutSeconds > 0) return;

        setError(null);
        setErrorState(null);
        setResendingOtp(true);

        try {
            await resendSignupOtp(pendingEmail);
            setOtpCode('');
            setResendCooldown(60);
            showToast('A new 6-digit verification code has been sent.', 'success');
        } catch (err) {
            if (err.code === 'OTP_LOCKED') {
                setErrorState('locked');
                setLockoutSeconds(err.retryAfterSeconds || 900);
            } else if (err.code === 'RESEND_COOLDOWN') {
                setResendCooldown(err.retryAfterSeconds || 60);
            }
            setError(err.message || 'Could not resend verification code.');
        } finally {
            setResendingOtp(false);
        }
    };

    const handleWalletSignup = useCallback(async () => {
        if (verifyingRef.current || !address) return;
        verifyingRef.current = true;
        setLoading(true);
        setError(null);
        try {
            const { nonce, issued_at: issuedAt } = await requestWalletNonce(address);
            const domain = window.location.host;
            const message = `Sign in to Hiring Plug with your wallet\n\nDomain: ${domain}\nAddress: ${address}\nStatement: I am authenticating with my Hiring Plug account.\n\nNonce: ${nonce}\nIssued At: ${issuedAt}`;

            const signature = await signMessageAsync({ message });
            await signInWithWallet(address, signature, message, true);
            navigate('/app/profile');
        } catch (err) {
            console.error("Signature error:", err);
            setError(`Wallet verification failed: ${err.message}`);
        } finally {
            setLoading(false);
            verifyingRef.current = false;
        }
    }, [address, navigate, requestWalletNonce, signInWithWallet, signMessageAsync]);

    // Wallet Verification Effect
    useEffect(() => {
        if (authMethod === 'wallet' && isConnected && address && !verifyingRef.current) {
            handleWalletSignup();
        }
    }, [isConnected, address, authMethod, handleWalletSignup]);

    const startWalletLogin = () => {
        console.log("startWalletLogin clicked (Signup). IsConnected:", isConnected, "openConnectModal ready:", !!openConnectModal);
        setError(null);
        
        if (isConnected) {
            setAuthMethod('wallet');
            // The useEffect will trigger handleWalletSignup() automatically
        } else if (openConnectModal) {
            setAuthMethod('wallet');
            openConnectModal();
        } else {
            console.error("RainbowKit Modal not available yet (Signup).");
            setError("Connection modal is initializing. If this persists, please refresh the page.");
        }
    };

    const socialMethods = [
        { icon: <FaGoogle />, name: 'Google', onClick: () => showToast('Google Signup - Coming Soon', 'info') },
        { icon: <FaGithub />, name: 'GitHub', onClick: () => showToast('GitHub Signup - Coming Soon', 'info') },
    ];

    if (otpStep) {
        const isLocked = lockoutSeconds > 0;
        return (
            <div className="signup-container otp-view">
                <div className="auth-section">
                    <div className="auth-content">
                        <Link to="/" className="brand-logo">
                            <img src={logo} alt="Hiring Plug" />
                        </Link>
                        <div className="header-text">
                            <h2 className="otp-title">Enter verification code</h2>
                            <p>
                                We sent a 6-digit code to <strong>{pendingEmail}</strong>. It expires in 10 minutes.
                            </p>
                        </div>

                        {error && (
                            <div className={`error-msg ${errorState ? `error-${errorState}` : ''}`}>
                                {error}
                                {isLocked && (
                                    <div style={{ marginTop: '6px', fontWeight: 600 }}>
                                        Try again in {formatCountdown(lockoutSeconds)}
                                    </div>
                                )}
                            </div>
                        )}

                        <form onSubmit={handleVerifyOtp} className="signup-form">
                            <div className="input-group">
                                <label htmlFor="otp-code">6-Digit Code</label>
                                <input
                                    id="otp-code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    value={otpCode}
                                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    placeholder="000000"
                                    className="otp-input"
                                    disabled={isLocked || verifyingOtp}
                                    autoFocus
                                    required
                                />
                            </div>

                            <Button
                                variant="primary"
                                type="submit"
                                className="signup-btn"
                                disabled={isLocked || verifyingOtp || otpCode.length !== 6}
                            >
                                {verifyingOtp ? 'Verifying...' : isLocked ? 'Temporarily Locked' : 'Verify Email'}
                            </Button>
                        </form>

                        <div className="otp-actions">
                            <button
                                type="button"
                                className="resend-btn"
                                onClick={handleResendOtp}
                                disabled={resendCooldown > 0 || resendingOtp || isLocked}
                            >
                                {resendingOtp
                                    ? 'Sending...'
                                    : resendCooldown > 0
                                        ? `Resend code in ${resendCooldown}s`
                                        : 'Resend code'}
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
                                <FaArrowLeft style={{ marginRight: '8px' }} /> Use a different email
                            </button>
                        </div>
                    </div>
                </div>
                <style>{`
                    .signup-container.otp-view { height: calc(100vh - 60px); display: flex; align-items: center; justify-content: center; background: #000; color: #fff; margin-top: 60px; zoom: 0.9; }
                    .otp-view .auth-section { flex: 1; display: flex; justify-content: center; padding: 20px; }
                    .otp-view .auth-content { width: 100%; max-width: 380px; }
                    .otp-title { font-size: 1.6rem; margin-bottom: 8px; color: #fff; }
                    .header-text p { color: #aaa; margin-bottom: 20px; font-size: 0.9rem; line-height: 1.5; }
                    .brand-logo img { height: 32px; margin-bottom: 24px; }
                    .signup-form { display: flex; flex-direction: column; gap: 14px; }
                    .input-group { display: flex; flex-direction: column; gap: 6px; }
                    .input-group label { font-size: 0.8rem; color: #fff; font-weight: 500; }
                    .otp-input {
                        background: #fff;
                        border: 1px solid #e0e0e0;
                        padding: 14px;
                        border-radius: 10px;
                        font-size: 1.6rem;
                        font-weight: 700;
                        letter-spacing: 0.45em;
                        text-align: center;
                        color: #000;
                        font-variant-numeric: tabular-nums;
                    }
                    .otp-input:disabled { opacity: 0.6; cursor: not-allowed; }
                    .signup-btn {
                        margin-top: 6px;
                        padding: 14px !important;
                        font-size: 1rem !important;
                        background: linear-gradient(135deg, var(--primary-orange) 0%, #ff6b1a 100%) !important;
                        color: #fff !important;
                        border-radius: 12px !important;
                        font-weight: 600 !important;
                        border: none !important;
                        cursor: pointer !important;
                    }
                    .signup-btn:disabled { opacity: 0.6; cursor: not-allowed; }
                    .error-msg { background: rgba(231, 76, 60, 0.12); border: 1px solid #e74c3c; color: #ff6b6b; padding: 10px 12px; border-radius: 8px; margin-bottom: 16px; font-size: 0.85rem; line-height: 1.4; }
                    .error-msg.error-expired { background: rgba(245, 158, 11, 0.12); border-color: #f59e0b; color: #fbbf24; }
                    .error-msg.error-locked { background: rgba(220, 38, 38, 0.18); border-color: #ef4444; color: #fca5a5; }
                    .otp-actions { margin-top: 18px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
                    .resend-btn { background: none; border: none; color: var(--primary-orange); font-size: 0.9rem; font-weight: 600; cursor: pointer; padding: 6px 10px; }
                    .resend-btn:disabled { color: #666; cursor: not-allowed; }
                    .back-link-btn { background: none; border: none; color: #aaa; font-size: 0.85rem; cursor: pointer; display: flex; align-items: center; justify-content: center; margin-top: 8px; }
                    .back-link-btn:hover { color: #fff; }
                `}</style>
            </div>
        );
    }

    return (
        <div className="signup-container">
            {/* Left Side: Auth Form */}
            <div className="auth-section">
                <div className="auth-content">
                    <Link to="/" className="brand-logo">
                        <img src={logo} alt="Hiring Plug" />
                    </Link>

                    <div className="header-text">
                        <p>Create your account to join Hiring Plug</p>
                    </div>

                    {isApplyGate && (
                        <div style={{ background: 'rgba(237, 80, 0, 0.14)', border: '1px solid rgba(237, 80, 0, 0.45)', color: '#fff', padding: '10px 12px', borderRadius: '8px', marginBottom: '15px', fontSize: '0.85rem', fontWeight: 500 }}>
                            Sign in to apply for this job
                        </div>
                    )}

                    {error && <div className="error-msg">{error}</div>}

                    {/* METHOD SELECTION SCREEN */}
                    {!authMethod && (
                        <div className="method-selection">
                            <Button variant="outline" className="auth-method-btn" onClick={() => setAuthMethod('email')}>
                                Sign up with Email
                            </Button>
                            <Button variant="primary" className="auth-method-btn wallet-btn" onClick={startWalletLogin}>
                                <FaWallet /> Sign up with Wallet
                            </Button>
                            
                            <div className="auth-footer" style={{ marginTop: '30px' }}>
                                <Link to={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login'}>Already have an account? Log in</Link>
                            </div>
                        </div>
                    )}

                    {/* EMAIL SIGNUP SCREEN */}
                    {authMethod === 'email' && (
                        <>
                            <form onSubmit={handleEmailSubmit} className="signup-form">
                                <div className="form-row">
                                    <div className="input-group">
                                        <label>Username</label>
                                        <input
                                            name="username"
                                            type="text"
                                            value={formData.username}
                                            onChange={handleChange}
                                            required
                                            placeholder="Satoshi"
                                        />
                                    </div>
                                </div>

                                <div className="form-row">
                                    <div className="input-group">
                                        <label>{formData.role === 'project' ? 'Business Email Address' : 'Email Address'}</label>
                                        <input
                                            name="email"
                                            type="email"
                                            value={formData.email}
                                            onChange={handleChange}
                                            required
                                            placeholder={formData.role === 'project' ? 'you@company.com' : 'you@example.com'}
                                        />
                                        {formData.role === 'project' && (
                                            <span
                                                style={{
                                                    fontSize: '0.75rem',
                                                    color:
                                                        formData.email.includes('@') && !isBusinessEmail(formData.email)
                                                            ? '#ff6b6b'
                                                            : '#aaa',
                                                    marginTop: '2px',
                                                }}
                                            >
                                                {formData.email.includes('@') && !isBusinessEmail(formData.email)
                                                    ? 'Personal email providers (Gmail, Yahoo, Outlook, etc.) cannot be used for Project accounts.'
                                                    : 'Business email required for Project accounts (e.g. name@company.com).'}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="form-row">
                                    <div className="input-group">
                                        <label>Password</label>
                                        <input
                                            name="password"
                                            type="password"
                                            value={formData.password}
                                            onChange={handleChange}
                                            required
                                            placeholder="••••••••"
                                            minLength="6"
                                        />
                                    </div>
                                </div>

                                <div className="form-row">
                                    <div className="input-group">
                                        <label>I am joining as a...</label>
                                        <div className="role-selector">
                                            <label className={`role-option ${formData.role === 'talent' ? 'active' : ''}`}>
                                                <input
                                                    type="radio"
                                                    name="role"
                                                    value="talent"
                                                    checked={formData.role === 'talent'}
                                                    onChange={handleChange}
                                                />
                                                Talent
                                            </label>
                                            <label className={`role-option ${formData.role === 'project' ? 'active' : ''}`}>
                                                <input
                                                    type="radio"
                                                    name="role"
                                                    value="project"
                                                    checked={formData.role === 'project'}
                                                    onChange={handleChange}
                                                />
                                                Project
                                            </label>
                                            <label className={`role-option ${formData.role === 'bd' ? 'active' : ''}`}>
                                                <input
                                                    type="radio"
                                                    name="role"
                                                    value="bd"
                                                    checked={formData.role === 'bd'}
                                                    onChange={handleChange}
                                                />
                                                BD
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                {formData.role === 'bd' && (
                                    <div className="form-row">
                                        <div className="input-group">
                                            <label>BD Payout Wallet Address (BSC / EVM, optional)</label>
                                            <input
                                                name="bdWalletAddress"
                                                type="text"
                                                value={formData.bdWalletAddress}
                                                onChange={handleChange}
                                                placeholder="0x..."
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="form-row">
                                    <div className="input-group">
                                        <label>{formData.role === 'project' ? 'Hiring Position / Role' : 'Primary Focus'}</label>
                                        <div className={`custom-dropdown ${isDropdownOpen ? 'open' : ''}`}>
                                            <div
                                                className="dropdown-trigger"
                                                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                            >
                                                {formData.primarySkill
                                                    ? skillOptions.find(opt => opt.value === formData.primarySkill)?.label
                                                    : 'Select your focus'}
                                                <span className="dropdown-arrow"></span>
                                            </div>

                                            {isDropdownOpen && (
                                                <div className="dropdown-menu">
                                                    {skillOptions.map((opt) => (
                                                        <div
                                                            key={opt.value}
                                                            className={`dropdown-item ${formData.primarySkill === opt.value ? 'selected' : ''}`}
                                                            onClick={() => selectSkill(opt.value)}
                                                        >
                                                            {opt.label}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        {/* Hidden input for form submission if needed, though we use formData state */}
                                        <input type="hidden" name="primarySkill" value={formData.primarySkill} required />
                                    </div>
                                </div>

                                <div className="form-row">
                                    <label style={{
                                        display: 'flex',
                                        alignItems: 'flex-start',
                                        gap: '10px',
                                        fontSize: '0.82rem',
                                        color: '#ccc',
                                        cursor: 'pointer',
                                        lineHeight: 1.45,
                                    }}>
                                        <input
                                            type="checkbox"
                                            checked={acceptedPolicies}
                                            onChange={(e) => setAcceptedPolicies(e.target.checked)}
                                            style={{ marginTop: '3px', accentColor: 'var(--primary-orange)' }}
                                        />
                                        <span>
                                            I agree to the{' '}
                                            <Link to="/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-orange)', textDecoration: 'underline' }}>
                                                Terms and Conditions
                                            </Link>{' '}
                                            and{' '}
                                            <Link to="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-orange)', textDecoration: 'underline' }}>
                                                Privacy Policy
                                            </Link>.
                                        </span>
                                    </label>
                                </div>

                                {formData.role === 'bd' && (
                                    <div className="form-row">
                                        <label style={{
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            gap: '10px',
                                            fontSize: '0.82rem',
                                            color: '#ccc',
                                            cursor: 'pointer',
                                            lineHeight: 1.45,
                                        }}>
                                            <input
                                                type="checkbox"
                                                checked={acceptedBdTerms}
                                                onChange={(e) => setAcceptedBdTerms(e.target.checked)}
                                                style={{ marginTop: '3px', accentColor: 'var(--primary-orange)' }}
                                            />
                                            <span>
                                                I accept the{' '}
                                                <Link to="/bd-terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-orange)', textDecoration: 'underline' }}>
                                                    Hiring Plug Business Developer Terms
                                                </Link>.
                                            </span>
                                        </label>
                                    </div>
                                )}

                                <Button variant="primary" type="submit" className="signup-btn" disabled={loading}>
                                    {loading ? 'Creating Account...' : 'Sign Up'}
                                </Button>
                            </form>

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
                                    <FaArrowLeft style={{marginRight: '8px'}}/> Back to options
                                </button>
                            </div>
                        </>
                    )}

                    {/* WALLET SIGNUP SCREEN */}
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
                </div>
            </div>

            {/* Right Side: Brand Card (Exact copy from Login.jsx) */}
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
                .signup-container {
                    display: flex;
                    height: calc(100vh - 60px);
                    margin-top: 60px;
                    background: #000;
                    color: #fff;
                    font-family: var(--font-main);
                    overflow-y: auto;
                }

                /* Left Auth Section */
                .auth-section {
                    flex: 1;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    padding: 20px;
                    background: radial-gradient(circle at center, rgba(237, 80, 0, 0.05) 0%, #000 70%);
                    overflow-y: auto; /* Allow scrolling for signup form if needed */
                }

                .auth-content {
                    width: 100%;
                    max-width: 360px;
                    padding: 20px 0;
                }

                .brand-logo img {
                    height: 32px;
                    margin-bottom: 20px;
                }

                .header-text p {
                    color: #aaa;
                    margin-bottom: 20px;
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

                .signup-form {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }

                .input-group {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }

                .input-group label {
                    font-size: 0.8rem;
                    color: #fff;
                    font-weight: 500;
                }

                .input-group input, .dropdown-trigger {
                    background: #fff;
                    border: 1px solid #e0e0e0;
                    padding: 12px 14px;
                    border-radius: 10px;
                    font-size: 0.9rem;
                    color: #000;
                    width: 100%;
                    transition: all 0.2s;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.02);
                    cursor: pointer;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                }

                .input-group input:focus, .custom-dropdown.open .dropdown-trigger {
                    outline: none;
                    border-color: #333;
                    box-shadow: 0 0 0 3px rgba(237, 80, 0, 0.1);
                }

                .custom-dropdown {
                    position: relative;
                    width: 100%;
                }

                .dropdown-arrow {
                    width: 10px;
                    height: 10px;
                    border-left: 2px solid #666;
                    border-bottom: 2px solid #666;
                    transform: rotate(-45deg);
                    margin-bottom: 4px;
                    transition: transform 0.3s;
                }

                .custom-dropdown.open .dropdown-arrow {
                    transform: rotate(135deg);
                    margin-bottom: -4px;
                }

                .dropdown-menu {
                    position: absolute;
                    top: calc(100% + 5px);
                    left: 0;
                    right: 0;
                    background: #111;
                    border: 1px solid #333;
                    border-radius: 12px;
                    z-index: 100;
                    overflow: hidden;
                    box-shadow: 0 10px 25px rgba(0,0,0,0.5);
                    animation: slideDown 0.2s ease-out;
                }

                @keyframes slideDown {
                    from { opacity: 0; transform: translateY(-10px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                .dropdown-item {
                    padding: 12px 16px;
                    font-size: 0.9rem;
                    color: #ccc;
                    cursor: pointer;
                    transition: all 0.2s;
                    border-bottom: 1px solid #222;
                }

                .dropdown-item:last-child {
                    border-bottom: none;
                }

                .dropdown-item:hover {
                    background: rgba(237, 80, 0, 0.1);
                    color: var(--primary-orange);
                    padding-left: 20px;
                }

                .dropdown-item.selected {
                    background: rgba(237, 80, 0, 0.2);
                    color: var(--primary-orange);
                    font-weight: 600;
                }

                .role-selector {
                    display: flex;
                    gap: 10px;
                }

                .role-option {
                    flex: 1;
                    padding: 8px;
                    background: #111;
                    border: 1px solid #333;
                    border-radius: 8px;
                    text-align: center;
                    cursor: pointer;
                    font-size: 0.85rem;
                    color: #888;
                    transition: all 0.2s;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .role-option input {
                    display: none;
                }

                .role-option.active {
                    background: rgba(237, 80, 0, 0.1);
                    border-color: var(--primary-orange);
                    color: var(--primary-orange);
                    font-weight: 600;
                }

                .signup-btn {
                    margin-top: 12px;
                    padding: 14px !important;
                    font-size: 1rem !important;
                    background: linear-gradient(135deg, var(--primary-orange) 0%, #ff6b1a 100%) !important;
                    color: #fff !important;
                    border-radius: 12px !important;
                    font-weight: 600 !important;
                    border: none !important;
                    cursor: pointer !important;
                    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
                    box-shadow: 0 4px 15px rgba(237, 80, 0, 0.3) !important;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                }

                .signup-btn:hover:not(:disabled) {
                    transform: translateY(-2px);
                    box-shadow: 0 6px 20px rgba(237, 80, 0, 0.4) !important;
                    filter: brightness(1.1);
                }

                .signup-btn:active:not(:disabled) {
                    transform: translateY(0);
                }

                .signup-btn:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                    filter: grayscale(0.5);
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
                    margin: 20px 0;
                }

                .social-item {
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }

                .social-icon-btn {
                    width: 40px;
                    height: 40px;
                    border-radius: 50%;
                    border: 1px solid #333;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.1rem;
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
                    font-size: 0.85rem;
                    color: #888;
                }

                .auth-footer a {
                    color: #fff;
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
                    margin-top: 15px;
                    position: relative;
                }

                .promo-content h3 {
                    font-size: 1.25rem;
                    line-height: 1.2;
                    margin-bottom: 10px;
                }

                .promo-content p {
                    font-size: 0.8rem;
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
                    line-height: 1;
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
                    margin: 0;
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
                    .signup-container {
                        height: auto;
                        min-height: calc(100vh - 60px);
                        overflow-y: auto;
                    }
                    .brand-section {
                        display: none;
                    }
                    .auth-section {
                        padding: 40px 20px;
                        height: auto;
                        overflow-y: visible;
                    }
                }
            `}</style>
        </div>
    );
};

export default Signup;
