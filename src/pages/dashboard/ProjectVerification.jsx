import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import {
    VERIFICATION_PRICING,
    VERIFICATION_STEPS,
    VERIFICATION_STATUS_META,
    PAYMENT_CONFIG,
    formatUsdFromCents,
} from '../../config/verificationConfig';
import { validateVerificationStep } from '../../utils/verificationValidation';
import {
    fetchProjectVerification,
    saveVerificationStep,
    saveVerificationProgress,
    proceedToVerificationPayment,
    submitVerificationPayment,
} from '../../utils/verificationApi';
import Button from '../../components/Button';
import Card from '../../components/Card';
import Badge from '../../components/Badge';
import Skeleton from '../../components/Skeleton';
import {
    FaArrowLeft,
    FaArrowRight,
    FaCheck,
    FaCoins,
    FaCopy,
    FaForward,
    FaGlobe,
    FaLinkedin,
    FaLock,
    FaShieldAlt,
    FaSpinner,
    FaTwitter,
} from 'react-icons/fa';

const STEP_ICONS = {
    domain: <FaGlobe />,
    x_account: <FaTwitter />,
    founder_linkedin: <FaLinkedin />,
    token_contract: <FaCoins />,
};

const EMPTY_VALUES = {
    domain: '',
    x_account: '',
    founder_linkedin: '',
    token_contract: '',
};

const EMPTY_SKIPPED = {
    domain: false,
    x_account: false,
    founder_linkedin: false,
    token_contract: false,
};

const ProjectVerification = () => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const isProject = user?.user_metadata?.role === 'project';

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [currentStep, setCurrentStep] = useState(-1); // -1 = intro, 0..3 = 4 steps, 4 = payment summary
    const [verification, setVerification] = useState(null);
    const [pricing, setPricing] = useState({
        BASE_FEE_CENTS: VERIFICATION_PRICING.BASE_FEE_CENTS,
        SKIP_FEE_CENTS: VERIFICATION_PRICING.SKIP_FEE_CENTS,
    });
    const [values, setValues] = useState(EMPTY_VALUES);
    const [skippedMap, setSkippedMap] = useState(EMPTY_SKIPPED);
    const [fieldError, setFieldError] = useState('');
    const [txHashInput, setTxHashInput] = useState('');
    const [verifyingPayment, setVerifyingPayment] = useState(false);
    const [paymentError, setPaymentError] = useState(null); // { message, code, retryable }

    const syncFromRecord = useCallback((record, serverPricing) => {
        if (serverPricing) {
            setPricing({
                BASE_FEE_CENTS: serverPricing.BASE_FEE_CENTS ?? VERIFICATION_PRICING.BASE_FEE_CENTS,
                SKIP_FEE_CENTS: serverPricing.SKIP_FEE_CENTS ?? VERIFICATION_PRICING.SKIP_FEE_CENTS,
            });
        }
        if (!record) return;
        setVerification(record);
        setValues({
            domain: record.domain || '',
            x_account: record.x_account || '',
            founder_linkedin: record.founder_linkedin || '',
            token_contract: record.token_contract || '',
        });
        setSkippedMap({
            domain: Boolean(record.domain_skipped) && !record.domain,
            x_account: Boolean(record.x_skipped) && !record.x_account,
            founder_linkedin: Boolean(record.founder_skipped) && !record.founder_linkedin,
            token_contract: Boolean(record.contract_skipped) && !record.token_contract,
        });
    }, []);

    useEffect(() => {
        if (!user?.id) return;
        if (!isProject) {
            navigate('/app/profile', { replace: true });
            return;
        }

        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetchProjectVerification();
                if (cancelled) return;
                syncFromRecord(res?.verification, res?.pricing);

                // Resume exactly where the user stopped
                const rec = res?.verification;
                if (!rec || rec.status === 'unverified') {
                    setCurrentStep(-1);
                } else if (rec.status !== 'draft') {
                    setCurrentStep(VERIFICATION_STEPS.length);
                } else if (typeof rec.last_step === 'number' && rec.last_step >= 0 && rec.last_step <= VERIFICATION_STEPS.length) {
                    setCurrentStep(rec.last_step);
                } else {
                    const firstPendingIdx = VERIFICATION_STEPS.findIndex(
                        (s) => !rec[s.field] && !rec[s.skippedField],
                    );
                    setCurrentStep(firstPendingIdx === -1 ? VERIFICATION_STEPS.length : firstPendingIdx);
                }
            } catch (err) {
                if (!cancelled) {
                    showToast(err.message || 'Could not load verification status.', 'error');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [user?.id, isProject, navigate, syncFromRecord, showToast]);

    // Live fee calculation from current step state (mirrored by server on every save)
    const liveSkippedCount = VERIFICATION_STEPS.reduce((count, step) => {
        const isSkipped = skippedMap[step.key] && !values[step.key]?.trim();
        return count + (isSkipped ? 1 : 0);
    }, 0);
    const isWaived = Boolean(verification?.payment_waived);
    const liveTotalCents = isWaived ? 0 : pricing.BASE_FEE_CENTS + liveSkippedCount * pricing.SKIP_FEE_CENTS;
    const authoritativeTotalCents = isWaived
        ? 0
        : (currentStep === VERIFICATION_STEPS.length && verification?.total_fee_cents != null
            ? verification.total_fee_cents
            : liveTotalCents);

    const isLockedAfterPayment =
        verification && !['draft', 'awaiting_payment'].includes(verification.status);

    const isIntroStep = currentStep === -1;
    const activeStepMeta = currentStep >= 0 ? VERIFICATION_STEPS[currentStep] : null;
    const isSummaryStep = currentStep === VERIFICATION_STEPS.length;
    const totalScreens = VERIFICATION_STEPS.length + 1;
    const progressPct = isIntroStep ? 0 : Math.round(((currentStep + 1) / totalScreens) * 100);

    const handleSkipForNow = async () => {
        setSaving(true);
        try {
            if (currentStep >= 0 && verification) {
                await saveVerificationProgress({ lastStep: currentStep });
            }
            showToast('Progress saved. You can resume verification anytime.', 'info');
            navigate('/app/dashboard');
        } catch (err) {
            showToast(err.message || 'Could not save progress.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const advanceOrProceedToPayment = async (updatedRecord) => {
        if (currentStep < VERIFICATION_STEPS.length - 1) {
            setCurrentStep((prev) => prev + 1);
            return;
        }

        // Last step completed/skipped -> verify all 4 steps are resolved & transition to awaiting_payment
        const allResolved = VERIFICATION_STEPS.every(
            (s) => Boolean(updatedRecord?.[s.field]) || Boolean(updatedRecord?.[s.skippedField]),
        );
        if (!allResolved) {
            const firstMissing = VERIFICATION_STEPS.findIndex(
                (s) => !updatedRecord?.[s.field] && !updatedRecord?.[s.skippedField],
            );
            setCurrentStep(firstMissing >= 0 ? firstMissing : 0);
            showToast('Please complete or skip each step before payment.', 'warning');
            return;
        }

        const res = await proceedToVerificationPayment();
        syncFromRecord(res.verification, res.pricing);
        setCurrentStep(VERIFICATION_STEPS.length);
    };

    const handleContinueStep = async (e) => {
        e.preventDefault();
        if (!activeStepMeta || isLockedAfterPayment) return;

        const rawValue = values[activeStepMeta.key] || '';
        const check = validateVerificationStep(activeStepMeta.key, rawValue);
        if (!check.valid) {
            setFieldError(check.error);
            return;
        }

        setFieldError('');
        setSaving(true);
        try {
            const res = await saveVerificationStep({
                step: activeStepMeta.key,
                value: check.normalized,
                skipped: false,
                nextStep: Math.min(currentStep + 1, VERIFICATION_STEPS.length),
            });
            syncFromRecord(res.verification, res.pricing);
            await advanceOrProceedToPayment(res.verification);
        } catch (err) {
            setFieldError(err.message || 'Could not save step.');
        } finally {
            setSaving(false);
        }
    };

    const handleSkipStep = async () => {
        if (!activeStepMeta || isLockedAfterPayment) return;

        setFieldError('');
        setSaving(true);
        try {
            const res = await saveVerificationStep({
                step: activeStepMeta.key,
                value: null,
                skipped: true,
                nextStep: Math.min(currentStep + 1, VERIFICATION_STEPS.length),
            });
            syncFromRecord(res.verification, res.pricing);
            await advanceOrProceedToPayment(res.verification);
        } catch (err) {
            showToast(err.message || 'Could not skip step.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleJumpToStep = (idx) => {
        if (isLockedAfterPayment) return;
        setFieldError('');
        setCurrentStep(idx);
    };

    const handleCopyWallet = async () => {
        if (!PAYMENT_CONFIG.RECEIVING_WALLET) return;
        try {
            await navigator.clipboard.writeText(PAYMENT_CONFIG.RECEIVING_WALLET);
            showToast('Receiving wallet address copied!', 'success');
        } catch {
            showToast('Could not copy wallet address.', 'error');
        }
    };

    const handleVerifyPayment = async (e) => {
        if (e) e.preventDefault();
        const trimmed = txHashInput.trim();
        if (!/^0x[a-fA-F0-9]{64}$/.test(trimmed)) {
            setPaymentError({
                message: 'Please enter a valid transaction hash (0x followed by 64 hex characters).',
                code: 'INVALID_HASH',
                retryable: false,
            });
            return;
        }

        setPaymentError(null);
        setVerifyingPayment(true);
        try {
            const res = await submitVerificationPayment({ txHash: trimmed });
            syncFromRecord(res.verification, null);
            showToast('Payment verified! Your project is now pending review.', 'success');
        } catch (err) {
            const retryableCodes = new Set(['TX_PENDING', 'INSUFFICIENT_CONFIRMATIONS', 'RPC_ERROR']);
            setPaymentError({
                message: err.message || 'Could not verify payment.',
                code: err.code || '',
                retryable: retryableCodes.has(err.code),
            });
        } finally {
            setVerifyingPayment(false);
        }
    };

    const statusMeta = VERIFICATION_STATUS_META[verification?.status || 'unverified'] || VERIFICATION_STATUS_META.unverified;

    if (loading) {
        return (
            <div className="hp-verif-page">
                <Card interactive={false}>
                    <Skeleton height="32px" width="260px" />
                    <div style={{ marginTop: '16px' }}>
                        <Skeleton height="120px" />
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="hp-verif-page">
            {/* Header & Live Fee Pill */}
            <div className="hp-verif-header">
                <div>
                    <div className="hp-verif-title-row">
                        <h1>Project Verification</h1>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    </div>
                    <p className="hp-verif-subtitle">
                        Complete the 4 verification checks or skip any check for {formatUsdFromCents(pricing.SKIP_FEE_CENTS)} each.
                    </p>
                </div>

                <div className="hp-live-fee-pill" aria-live="polite">
                    <span className="hp-fee-label">{isWaived ? 'Verification Fee' : 'Estimated Total'}</span>
                    <strong className="hp-fee-amount">
                        {isWaived ? '$0 (Waived)' : formatUsdFromCents(authoritativeTotalCents)}
                    </strong>
                    <span className="hp-fee-meta">
                        {isWaived
                            ? 'Payment waived by admin — submit details only'
                            : (
                                <>
                                    Base {formatUsdFromCents(pricing.BASE_FEE_CENTS)}
                                    {liveSkippedCount > 0
                                        ? ` + ${liveSkippedCount} skipped (${formatUsdFromCents(liveSkippedCount * pricing.SKIP_FEE_CENTS)})`
                                        : ' • 0 skipped'}
                                </>
                            )}
                    </span>
                </div>
            </div>

            {/* Stepper Progress (shown once started) */}
            {!isIntroStep && (
                <Card interactive={false} className="hp-verif-stepper-card">
                    <div className="hp-verif-progress-meta">
                        <span>
                            {isSummaryStep
                                ? 'Summary & Payment'
                                : `Step ${currentStep + 1} of ${VERIFICATION_STEPS.length}: ${activeStepMeta.title}`}
                        </span>
                        <span>{progressPct}%</span>
                    </div>
                    <div className="hp-verif-progress-track">
                        <div className="hp-verif-progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>

                    <div className="hp-verif-step-pills">
                        {VERIFICATION_STEPS.map((step, idx) => {
                            const isProvided = Boolean(values[step.key]?.trim()) && !skippedMap[step.key];
                            const isSkipped = skippedMap[step.key] && !values[step.key]?.trim();
                            const isActive = idx === currentStep;
                            return (
                                <button
                                    key={step.key}
                                    type="button"
                                    disabled={isLockedAfterPayment}
                                    className={`hp-verif-pill ${isActive ? 'active' : ''} ${isProvided ? 'provided' : ''} ${isSkipped ? 'skipped' : ''}`}
                                    onClick={() => handleJumpToStep(idx)}
                                >
                                    <span className="hp-pill-num">
                                        {isProvided ? <FaCheck size={10} /> : idx + 1}
                                    </span>
                                    <span>{step.shortLabel}</span>
                                    {isSkipped && <span className="hp-pill-tag">Skipped</span>}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            disabled={!verification || verification.status === 'draft' || verification.status === 'unverified'}
                            className={`hp-verif-pill ${isSummaryStep ? 'active' : ''}`}
                            onClick={() => handleJumpToStep(VERIFICATION_STEPS.length)}
                        >
                            <span className="hp-pill-num">5</span>
                            <span>Payment</span>
                        </button>
                    </div>
                </Card>
            )}

            {/* Intro Screen OR Step Screen OR Payment Summary Screen */}
            {isIntroStep ? (
                <Card interactive={false} className="hp-verif-step-card">
                    <div className="hp-step-heading">
                        <div className="hp-step-icon"><FaShieldAlt /></div>
                        <div>
                            <h2>Verify Your Project</h2>
                            <p>
                                Your profile is live. Verify it to earn a badge and build trust with talent.
                            </p>
                        </div>
                    </div>

                    <div className="hp-verif-notice" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
                        <strong>How verification works:</strong>
                        <span>1. Complete up to 4 checks: Project Domain, Project X Account, Founder LinkedIn, and Token Contract.</span>
                        <span>2. Base fee is {formatUsdFromCents(pricing.BASE_FEE_CENTS)}. Skipping a check adds {formatUsdFromCents(pricing.SKIP_FEE_CENTS)} (max $49 if all 4 are skipped).</span>
                        <span>3. You can skip verification entirely for now and return anytime from your dashboard or profile.</span>
                    </div>

                    <div className="hp-verif-actions">
                        <Button
                            type="button"
                            variant="ghost"
                            disabled={saving}
                            onClick={handleSkipForNow}
                        >
                            Skip for now
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            disabled={saving}
                            onClick={() => setCurrentStep(0)}
                        >
                            Start Verification <FaArrowRight />
                        </Button>
                    </div>
                </Card>
            ) : !isSummaryStep && activeStepMeta ? (
                <Card interactive={false} className="hp-verif-step-card">
                    <form onSubmit={handleContinueStep} className="hp-verif-form">
                        <div className="hp-step-heading">
                            <div className="hp-step-icon">{STEP_ICONS[activeStepMeta.key]}</div>
                            <div>
                                <h2>{activeStepMeta.title}</h2>
                                <p>{activeStepMeta.subtitle}</p>
                            </div>
                        </div>

                        <div className="hp-verif-field">
                            <label htmlFor={`verif-${activeStepMeta.key}`}>{activeStepMeta.title}</label>
                            <input
                                id={`verif-${activeStepMeta.key}`}
                                type="text"
                                value={values[activeStepMeta.key] || ''}
                                onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setValues((prev) => ({ ...prev, [activeStepMeta.key]: nextVal }));
                                    if (nextVal.trim()) {
                                        setSkippedMap((prev) => ({ ...prev, [activeStepMeta.key]: false }));
                                    }
                                    if (fieldError) setFieldError('');
                                }}
                                placeholder={activeStepMeta.placeholder}
                                disabled={saving || isLockedAfterPayment}
                                autoFocus
                            />
                            {fieldError ? (
                                <p className="hp-field-error">{fieldError}</p>
                            ) : (
                                <p className="hp-field-helper">{activeStepMeta.helper}</p>
                            )}
                        </div>

                        <div className="hp-verif-notice">
                            <FaShieldAlt />
                            <span>
                                Format is validated now, but checks are not marked verified until payment and review are completed.
                            </span>
                        </div>

                        <div className="hp-verif-actions">
                            <div className="hp-actions-left" style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                {currentStep > 0 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        disabled={saving}
                                        onClick={() => {
                                            setFieldError('');
                                            setCurrentStep((prev) => Math.max(0, prev - 1));
                                        }}
                                    >
                                        <FaArrowLeft /> Back
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={saving}
                                    onClick={handleSkipForNow}
                                >
                                    Skip for now
                                </Button>
                            </div>

                            <div className="hp-actions-right">
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={saving || isLockedAfterPayment}
                                    onClick={handleSkipStep}
                                >
                                    <FaForward /> Skip (+{formatUsdFromCents(pricing.SKIP_FEE_CENTS)})
                                </Button>
                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={saving || isLockedAfterPayment}
                                >
                                    {saving ? (
                                        <>
                                            <FaSpinner className="spin" /> Saving...
                                        </>
                                    ) : currentStep === VERIFICATION_STEPS.length - 1 ? (
                                        <>
                                            Review &amp; Continue <FaArrowRight />
                                        </>
                                    ) : (
                                        <>
                                            Save &amp; Next <FaArrowRight />
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    </form>
                </Card>
            ) : (
                <Card interactive={false} className="hp-verif-summary-card">
                    <div className="hp-step-heading">
                        <div className="hp-step-icon"><FaLock /></div>
                        <div>
                            <h2>Verification Summary &amp; Payment</h2>
                            <p>
                                Review your submitted checks and server-calculated fee before proceeding to payment.
                            </p>
                        </div>
                    </div>

                    <div className="hp-summary-grid">
                        {/* Checks list */}
                        <div className="hp-summary-checks">
                            <h3>Submitted Checks</h3>
                            {VERIFICATION_STEPS.map((step, idx) => {
                                const providedVal = verification?.[step.field];
                                const isSkipped = Boolean(verification?.[step.skippedField]) && !providedVal;
                                return (
                                    <div key={step.key} className="hp-summary-row">
                                        <div className="hp-summary-row-left">
                                            <span className="hp-summary-icon">{STEP_ICONS[step.key]}</span>
                                            <div>
                                                <strong>{step.title}</strong>
                                                <div className="hp-summary-val">
                                                    {providedVal ? providedVal : 'Skipped'}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="hp-summary-row-right">
                                            {providedVal ? (
                                                <Badge variant="success">Provided</Badge>
                                            ) : (
                                                <Badge variant="warning">
                                                    Skipped (+{formatUsdFromCents(pricing.SKIP_FEE_CENTS)})
                                                </Badge>
                                            )}
                                            {!isLockedAfterPayment && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleJumpToStep(idx)}
                                                >
                                                    {isSkipped ? 'Provide' : 'Edit'}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Fee breakdown */}
                        <div className="hp-fee-breakdown">
                            <h3>Fee Breakdown</h3>
                            <div className="hp-fee-line">
                                <span>Base verification fee</span>
                                <strong>{formatUsdFromCents(verification?.base_fee_cents ?? pricing.BASE_FEE_CENTS)}</strong>
                            </div>
                            <div className="hp-fee-line">
                                <span>
                                    Skipped steps ({verification?.skipped_count ?? liveSkippedCount} &times;{' '}
                                    {formatUsdFromCents(verification?.skip_fee_cents ?? pricing.SKIP_FEE_CENTS)})
                                </span>
                                <strong>
                                    {formatUsdFromCents(
                                        (verification?.skipped_count ?? liveSkippedCount) *
                                            (verification?.skip_fee_cents ?? pricing.SKIP_FEE_CENTS),
                                    )}
                                </strong>
                            </div>
                            <div className="hp-fee-divider" />
                            <div className="hp-fee-line hp-fee-total">
                                <span>Total Due</span>
                                <strong>{formatUsdFromCents(verification?.total_fee_cents ?? liveTotalCents)}</strong>
                            </div>

                            <p className="hp-fee-note">
                                Fee is calculated on the server from your saved steps. Skipped checks can be added later for free from your project profile, with no refund of the skip charge.
                            </p>

                            <div className="hp-saas-pay-card">
                                <div className="hp-saas-pay-head">
                                    <div>
                                        <span className="hp-saas-pay-eyebrow">On-Chain Settlement</span>
                                        <h4>{PAYMENT_CONFIG.CHAIN_NAME}</h4>
                                    </div>
                                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                                </div>

                                {isWaived ? (
                                    <div className="hp-payment-confirmed">
                                        <p style={{ color: 'var(--color-text)', fontWeight: 600 }}>
                                            Payment Waived by Admin — No Payment Required
                                        </p>
                                        <p>
                                            Your verification details have been submitted for review.
                                        </p>
                                    </div>
                                ) : ['paid', 'pending_review', 'verified', 'rejected'].includes(verification?.status) ? (
                                    <div className="hp-payment-confirmed">
                                        <p style={{ color: 'var(--color-text)', fontWeight: 600 }}>
                                            Payment Received ({verification.payment_amount_token || formatUsdFromCents(verification.payment_amount_cents)} {verification.payment_token || 'USD'})
                                        </p>
                                        {verification.payment_tx_hash && (
                                            <div className="hp-tx-recorded">
                                                <span>Tx Hash:</span>
                                                <code>{verification.payment_tx_hash}</code>
                                            </div>
                                        )}
                                        {verification.paid_at && (
                                            <span className="hp-fee-meta">
                                                Paid on {new Date(verification.paid_at).toLocaleString()}
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <form onSubmit={handleVerifyPayment} className="hp-payment-form">
                                        <div className="hp-saas-amount-banner">
                                            <div>
                                                <span className="hp-saas-pay-eyebrow">Total Due</span>
                                                <div className="hp-saas-amount-val">
                                                    {formatUsdFromCents(verification?.total_fee_cents ?? liveTotalCents)}
                                                </div>
                                            </div>
                                            <div className="hp-saas-token-pills">
                                                {PAYMENT_CONFIG.ACCEPTED_TOKENS.map((tok) => (
                                                    <span key={tok} className="hp-token-pill">{tok}</span>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="hp-saas-steps-guide">
                                            <span>1. Send exact amount in <strong>USDT</strong> or <strong>USDC</strong> on <strong>BSC</strong>.</span>
                                            <span>2. Paste your transaction hash below for instant verification.</span>
                                        </div>

                                        <div className="hp-pay-wallet-box">
                                            <div className="hp-pay-wallet-label">
                                                <span>Receiving Wallet (BEP-20 / BSC)</span>
                                            </div>
                                            {PAYMENT_CONFIG.RECEIVING_WALLET ? (
                                                <div className="hp-wallet-copy-row">
                                                    <code>{PAYMENT_CONFIG.RECEIVING_WALLET}</code>
                                                    <Button type="button" variant="outline" size="sm" onClick={handleCopyWallet}>
                                                        <FaCopy size={11} /> Copy
                                                    </Button>
                                                </div>
                                            ) : (
                                                <p className="hp-field-error">
                                                    Receiving wallet is not configured (set VITE_VERIFICATION_RECEIVING_WALLET).
                                                </p>
                                            )}
                                        </div>

                                        <div className="hp-verif-field" style={{ marginBottom: 0 }}>
                                            <label htmlFor="verif-tx-hash">Transaction Hash</label>
                                            <input
                                                id="verif-tx-hash"
                                                type="text"
                                                value={txHashInput}
                                                onChange={(e) => {
                                                    setTxHashInput(e.target.value);
                                                    if (paymentError) setPaymentError(null);
                                                }}
                                                placeholder="0x..."
                                                disabled={verifyingPayment}
                                            />
                                        </div>

                                        {paymentError && (
                                            <div className={`hp-payment-alert ${paymentError.retryable ? 'is-warning' : 'is-error'}`}>
                                                <span>{paymentError.message}</span>
                                                {paymentError.retryable && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={verifyingPayment}
                                                        onClick={() => handleVerifyPayment()}
                                                    >
                                                        Retry Verification
                                                    </Button>
                                                )}
                                            </div>
                                        )}

                                        <Button
                                            type="submit"
                                            variant="primary"
                                            style={{ width: '100%' }}
                                            disabled={verifyingPayment || !PAYMENT_CONFIG.RECEIVING_WALLET}
                                        >
                                            {verifyingPayment ? (
                                                <>
                                                    <FaSpinner className="spin" /> Verifying On-Chain...
                                                </>
                                            ) : (
                                                'Verify On-Chain Payment'
                                            )}
                                        </Button>
                                    </form>
                                )}

                                <div className="hp-payment-actions">
                                    {!isLockedAfterPayment && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setCurrentStep(VERIFICATION_STEPS.length - 1)}
                                        >
                                            <FaArrowLeft /> Back to Steps
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={handleSkipForNow}
                                    >
                                        Skip for now
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </Card>
            )}

            <style>{`
                .hp-verif-page {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                    max-width: 960px;
                    margin: 0 auto;
                }
                .hp-verif-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-verif-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-verif-title-row h1 {
                    font-size: var(--text-2xl);
                    margin: 0;
                }
                .hp-verif-subtitle {
                    margin: var(--space-2) 0 0;
                    color: var(--color-text-muted);
                    font-size: var(--text-sm);
                }
                .hp-live-fee-pill {
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    display: flex;
                    flex-direction: column;
                    align-items: flex-end;
                    min-width: 210px;
                }
                .hp-fee-label {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .hp-fee-amount {
                    font-size: var(--text-xl);
                    color: var(--color-primary);
                    line-height: 1.2;
                }
                .hp-fee-meta {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
                .hp-verif-progress-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    margin-bottom: var(--space-2);
                }
                .hp-verif-progress-track {
                    height: 6px;
                    background: var(--color-surface-elevated);
                    border-radius: var(--radius-full);
                    overflow: hidden;
                    margin-bottom: var(--space-4);
                }
                .hp-verif-progress-fill {
                    height: 100%;
                    background: var(--color-primary);
                    transition: width 0.25s ease;
                }
                .hp-verif-step-pills {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-verif-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: 6px 12px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-text-muted);
                    font-size: var(--text-xs);
                    font-weight: 600;
                    cursor: pointer;
                    transition: border-color 0.2s ease, color 0.2s ease, background 0.2s ease;
                }
                .hp-verif-pill:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }
                .hp-verif-pill.active {
                    border-color: var(--color-primary);
                    background: var(--color-primary-soft);
                    color: var(--color-text);
                }
                .hp-verif-pill.provided:not(.active) {
                    border-color: rgba(34, 197, 94, 0.4);
                    color: var(--color-success);
                }
                .hp-pill-num {
                    width: 18px;
                    height: 18px;
                    border-radius: 50%;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    background: rgba(255, 255, 255, 0.08);
                    font-size: 11px;
                }
                .hp-pill-tag {
                    color: var(--color-warning);
                    font-size: 11px;
                }
                .hp-step-heading {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-4);
                    margin-bottom: var(--space-5);
                }
                .hp-step-icon {
                    width: 44px;
                    height: 44px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.15rem;
                    flex-shrink: 0;
                }
                .hp-step-heading h2 {
                    margin: 0 0 var(--space-1);
                    font-size: var(--text-xl);
                }
                .hp-step-heading p {
                    margin: 0;
                    color: var(--color-text-muted);
                    font-size: var(--text-sm);
                }
                .hp-verif-field {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    margin-bottom: var(--space-4);
                }
                .hp-verif-field label {
                    font-size: var(--text-sm);
                    font-weight: 600;
                    color: var(--color-text);
                }
                .hp-verif-field input {
                    width: 100%;
                    padding: 12px 14px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border-strong);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    font-size: var(--text-base);
                }
                .hp-verif-field input:focus {
                    border-color: var(--color-primary);
                }
                .hp-field-helper {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    margin: 0;
                }
                .hp-field-error {
                    font-size: var(--text-xs);
                    color: var(--color-danger);
                    margin: 0;
                }
                .hp-verif-notice {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    font-size: var(--text-xs);
                    margin-bottom: var(--space-5);
                }
                .hp-verif-actions {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-actions-right {
                    display: flex;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-summary-grid {
                    display: grid;
                    grid-template-columns: 1.3fr 1fr;
                    gap: var(--space-5);
                }
                @media (max-width: 768px) {
                    .hp-summary-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .hp-summary-checks h3,
                .hp-fee-breakdown h3 {
                    font-size: var(--text-base);
                    margin: 0 0 var(--space-3);
                }
                .hp-summary-checks {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-summary-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-3);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-summary-row-left {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    min-width: 0;
                }
                .hp-summary-icon {
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                }
                .hp-summary-val {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    word-break: break-all;
                }
                .hp-summary-row-right {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-shrink: 0;
                }
                .hp-fee-breakdown {
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-fee-line {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-fee-divider {
                    height: 1px;
                    background: var(--color-border);
                }
                .hp-fee-total {
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-fee-total strong {
                    color: var(--color-primary);
                }
                .hp-fee-note {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    margin: 0;
                }
                .hp-payment-placeholder {
                    margin-top: var(--space-2);
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px dashed var(--color-primary-border);
                    background: var(--color-primary-soft);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-payment-placeholder p {
                    margin: 0;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-saas-pay-card {
                    margin-top: var(--space-2);
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border-strong);
                    background: linear-gradient(180deg, rgba(255,255,255,0.03) 0%, rgba(237,80,0,0.05) 100%);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                    box-shadow: var(--shadow-sm);
                }
                .hp-saas-pay-head {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-3);
                    padding-bottom: var(--space-3);
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-saas-pay-head h4 {
                    margin: 2px 0 0;
                    font-size: var(--text-base);
                }
                .hp-saas-pay-eyebrow {
                    font-size: 11px;
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    color: var(--color-text-subtle);
                    font-weight: 600;
                }
                .hp-saas-amount-banner {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-3);
                    padding: var(--space-3) var(--space-4);
                    border-radius: var(--radius);
                    background: var(--color-surface);
                    border: 1px solid var(--color-primary-border);
                }
                .hp-saas-amount-val {
                    font-size: var(--text-2xl);
                    font-weight: 700;
                    color: var(--color-primary);
                    line-height: 1.15;
                }
                .hp-saas-token-pills {
                    display: flex;
                    gap: 6px;
                }
                .hp-token-pill {
                    padding: 4px 10px;
                    border-radius: var(--radius-full);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-text);
                    font-size: 11px;
                    font-weight: 700;
                }
                .hp-saas-steps-guide {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-payment-actions {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-payment-form,
                .hp-payment-confirmed {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-payment-instructions {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                }
                .hp-pay-row {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-pay-row strong {
                    color: var(--color-text);
                }
                .hp-pay-wallet-box {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    padding-top: var(--space-2);
                    border-top: 1px solid var(--color-border);
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-wallet-copy-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-wallet-copy-row code,
                .hp-tx-recorded code {
                    font-size: 11px;
                    word-break: break-all;
                    color: var(--color-text);
                    background: var(--color-surface-elevated);
                    padding: 4px 8px;
                    border-radius: var(--radius-sm);
                    border: 1px solid var(--color-border);
                }
                .hp-tx-recorded {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-payment-alert {
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    font-size: var(--text-xs);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    align-items: flex-start;
                }
                .hp-payment-alert.is-error {
                    background: var(--color-danger-soft);
                    border: 1px solid rgba(239, 68, 68, 0.35);
                    color: var(--color-danger);
                }
                .hp-payment-alert.is-warning {
                    background: var(--color-warning-soft);
                    border: 1px solid rgba(245, 158, 11, 0.35);
                    color: var(--color-warning);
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

export default ProjectVerification;
