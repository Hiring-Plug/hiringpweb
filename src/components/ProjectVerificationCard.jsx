import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FaArrowRight,
    FaCheckCircle,
    FaCoins,
    FaGlobe,
    FaLinkedin,
    FaPlus,
    FaShieldAlt,
    FaSpinner,
    FaTwitter,
} from 'react-icons/fa';
import Card from './Card';
import Badge from './Badge';
import Button from './Button';
import {
    VERIFICATION_PRICING,
    VERIFICATION_STEPS,
    VERIFICATION_STATUS_META,
    formatUsdFromCents,
} from '../config/verificationConfig';
import { validateVerificationStep } from '../utils/verificationValidation';
import { addSkippedVerificationStep } from '../utils/verificationApi';
import { useToast } from '../context/useToast';

const STEP_ICONS = {
    domain: <FaGlobe />,
    x_account: <FaTwitter />,
    founder_linkedin: <FaLinkedin />,
    token_contract: <FaCoins />,
};

const ProjectVerificationCard = ({ verification, onVerificationUpdated }) => {
    const navigate = useNavigate();
    const { showToast } = useToast();

    const [editingStep, setEditingStep] = useState(null);
    const [stepInput, setStepInput] = useState('');
    const [stepError, setStepError] = useState('');
    const [savingStep, setSavingStep] = useState(false);

    const status = verification?.status || 'unverified';
    const statusMeta = VERIFICATION_STATUS_META[status] || VERIFICATION_STATUS_META.unverified;
    const canAddSkippedForFree = ['awaiting_payment', 'paid', 'pending_review', 'verified'].includes(status);

    const handleOpenAddSkipped = (step) => {
        setEditingStep(step.key);
        setStepInput('');
        setStepError('');
    };

    const handleSaveSkipped = async (step) => {
        const check = validateVerificationStep(step.key, stepInput);
        if (!check.valid) {
            setStepError(check.error);
            return;
        }

        setSavingStep(true);
        setStepError('');
        try {
            const res = await addSkippedVerificationStep({
                step: step.key,
                value: check.normalized,
            });
            onVerificationUpdated(res.verification);
            setEditingStep(null);
            setStepInput('');
            showToast(`${step.shortLabel} added for free (no refund on prior skip charge).`, 'success');
        } catch (err) {
            setStepError(err.message || 'Could not save check.');
        } finally {
            setSavingStep(false);
        }
    };

    return (
        <Card
            title="Project Verification"
            subtitle={`Base ${formatUsdFromCents(VERIFICATION_PRICING.BASE_FEE_CENTS)} • +${formatUsdFromCents(VERIFICATION_PRICING.SKIP_FEE_CENTS)} per skipped check`}
            interactive={false}
            action={<Badge variant={statusMeta.variant}>{verification ? statusMeta.label : 'Not Started'}</Badge>}
        >
            <div className="hp-verif-card-body">
                <div className="hp-verif-checks-list">
                    {VERIFICATION_STEPS.map((step) => {
                        const value = verification?.[step.field];
                        const isSkipped = Boolean(verification?.[step.skippedField]) && !value;
                        const isEditingThis = editingStep === step.key;

                        return (
                            <div key={step.key} className="hp-verif-check-item">
                                <div className="hp-verif-check-top">
                                    <div className="hp-verif-check-info">
                                        <span className="hp-verif-check-icon">{STEP_ICONS[step.key]}</span>
                                        <div>
                                            <strong>{step.title}</strong>
                                            <div className="hp-verif-check-val">
                                                {value ? value : isSkipped ? 'Skipped' : 'Not provided yet'}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="hp-verif-check-actions">
                                        {value ? (
                                            <Badge variant={status === 'verified' ? 'success' : 'orange'}>
                                                <FaCheckCircle size={10} />
                                                {status === 'verified' ? 'Verified' : 'Provided'}
                                            </Badge>
                                        ) : isSkipped && canAddSkippedForFree ? (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => handleOpenAddSkipped(step)}
                                            >
                                                <FaPlus size={10} /> Add Free
                                            </Button>
                                        ) : isSkipped ? (
                                            <Badge variant="warning">Skipped</Badge>
                                        ) : (
                                            <Badge variant="default">Pending</Badge>
                                        )}
                                    </div>
                                </div>

                                {isEditingThis && (
                                    <div className="hp-inline-form" style={{ marginTop: 'var(--space-3)' }}>
                                        <div className="hp-field">
                                            <label>{step.title} (Free to add — no refund of skip charge)</label>
                                            <input
                                                value={stepInput}
                                                onChange={(e) => {
                                                    setStepInput(e.target.value);
                                                    if (stepError) setStepError('');
                                                }}
                                                placeholder={step.placeholder}
                                                disabled={savingStep}
                                            />
                                            {stepError && (
                                                <span style={{ color: 'var(--color-danger)', fontSize: 'var(--text-xs)' }}>
                                                    {stepError}
                                                </span>
                                            )}
                                        </div>
                                        <div className="hp-inline-actions">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setEditingStep(null)}
                                                disabled={savingStep}
                                            >
                                                Cancel
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="primary"
                                                size="sm"
                                                onClick={() => handleSaveSkipped(step)}
                                                disabled={savingStep}
                                            >
                                                {savingStep ? <><FaSpinner className="spin" /> Saving...</> : 'Save Check'}
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {verification?.total_fee_cents != null && (
                    <div className="hp-verif-fee-row">
                        <span>Calculated Verification Fee</span>
                        <strong>{formatUsdFromCents(verification.total_fee_cents)}</strong>
                    </div>
                )}

                {(!verification || status === 'unverified' || status === 'draft' || status === 'awaiting_payment') && (
                    <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => navigate('/app/verification')}
                        style={{ alignSelf: 'flex-start' }}
                    >
                        <FaShieldAlt />
                        {!verification || status === 'unverified'
                            ? 'Get verified'
                            : status === 'awaiting_payment'
                                ? 'View Payment Summary'
                                : 'Resume Verification'}
                        <FaArrowRight />
                    </Button>
                )}
            </div>

            <style>{`
                .hp-verif-card-body {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-verif-checks-list {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }
                .hp-verif-check-item {
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-verif-check-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-verif-check-info {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    min-width: 0;
                }
                .hp-verif-check-icon {
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    flex-shrink: 0;
                }
                .hp-verif-check-val {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    word-break: break-all;
                }
                .hp-verif-check-actions {
                    flex-shrink: 0;
                }
                .hp-verif-fee-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding-top: var(--space-2);
                    border-top: 1px solid var(--color-border);
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-verif-fee-row strong {
                    color: var(--color-primary);
                    font-size: var(--text-base);
                }
            `}</style>
        </Card>
    );
};

export default ProjectVerificationCard;
