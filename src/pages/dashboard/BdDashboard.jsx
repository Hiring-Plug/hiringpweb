import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { fetchBdDashboard, updateBdWallet } from '../../utils/bdApi';
import { BD_CONFIG, formatCommissionAmount } from '../../config/bdConfig';
import Card from '../../components/Card';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import Skeleton from '../../components/Skeleton';
import {
    FaCheckCircle,
    FaCoins,
    FaCopy,
    FaDollarSign,
    FaLink,
    FaSpinner,
    FaUsers,
    FaWallet,
} from 'react-icons/fa';

const LEDGER_STATUS_VARIANT = {
    pending: 'warning',
    approved: 'orange',
    paid: 'success',
};

const LEDGER_TYPE_LABEL = {
    token_upfront: 'Verification Upfront (HPLUG)',
    verification_fee_pct: 'Verification Fee (10%)',
    token_after_spend: 'Spend Milestone (HPLUG)',
    service_spend_pct: 'Service Spend (10%)',
};

function getProjectStage(project) {
    const status = project?.verification?.status;
    if (status === 'verified') return { label: 'Verified', variant: 'success' };
    if (status === 'paid' || status === 'pending_review') return { label: 'Verification Paid', variant: 'orange' };
    return { label: 'Signed Up', variant: 'default' };
}

function getWindowEndDate(firstPaymentAt, windowMonths = 3) {
    if (!firstPaymentAt) return '—';
    const d = new Date(firstPaymentAt);
    d.setUTCMonth(d.getUTCMonth() + windowMonths);
    return d.toLocaleDateString();
}

const BdDashboard = () => {
    const { user } = useAuth();
    const { showToast } = useToast();

    const [loading, setLoading] = useState(true);
    const [savingWallet, setSavingWallet] = useState(false);
    const [bdProfile, setBdProfile] = useState(null);
    const [walletInput, setWalletInput] = useState('');
    const [referredProjects, setReferredProjects] = useState([]);
    const [ledger, setLedger] = useState([]);
    const [config, setConfig] = useState(BD_CONFIG);
    const [selectedProjectId, setSelectedProjectId] = useState(null);

    const loadData = useCallback(async () => {
        if (!user?.id) return;
        try {
            const res = await fetchBdDashboard();
            setBdProfile(res.profile || null);
            setWalletInput(res.profile?.bd_wallet_address || '');
            const projs = res.referred_projects || [];
            setReferredProjects(projs);
            setLedger(res.ledger || []);
            if (res.config) setConfig({ ...BD_CONFIG, ...res.config });
            if (projs.length > 0) {
                setSelectedProjectId((prev) => prev || projs[0].id);
            }
        } catch (err) {
            showToast(err.message || 'Could not load BD dashboard.', 'error');
        } finally {
            setLoading(false);
        }
    }, [user?.id, showToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const refCode = bdProfile?.bd_referral_code || '';
    const prodRefLink = refCode ? `https://hiringplug.xyz/signup?role=project&ref=${refCode}` : '';

    const handleCopyLink = async () => {
        if (!prodRefLink) return;
        try {
            await navigator.clipboard.writeText(prodRefLink);
            showToast('Referral link copied!', 'success');
        } catch {
            showToast('Could not copy referral link.', 'error');
        }
    };

    const handleSaveWallet = async (e) => {
        e.preventDefault();
        setSavingWallet(true);
        try {
            const res = await updateBdWallet(walletInput.trim());
            setBdProfile(res.profile || null);
            setWalletInput(res.profile?.bd_wallet_address || '');
            showToast('BD payout wallet saved!', 'success');
        } catch (err) {
            showToast(err.message || 'Could not save wallet address.', 'error');
        } finally {
            setSavingWallet(false);
        }
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <Skeleton height="120px" />
                <Skeleton height="220px" />
            </div>
        );
    }

    const verifiedCount = referredProjects.filter((p) => p.verification?.status === 'verified').length;
    const totalSpendCents = referredProjects.reduce((sum, p) => {
        const verifPaidCents = ['paid', 'pending_review', 'verified'].includes(p.verification?.status)
            ? Number(p.verification?.payment_amount_cents ?? p.verification?.total_fee_cents) || 0
            : 0;
        const serviceCents = Number(p.cumulative_service_spend_cents) || 0;
        return sum + verifPaidCents + serviceCents;
    }, 0);

    const sumBy = (currency, status) =>
        ledger
            .filter((e) => e.currency === currency && e.status === status)
            .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const hplugPending = sumBy('HPLUG', 'pending');
    const hplugApproved = sumBy('HPLUG', 'approved');
    const hplugPaid = sumBy('HPLUG', 'paid');

    const usdPending = sumBy('USD', 'pending');
    const usdApproved = sumBy('USD', 'approved');
    const usdPaid = sumBy('USD', 'paid');

    const selectedProject = referredProjects.find((p) => p.id === selectedProjectId) || null;
    const selectedProjectLedger = selectedProjectId
        ? ledger.filter((e) => e.project_id === selectedProjectId)
        : [];

    return (
        <div className="hp-bd-dash">
            {/* Referral Link & Wallet */}
            <Card
                title="BD Partner Dashboard"
                subtitle="Share your referral link with Web3 projects to earn HPLUG tokens and 10% USD commissions."
                interactive={false}
                action={<Badge variant="orange">Code: {refCode || 'Generating...'}</Badge>}
            >
                <div className="hp-bd-top-grid">
                    <div className="hp-bd-link-box">
                        <span className="hp-bd-label"><FaLink /> Your Referral Link</span>
                        <div className="hp-bd-copy-row">
                            <code>{prodRefLink}</code>
                            <Button variant="primary" size="sm" onClick={handleCopyLink} disabled={!prodRefLink}>
                                <FaCopy size={11} /> Copy
                            </Button>
                        </div>
                    </div>

                    <form onSubmit={handleSaveWallet} className="hp-bd-wallet-box">
                        <label htmlFor="bd-wallet-input" className="hp-bd-label">
                            <FaWallet /> Payout Wallet Address (BSC / EVM)
                        </label>
                        <div className="hp-bd-copy-row">
                            <input
                                id="bd-wallet-input"
                                type="text"
                                value={walletInput}
                                onChange={(e) => setWalletInput(e.target.value)}
                                placeholder="0x..."
                                disabled={savingWallet}
                            />
                            <Button type="submit" variant="secondary" size="sm" disabled={savingWallet}>
                                {savingWallet ? <FaSpinner className="spin" /> : 'Save'}
                            </Button>
                        </div>
                    </form>
                </div>
            </Card>

            {/* Summary Cards */}
            <div className="hp-bd-stats-grid">
                <Card interactive={false}>
                    <div className="hp-bd-stat">
                        <FaUsers className="hp-bd-stat-ic" />
                        <strong>{referredProjects.length}</strong>
                        <span>Projects Referred</span>
                    </div>
                </Card>
                <Card interactive={false}>
                    <div className="hp-bd-stat">
                        <FaCheckCircle className="hp-bd-stat-ic" />
                        <strong>{verifiedCount}</strong>
                        <span>Verified Projects</span>
                    </div>
                </Card>
                <Card interactive={false}>
                    <div className="hp-bd-stat">
                        <FaDollarSign className="hp-bd-stat-ic" />
                        <strong>${(totalSpendCents / 100).toFixed(2)}</strong>
                        <span>Total Referred Spend</span>
                    </div>
                </Card>
                <Card interactive={false}>
                    <div className="hp-bd-stat">
                        <FaCoins className="hp-bd-stat-ic" />
                        <strong>{(hplugPending + hplugApproved + hplugPaid)} {BD_CONFIG.TOKEN_SYMBOL}</strong>
                        <span>HPLUG Earnings</span>
                        <div className="hp-bd-split">
                            <span>Pending: {hplugPending}</span>
                            <span>Approved: {hplugApproved}</span>
                            <span>Paid: {hplugPaid}</span>
                        </div>
                    </div>
                </Card>
                <Card interactive={false}>
                    <div className="hp-bd-stat">
                        <FaDollarSign className="hp-bd-stat-ic" />
                        <strong>${(usdPending + usdApproved + usdPaid).toFixed(2)}</strong>
                        <span>USD Earnings</span>
                        <div className="hp-bd-split">
                            <span>Pending: ${usdPending.toFixed(2)}</span>
                            <span>Approved: ${usdApproved.toFixed(2)}</span>
                            <span>Paid: ${usdPaid.toFixed(2)}</span>
                        </div>
                    </div>
                </Card>
            </div>

            {referredProjects.length === 0 ? (
                <Card
                    title="Start Referring Projects"
                    subtitle="3 simple steps to earn HPLUG & USD commissions"
                    interactive={false}
                >
                    <div className="hp-bd-steps">
                        <div className="hp-bd-step-item">
                            <span className="hp-bd-step-num">1</span>
                            <div className="hp-bd-step-body">
                                <strong>Share your unique link</strong>
                                <p>Send <code>{prodRefLink}</code> directly to founders and hiring managers before they create a project account.</p>
                            </div>
                        </div>
                        <div className="hp-bd-step-item">
                            <span className="hp-bd-step-num">2</span>
                            <div className="hp-bd-step-body">
                                <strong>Project verifies its account</strong>
                                <p>Verification unlocks a gold badge &amp; unlimited job posts ($19 base) and triggers your {config.TOKEN_UPFRONT_AMOUNT} HPLUG (up to {config.TOKEN_UPFRONT_HOLD_DAYS} days for approval &amp; disbursement) + {config.VERIFICATION_FEE_PCT}% USD reward.</p>
                            </div>
                        </div>
                        <div className="hp-bd-step-item">
                            <span className="hp-bd-step-num">3</span>
                            <div className="hp-bd-step-body">
                                <strong>Earn ongoing service commissions</strong>
                                <p>Receive {config.SERVICE_SPEND_PCT}% USD on platform spend for {config.SERVICE_SPEND_WINDOW_MONTHS} months, plus {config.TOKEN_AFTER_SPEND_AMOUNT} HPLUG once cumulative spend reaches ${(config.SPEND_THRESHOLD_CENTS / 100).toFixed(0)}.</p>
                            </div>
                        </div>
                    </div>
                </Card>
            ) : (
                <>
                    {/* Referred Projects Table */}
                    <Card
                        title="Referred Projects"
                        subtitle="Select a project to inspect its per-project commission breakdown."
                        interactive={false}
                    >
                        <div className="hp-bd-table-wrap">
                            <table className="hp-bd-table">
                                <thead>
                                    <tr>
                                        <th>Project</th>
                                        <th>Signup Date</th>
                                        <th>Stage</th>
                                        <th>Fee Paid</th>
                                        <th>Spend to Date</th>
                                        <th>Commission Window End</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {referredProjects.map((proj) => {
                                        const stage = getProjectStage(proj);
                                        const verifPaidCents = ['paid', 'pending_review', 'verified'].includes(proj.verification?.status)
                                            ? Number(proj.verification?.payment_amount_cents ?? proj.verification?.total_fee_cents) || 0
                                            : 0;
                                        const spendCents = Number(proj.cumulative_service_spend_cents) || 0;
                                        const isSelected = selectedProjectId === proj.id;

                                        return (
                                            <tr key={proj.id} className={isSelected ? 'is-selected' : ''}>
                                                <td data-label="Project"><strong>{proj.full_name || `@${proj.username}`}</strong></td>
                                                <td data-label="Signup Date">{proj.referred_at ? new Date(proj.referred_at).toLocaleDateString() : '—'}</td>
                                                <td data-label="Stage"><Badge variant={stage.variant}>{stage.label}</Badge></td>
                                                <td data-label="Fee Paid">${(verifPaidCents / 100).toFixed(2)}</td>
                                                <td data-label="Spend to Date">${(spendCents / 100).toFixed(2)}</td>
                                                <td data-label="Window End">{getWindowEndDate(proj.first_confirmed_payment_at, config.SERVICE_SPEND_WINDOW_MONTHS)}</td>
                                                <td data-label="Actions">
                                                    <Button
                                                        type="button"
                                                        variant={isSelected ? 'primary' : 'outline'}
                                                        size="sm"
                                                        onClick={() => setSelectedProjectId(proj.id)}
                                                    >
                                                        {isSelected ? 'Viewing' : 'Details'}
                                                    </Button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    {/* Per-Project Commission Detail */}
                    {selectedProject && (
                        <Card
                            title={`Commissions: ${selectedProject.full_name || `@${selectedProject.username}`}`}
                            subtitle="Ledger entries and payout statuses for this project."
                            interactive={false}
                        >
                            {selectedProjectLedger.length === 0 ? (
                                <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                                    No commission entries for this project yet. Commissions are generated once verification payment is confirmed and approved.
                                </p>
                            ) : (
                                <div className="hp-bd-table-wrap">
                                    <table className="hp-bd-table">
                                        <thead>
                                            <tr>
                                                <th>Type</th>
                                                <th>Amount</th>
                                                <th>Status</th>
                                                <th>Created</th>
                                                <th>Approval &amp; Disbursement (up to 7 days)</th>
                                                <th>Paid / Note</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedProjectLedger.map((entry) => (
                                                <tr key={entry.id}>
                                                    <td data-label="Type">{LEDGER_TYPE_LABEL[entry.type] || entry.type}</td>
                                                    <td data-label="Amount"><strong>{formatCommissionAmount(entry.amount, entry.currency)}</strong></td>
                                                    <td data-label="Status">
                                                        <Badge variant={LEDGER_STATUS_VARIANT[entry.status] || 'default'}>
                                                            {entry.status}
                                                        </Badge>
                                                    </td>
                                                    <td data-label="Created">{new Date(entry.created_at).toLocaleDateString()}</td>
                                                    <td data-label="Approval & Disbursement">
                                                        {entry.hold_until
                                                            ? `Up to ${new Date(entry.hold_until).toLocaleDateString()}`
                                                            : '—'}
                                                    </td>
                                                    <td data-label="Paid / Note">
                                                        {entry.paid_at ? (
                                                            <div style={{ fontSize: 'var(--text-xs)' }}>
                                                                <div>{new Date(entry.paid_at).toLocaleDateString()}</div>
                                                                {entry.paid_note && <code style={{ wordBreak: 'break-all' }}>{entry.paid_note}</code>}
                                                            </div>
                                                        ) : '—'}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Card>
                    )}
                </>
            )}

            <style>{`
                .hp-bd-dash {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }
                .hp-bd-top-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: var(--space-4);
                }
                @media (max-width: 768px) {
                    .hp-bd-top-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .hp-bd-link-box,
                .hp-bd-wallet-box {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-bd-label {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-muted);
                }
                .hp-bd-copy-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-bd-copy-row code {
                    flex: 1;
                    min-width: 0;
                    word-break: break-all;
                    font-size: var(--text-xs);
                    padding: 8px 10px;
                    border-radius: var(--radius-sm);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                }
                .hp-bd-copy-row input {
                    flex: 1;
                    min-width: 180px;
                    padding: 8px 10px;
                    border-radius: var(--radius-sm);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border-strong);
                    color: var(--color-text);
                    font-size: var(--text-xs);
                }
                .hp-bd-stats-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
                    gap: var(--space-4);
                }
                .hp-bd-stat {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                .hp-bd-stat-ic {
                    color: var(--color-primary);
                    font-size: 1.1rem;
                }
                .hp-bd-stat strong {
                    font-size: var(--text-xl);
                }
                .hp-bd-stat span {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-bd-split {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    margin-top: 4px;
                    padding-top: 6px;
                    border-top: 1px solid var(--color-border);
                    font-size: 11px;
                    color: var(--color-text-subtle);
                }
                .hp-bd-steps {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-bd-step-item {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                }
                .hp-bd-step-num {
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    font-size: var(--text-xs);
                    font-weight: 700;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    margin-top: 2px;
                }
                .hp-bd-step-body {
                    min-width: 0;
                    flex: 1;
                }
                .hp-bd-step-body strong {
                    display: block;
                    font-size: var(--text-sm);
                    color: var(--color-text);
                    margin-bottom: 4px;
                }
                .hp-bd-step-body p {
                    margin: 0;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    line-height: 1.5;
                }
                .hp-bd-step-body code {
                    display: inline-block;
                    word-break: break-all;
                    font-size: 11px;
                    padding: 2px 6px;
                    border-radius: var(--radius-sm);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    color: var(--color-primary);
                }
                .hp-bd-table-wrap {
                    overflow-x: auto;
                }
                .hp-bd-table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: var(--text-sm);
                }
                .hp-bd-table th,
                .hp-bd-table td {
                    text-align: left;
                    padding: 10px 12px;
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-bd-table th {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    text-transform: uppercase;
                }
                .hp-bd-table tr.is-selected {
                    background: var(--color-primary-soft);
                }
                @media (max-width: 768px) {
                    .hp-bd-stats-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                        gap: var(--space-3);
                    }
                    .hp-bd-stats-grid > :nth-child(3) {
                        grid-column: 1 / -1;
                    }
                    .hp-bd-stat strong {
                        font-size: var(--text-lg);
                    }
                    .hp-bd-copy-row {
                        flex-direction: column;
                        align-items: stretch;
                    }
                    .hp-bd-copy-row input,
                    .hp-bd-copy-row code {
                        width: 100%;
                        min-width: 0;
                        font-size: 16px;
                    }
                    .hp-bd-copy-row code {
                        font-size: var(--text-xs);
                    }
                    .hp-bd-table thead {
                        display: none;
                    }
                    .hp-bd-table,
                    .hp-bd-table tbody,
                    .hp-bd-table tr,
                    .hp-bd-table td {
                        display: block;
                        width: 100%;
                    }
                    .hp-bd-table tr {
                        border: 1px solid var(--color-border);
                        border-radius: var(--radius);
                        padding: var(--space-3);
                        margin-bottom: var(--space-3);
                        background: var(--color-surface-elevated);
                    }
                    .hp-bd-table td {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        gap: var(--space-3);
                        padding: 6px 0;
                        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
                        text-align: right;
                    }
                    .hp-bd-table td:last-child {
                        border-bottom: none;
                        padding-top: 10px;
                    }
                    .hp-bd-table td::before {
                        content: attr(data-label);
                        font-size: var(--text-xs);
                        font-weight: 600;
                        color: var(--color-text-subtle);
                        text-align: left;
                        flex-shrink: 0;
                    }
                }
                @media (max-width: 480px) {
                    .hp-bd-stats-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }
            `}</style>
        </div>
    );
};

export default BdDashboard;
