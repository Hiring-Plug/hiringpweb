import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import { completeBdSetup, getAccountProfiles } from '../utils/bdApi';
import Button from '../components/Button';
import Card from '../components/Card';
import Badge from '../components/Badge';
import logo from '../assets/banner-dark-transparent.png';
import { FaArrowRight, FaCheckCircle, FaCopy, FaShieldAlt, FaSpinner, FaUserTie } from 'react-icons/fa';

const BdSignup = () => {
    const { user, requestBdSignupOtp, verifySignupOtp } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const [step, setStep] = useState('email'); // 'email' | 'otp' | 'setup' | 'done'
    const [email, setEmail] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [resendCooldown, setResendCooldown] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Short BD setup state (shown only after OTP verification)
    const [displayName, setDisplayName] = useState('');
    const [walletAddress, setWalletAddress] = useState('');
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [policiesAccepted, setPoliciesAccepted] = useState(false);
    const [createdBd, setCreatedBd] = useState(null);

    useEffect(() => {
        if (!user?.id) return;
        getAccountProfiles()
            .then((acct) => {
                if (acct?.has_bd && acct?.bd_profile?.status === 'pending_setup') {
                    setStep('setup');
                }
            })
            .catch(() => {});
    }, [user?.id]);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = setInterval(() => {
            setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [resendCooldown]);

    const handleSendCode = async (e) => {
        e.preventDefault();
        const normalized = email.trim().toLowerCase();
        if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
            setError('Please enter a valid email address.');
            return;
        }
        if (step === 'email' && !policiesAccepted) {
            setError('Please accept the Terms and Conditions and Privacy Policy to continue.');
            return;
        }
        setError('');
        setLoading(true);
        try {
            await requestBdSignupOtp(normalized);
            setEmail(normalized);
            setOtpCode('');
            setStep('otp');
            setResendCooldown(60);
            showToast('Verification code sent! Check your email.', 'success');
        } catch (err) {
            if (err.code === 'RESEND_COOLDOWN') {
                setResendCooldown(err.retryAfterSeconds || 60);
                setEmail(normalized);
                setStep('otp');
            }
            setError(err.message || 'Could not send verification code.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyCode = async (e) => {
        e.preventDefault();
        const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
        if (cleanCode.length !== 6) {
            setError('Please enter the 6-digit verification code.');
            return;
        }
        setError('');
        setLoading(true);
        try {
            const res = await verifySignupOtp(email.trim().toLowerCase(), cleanCode, 'bd_signup');
            if (res?.needs_bd_setup === false) {
                showToast('BD profile activated!', 'success');
                navigate('/app/dashboard', { replace: true });
                return;
            }
            setStep('setup');
            showToast('Email verified! Complete your BD setup.', 'success');
        } catch (err) {
            setError(err.message || 'Verification failed.');
        } finally {
            setLoading(false);
        }
    };

    const handleCompleteSetup = async (e) => {
        e.preventDefault();
        const name = displayName.trim();
        const wallet = walletAddress.trim();
        if (name.length < 2) {
            setError('Please enter your name or partner display name.');
            return;
        }
        if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
            setError('Please enter a valid BSC wallet address (0x followed by 40 hex characters).');
            return;
        }
        if (!termsAccepted) {
            setError('Please accept the BD partner terms to continue.');
            return;
        }

        setError('');
        setLoading(true);
        try {
            const res = await completeBdSetup({
                displayName: name,
                walletAddress: wallet,
                termsAccepted: true,
            });
            setCreatedBd(res.bd_profile || null);
            setStep('done');
            showToast('BD profile created! Your referral link is ready.', 'success');
        } catch (err) {
            setError(err.message || 'Could not complete BD setup.');
        } finally {
            setLoading(false);
        }
    };

    const refLink = createdBd?.referral_code
        ? `https://hiringplug.xyz/signup?role=project&ref=${createdBd.referral_code}`
        : '';

    const handleCopyLink = async () => {
        if (!refLink) return;
        try {
            await navigator.clipboard.writeText(refLink);
            showToast('Referral link copied!', 'success');
        } catch {
            showToast('Could not copy link.', 'error');
        }
    };

    return (
        <div className="hp-bd-signup-page">
            <div className="hp-bd-signup-card-wrap">
                <Link to="/" className="hp-bd-logo">
                    <img src={logo} alt="Hiring Plug" />
                </Link>

                <Card interactive={false}>
                    <div className="hp-bd-head">
                        <div className="hp-bd-icon"><FaUserTie /></div>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <h1>Become a Hiring Plug BD</h1>
                                <Badge variant="orange">Partner Program</Badge>
                            </div>
                            <p>
                                Refer Web3 projects and earn HPLUG tokens plus 10% USD commissions.
                            </p>
                        </div>
                    </div>

                    {error && <div className="hp-bd-error">{error}</div>}

                    {step === 'email' && (
                        <form onSubmit={handleSendCode} className="hp-bd-form">
                            <div className="hp-bd-field">
                                <label htmlFor="bd-email">Email Address</label>
                                <input
                                    id="bd-email"
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    required
                                    disabled={loading}
                                />
                                <span className="hp-bd-hint">
                                    You can use the same email as your Talent account or a new email.
                                </span>
                            </div>
                            <label className="hp-bd-terms">
                                <input
                                    type="checkbox"
                                    checked={policiesAccepted}
                                    onChange={(e) => setPoliciesAccepted(e.target.checked)}
                                    disabled={loading}
                                />
                                <span>
                                    I agree to the{' '}
                                    <Link to="/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                        Terms and Conditions
                                    </Link>{' '}
                                    and{' '}
                                    <Link to="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                        Privacy Policy
                                    </Link>.
                                </span>
                            </label>
                            <Button type="submit" variant="primary" disabled={loading} style={{ width: '100%' }}>
                                {loading ? <><FaSpinner className="spin" /> Sending Code...</> : <>Continue with Email Code <FaArrowRight /></>}
                            </Button>
                            <div className="hp-bd-foot-link">
                                <Link to="/login">Already have an account? Log in</Link>
                            </div>
                        </form>
                    )}

                    {step === 'otp' && (
                        <form onSubmit={handleVerifyCode} className="hp-bd-form">
                            <p className="hp-bd-otp-copy">
                                Enter the 6-digit verification code sent to <strong>{email}</strong>.
                            </p>
                            <div className="hp-bd-field">
                                <label htmlFor="bd-otp">6-Digit Code</label>
                                <input
                                    id="bd-otp"
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={otpCode}
                                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    placeholder="000000"
                                    disabled={loading}
                                    autoFocus
                                />
                            </div>
                            <Button type="submit" variant="primary" disabled={loading} style={{ width: '100%' }}>
                                {loading ? <><FaSpinner className="spin" /> Verifying...</> : <>Verify Code <FaArrowRight /></>}
                            </Button>
                            <div className="hp-bd-otp-actions">
                                <button
                                    type="button"
                                    disabled={resendCooldown > 0 || loading}
                                    onClick={handleSendCode}
                                >
                                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                                </button>
                                <button type="button" onClick={() => { setStep('email'); setError(''); }}>
                                    Change email
                                </button>
                            </div>
                        </form>
                    )}

                    {step === 'setup' && (
                        <form onSubmit={handleCompleteSetup} className="hp-bd-form">
                            <div className="hp-bd-field">
                                <label htmlFor="bd-name">Your Name / Partner Name</label>
                                <input
                                    id="bd-name"
                                    type="text"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    placeholder="e.g. Alex Rivera"
                                    required
                                    disabled={loading}
                                />
                            </div>

                            <div className="hp-bd-field">
                                <label htmlFor="bd-wallet">BSC Payout Wallet Address</label>
                                <input
                                    id="bd-wallet"
                                    type="text"
                                    value={walletAddress}
                                    onChange={(e) => setWalletAddress(e.target.value)}
                                    placeholder="0x..."
                                    required
                                    disabled={loading}
                                />
                                <span className="hp-bd-hint">
                                    Must be a valid BEP-20 / BSC wallet address (starts with 0x).
                                </span>
                            </div>

                            <label className="hp-bd-terms">
                                <input
                                    type="checkbox"
                                    checked={termsAccepted}
                                    onChange={(e) => setTermsAccepted(e.target.checked)}
                                    disabled={loading}
                                />
                                <span>
                                    I accept the{' '}
                                    <Link to="/bd-terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                        Hiring Plug Business Developer Terms
                                    </Link>,{' '}
                                    <Link to="/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                        Terms and Conditions
                                    </Link>, and{' '}
                                    <Link to="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                        Privacy Policy
                                    </Link>.
                                </span>
                            </label>

                            <Button type="submit" variant="primary" disabled={loading} style={{ width: '100%' }}>
                                {loading ? <><FaSpinner className="spin" /> Creating BD Profile...</> : <>Generate My Referral Link <FaArrowRight /></>}
                            </Button>
                        </form>
                    )}

                    {step === 'done' && (
                        <div className="hp-bd-form">
                            <div className="hp-bd-success-box">
                                <FaCheckCircle size={20} style={{ color: 'var(--color-success)' }} />
                                <div>
                                    <strong>Your BD Profile is Live!</strong>
                                    <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                                        Code: <strong>{createdBd?.referral_code}</strong>
                                    </p>
                                </div>
                            </div>

                            {refLink && (
                                <div className="hp-bd-link-copy">
                                    <code>{refLink}</code>
                                    <Button type="button" variant="outline" size="sm" onClick={handleCopyLink}>
                                        <FaCopy size={11} /> Copy
                                    </Button>
                                </div>
                            )}

                            <div className="hp-bd-notice">
                                <FaShieldAlt />
                                <span>Track referrals, payouts, and switch profiles anytime from your dashboard.</span>
                            </div>

                            <Button
                                type="button"
                                variant="primary"
                                style={{ width: '100%' }}
                                onClick={() => navigate('/app/dashboard', { replace: true })}
                            >
                                Go to BD Dashboard <FaArrowRight />
                            </Button>
                        </div>
                    )}
                </Card>
            </div>

            <style>{`
                .hp-bd-signup-page {
                    min-height: 100vh;
                    background: var(--color-bg);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: var(--space-6) var(--space-4);
                }
                .hp-bd-signup-card-wrap {
                    width: 100%;
                    max-width: 500px;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }
                .hp-bd-logo {
                    align-self: center;
                }
                .hp-bd-logo img {
                    height: 36px;
                }
                .hp-bd-head {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                    margin-bottom: var(--space-5);
                }
                .hp-bd-icon {
                    width: 44px;
                    height: 44px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.2rem;
                    flex-shrink: 0;
                }
                .hp-bd-head h1 {
                    margin: 0;
                    font-size: var(--text-xl);
                }
                .hp-bd-head p {
                    margin: 4px 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-bd-error {
                    padding: var(--space-3);
                    margin-bottom: var(--space-4);
                    border-radius: var(--radius);
                    background: var(--color-danger-soft);
                    border: 1px solid rgba(239, 68, 68, 0.4);
                    color: var(--color-danger);
                    font-size: var(--text-xs);
                }
                .hp-bd-form {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-bd-field {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .hp-bd-field label {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-muted);
                }
                .hp-bd-field input {
                    width: 100%;
                    padding: 12px 14px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border-strong);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    font-size: 16px;
                }
                .hp-bd-hint {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
                .hp-bd-otp-copy {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-bd-otp-actions {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--text-xs);
                }
                .hp-bd-otp-actions button {
                    color: var(--color-primary);
                    font-weight: 600;
                }
                .hp-bd-otp-actions button:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }
                .hp-bd-terms {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-2);
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    cursor: pointer;
                }
                .hp-bd-terms input {
                    margin-top: 2px;
                }
                .hp-bd-success-box {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    background: var(--color-success-soft);
                    border: 1px solid rgba(34, 197, 94, 0.35);
                }
                .hp-bd-link-copy {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                }
                .hp-bd-link-copy code {
                    flex: 1;
                    font-size: var(--text-xs);
                    word-break: break-all;
                }
                .hp-bd-notice {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-bd-foot-link {
                    text-align: center;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-bd-foot-link a:hover {
                    color: var(--color-primary);
                }
                .spin {
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    to { transform: rotate(360deg); }
                }
            `}</style>
        </div>
    );
};

export default BdSignup;
