import { useState, useEffect, useCallback } from 'react';
import {
    adminListVerifications,
    adminApproveVerification,
    adminRejectVerification,
    adminListLedger,
    adminMarkLedgerPaid,
    adminApproveCommission,
    adminRecordServicePayment,
    adminGetSettings,
    adminUpdateSettings,
    adminWaiveVerificationPayment,
    adminListBdVerifications,
    adminSetBdStatus,
    adminUpdateBdChannels,
} from '../utils/bdApi';
import { formatCommissionAmount } from '../config/bdConfig';
import { useToast } from '../context/useToast';
import Button from './Button';

function formatDomainHref(domain) {
    if (!domain) return '';
    return /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
}

function formatXHref(xAccount) {
    if (!xAccount) return '';
    if (/^https?:\/\//i.test(xAccount)) return xAccount;
    return `https://x.com/${xAccount.replace(/^@/, '')}`;
}

const AdminBdAndVerifications = ({ mode, highlightProjectId = '' }) => {
    const { showToast } = useToast();
    const [loading, setLoading] = useState(true);
    const [verifications, setVerifications] = useState([]);
    const [ledger, setLedger] = useState([]);
    const [projects, setProjects] = useState([]);
    const [bds, setBds] = useState([]);
    const [bdVerifications, setBdVerifications] = useState([]);
    const [bdLogs, setBdLogs] = useState([]);
    const [bdSearch, setBdSearch] = useState('');
    const [editingBdId, setEditingBdId] = useState(null);
    const [editingChannels, setEditingChannels] = useState({ telegram: '', x: '', discord: '', email: '' });
    const [bdFilter, setBdFilter] = useState('all');
    const [busyId, setBusyId] = useState(null);
    const [paidNotes, setPaidNotes] = useState({});
    const [rejectReasons, setRejectReasons] = useState({});

    // Service payment form state
    const [spProjectId, setSpProjectId] = useState('');
    const [spAmountUsd, setSpAmountUsd] = useState('');
    const [spDescription, setSpDescription] = useState('Featured job / platform service');
    const [spTxHash, setSpTxHash] = useState('');
    const [recordingPayment, setRecordingPayment] = useState(false);

    // Settings panel state
    const [settingsForm, setSettingsForm] = useState({
        baseFeeUsd: '19.00',
        skipFeeUsd: '7.50',
        spendThresholdUsd: '300.00',
        holdDays: '7',
        autoApproveBds: false,
    });
    const [savingSettings, setSavingSettings] = useState(false);
    const [waiveEmail, setWaiveEmail] = useState('');
    const [waivingPayment, setWaivingPayment] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            if (mode === 'verifications') {
                const res = await adminListVerifications();
                setVerifications(res.verifications || []);
            } else if (mode === 'bd_verification') {
                const res = await adminListBdVerifications();
                setBdVerifications(res.bds || []);
                setBdLogs(res.logs || []);
            } else if (mode === 'settings') {
                const res = await adminGetSettings();
                const s = res.settings || {};
                setSettingsForm({
                    baseFeeUsd: ((s.base_fee_cents ?? 1900) / 100).toFixed(2),
                    skipFeeUsd: ((s.skip_fee_cents ?? 750) / 100).toFixed(2),
                    spendThresholdUsd: ((s.spend_threshold_cents ?? 30000) / 100).toFixed(2),
                    holdDays: String(s.token_upfront_hold_days ?? 7),
                    autoApproveBds: Boolean(s.auto_approve_bds),
                });
            } else {
                const res = await adminListLedger();
                setLedger(res.ledger || []);
                setProjects(res.projects || []);
                setBds(res.bds || []);
                if (!spProjectId && res.projects?.length > 0) {
                    setSpProjectId(res.projects[0].id);
                }
            }
        } catch (err) {
            showToast(err.message || 'Failed to load admin data.', 'error');
        } finally {
            setLoading(false);
        }
    }, [mode, showToast, spProjectId]);

    useEffect(() => {
        load();
    }, [load]);

    const handleApprove = async (projectId) => {
        setBusyId(projectId);
        try {
            await adminApproveVerification(projectId);
            showToast('Verification approved and BD commissions recorded (if referred).', 'success');
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to approve verification.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const handleReject = async (projectId) => {
        const reason = (rejectReasons[projectId] || '').trim();
        setBusyId(projectId);
        try {
            await adminRejectVerification(projectId, reason);
            showToast('Verification rejected and project notified.', 'info');
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to reject verification.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const handleApproveCommission = async (ledgerId) => {
        setBusyId(ledgerId);
        try {
            await adminApproveCommission(ledgerId);
            showToast('Commission entry approved.', 'success');
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to approve commission.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const handleMarkPaid = async (ledgerId) => {
        setBusyId(ledgerId);
        try {
            await adminMarkLedgerPaid(ledgerId, paidNotes[ledgerId] || '');
            showToast('Commission marked as paid.', 'success');
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to mark paid.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const handleRecordServicePayment = async (e) => {
        e.preventDefault();
        const dollars = parseFloat(spAmountUsd);
        if (!spProjectId || !Number.isFinite(dollars) || dollars <= 0) {
            showToast('Select a project and enter a valid USD amount.', 'error');
            return;
        }
        setRecordingPayment(true);
        try {
            await adminRecordServicePayment({
                projectId: spProjectId,
                amountCents: Math.round(dollars * 100),
                description: spDescription,
                txHash: spTxHash,
            });
            showToast('Confirmed service payment recorded & BD commissions updated.', 'success');
            setSpAmountUsd('');
            setSpTxHash('');
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to record service payment.', 'error');
        } finally {
            setRecordingPayment(false);
        }
    };

    const handleSetBdStatus = async (bdUserId, status) => {
        setBusyId(bdUserId);
        try {
            await adminSetBdStatus(bdUserId, status);
            showToast(
                status === 'approved'
                    ? 'BD approved and official channels whitelisted.'
                    : 'BD revoked and all channels removed from whitelist.',
                status === 'approved' ? 'success' : 'info',
            );
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to update BD status.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const startEditingBdChannels = (bd) => {
        setEditingBdId(bd.user_id);
        setEditingChannels({
            telegram: bd.telegram_channel || '',
            x: bd.x_channel || '',
            discord: bd.discord_channel || '',
            email: bd.email_channel || '',
        });
    };

    const handleSaveBdChannels = async (bdUserId) => {
        setBusyId(bdUserId);
        try {
            await adminUpdateBdChannels(bdUserId, editingChannels);
            showToast('BD official channels updated!', 'success');
            setEditingBdId(null);
            await load();
        } catch (err) {
            showToast(err.message || 'Failed to update BD channels.', 'error');
        } finally {
            setBusyId(null);
        }
    };

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        const baseFeeCents = Math.round((parseFloat(settingsForm.baseFeeUsd) || 0) * 100);
        const skipFeeCents = Math.round((parseFloat(settingsForm.skipFeeUsd) || 0) * 100);
        const spendThresholdCents = Math.round((parseFloat(settingsForm.spendThresholdUsd) || 0) * 100);
        const holdDays = Math.max(0, Math.round(Number(settingsForm.holdDays) || 0));

        setSavingSettings(true);
        try {
            await adminUpdateSettings({
                base_fee_cents: baseFeeCents,
                skip_fee_cents: skipFeeCents,
                spend_threshold_cents: spendThresholdCents,
                token_upfront_hold_days: holdDays,
                auto_approve_bds: Boolean(settingsForm.autoApproveBds),
            });
            showToast('Platform verification & BD settings updated!', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to update settings.', 'error');
        } finally {
            setSavingSettings(false);
        }
    };

    const handleWaiveByEmail = async (e) => {
        e.preventDefault();
        const email = waiveEmail.trim();
        if (!email || !email.includes('@')) {
            showToast('Enter a valid project email address.', 'error');
            return;
        }
        setWaivingPayment(true);
        try {
            await adminWaiveVerificationPayment(email);
            showToast(`Verification payment waived for ${email}. They can now submit details without payment.`, 'success');
            setWaiveEmail('');
            await load();
        } catch (err) {
            showToast(err.message || 'Could not waive payment.', 'error');
        } finally {
            setWaivingPayment(false);
        }
    };

    if (loading) {
        return <p style={{ color: '#aaa', padding: '1rem' }}>Loading...</p>;
    }

    if (mode === 'settings') {
        return (
            <div className="admin-section" style={{ maxWidth: '560px' }}>
                <div className="section-header">
                    <h3>Verification &amp; BD Settings</h3>
                </div>
                <form
                    onSubmit={handleSaveSettings}
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '16px',
                        background: '#0d0d0d',
                        border: '1px solid #222',
                        borderRadius: '10px',
                        padding: '20px',
                    }}
                >
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', color: '#ccc', marginBottom: '6px' }}>
                            Base Verification Fee (USD)
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={settingsForm.baseFeeUsd}
                            onChange={(e) => setSettingsForm((p) => ({ ...p, baseFeeUsd: e.target.value }))}
                            style={{ width: '100%', padding: '10px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', color: '#ccc', marginBottom: '6px' }}>
                            Per-Skip Fee (USD)
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={settingsForm.skipFeeUsd}
                            onChange={(e) => setSettingsForm((p) => ({ ...p, skipFeeUsd: e.target.value }))}
                            style={{ width: '100%', padding: '10px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', color: '#ccc', marginBottom: '6px' }}>
                            BD Spend Threshold (USD)
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={settingsForm.spendThresholdUsd}
                            onChange={(e) => setSettingsForm((p) => ({ ...p, spendThresholdUsd: e.target.value }))}
                            style={{ width: '100%', padding: '10px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', color: '#ccc', marginBottom: '6px' }}>
                            Funds Approval &amp; Disbursement Window (Up to Days)
                        </label>
                        <input
                            type="number"
                            min="0"
                            value={settingsForm.holdDays}
                            onChange={(e) => setSettingsForm((p) => ({ ...p, holdDays: e.target.value }))}
                            style={{ width: '100%', padding: '10px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', color: '#ccc', cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            checked={Boolean(settingsForm.autoApproveBds)}
                            onChange={(e) => setSettingsForm((p) => ({ ...p, autoApproveBds: e.target.checked }))}
                        />
                        <span>Auto-approve new / pending BDs (off = manual admin approval)</span>
                    </label>
                    <Button type="submit" variant="primary" disabled={savingSettings}>
                        {savingSettings ? 'Saving...' : 'Save Settings'}
                    </Button>
                </form>
            </div>
        );
    }

    if (mode === 'bd_verification') {
        const q = bdSearch.trim().toLowerCase();
        const filteredBds = bdVerifications.filter((b) => {
            if (!q) return true;
            const fields = [
                b.display_name,
                b.full_name,
                b.username,
                b.referral_code,
                b.telegram_channel,
                b.x_channel,
                b.discord_channel,
                b.email_channel,
                b.verification_status,
            ];
            return fields.some((f) => String(f || '').toLowerCase().includes(q));
        });

        return (
            <div className="admin-section" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <h3>BD Verification ({filteredBds.length})</h3>
                    <input
                        type="search"
                        value={bdSearch}
                        onChange={(e) => setBdSearch(e.target.value)}
                        placeholder="Search BD name, channel, status..."
                        style={{ padding: '8px 12px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px', minWidth: '260px' }}
                    />
                </div>

                <div className="data-table-wrapper">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>BD Name</th>
                                <th>Telegram</th>
                                <th>X</th>
                                <th>Discord</th>
                                <th>Email</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredBds.length === 0 ? (
                                <tr>
                                    <td colSpan={7} style={{ textAlign: 'center', color: '#888' }}>
                                        No BDs match your search.
                                    </td>
                                </tr>
                            ) : (
                                filteredBds.map((b) => {
                                    const status = b.verification_status || 'pending';
                                    const name = b.display_name || b.full_name || b.username || b.user_id;
                                    const isBusy = busyId === b.user_id;
                                    const isEditing = editingBdId === b.user_id;
                                    return (
                                        <tr key={b.user_id}>
                                            <td>
                                                <strong>{name}</strong>
                                                {b.referral_code && (
                                                    <div style={{ fontSize: '0.75rem', color: '#888' }}>
                                                        Code: {b.referral_code}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ fontSize: '0.8rem' }}>
                                                {isEditing ? (
                                                    <input
                                                        type="text"
                                                        value={editingChannels.telegram}
                                                        onChange={(e) => setEditingChannels((p) => ({ ...p, telegram: e.target.value }))}
                                                        placeholder="@name or t.me/name"
                                                        disabled={isBusy}
                                                        style={{ width: '100%', minWidth: '130px', padding: '6px 8px', background: '#000', color: '#fff', border: '1px solid #444', borderRadius: '4px' }}
                                                    />
                                                ) : (b.telegram_channel || '—')}
                                            </td>
                                            <td style={{ fontSize: '0.8rem' }}>
                                                {isEditing ? (
                                                    <input
                                                        type="text"
                                                        value={editingChannels.x}
                                                        onChange={(e) => setEditingChannels((p) => ({ ...p, x: e.target.value }))}
                                                        placeholder="@handle or x.com/..."
                                                        disabled={isBusy}
                                                        style={{ width: '100%', minWidth: '130px', padding: '6px 8px', background: '#000', color: '#fff', border: '1px solid #444', borderRadius: '4px' }}
                                                    />
                                                ) : (b.x_channel || '—')}
                                            </td>
                                            <td style={{ fontSize: '0.8rem' }}>
                                                {isEditing ? (
                                                    <input
                                                        type="text"
                                                        value={editingChannels.discord}
                                                        onChange={(e) => setEditingChannels((p) => ({ ...p, discord: e.target.value }))}
                                                        placeholder="username"
                                                        disabled={isBusy}
                                                        style={{ width: '100%', minWidth: '120px', padding: '6px 8px', background: '#000', color: '#fff', border: '1px solid #444', borderRadius: '4px' }}
                                                    />
                                                ) : (b.discord_channel || '—')}
                                            </td>
                                            <td style={{ fontSize: '0.8rem' }}>
                                                {isEditing ? (
                                                    <input
                                                        type="text"
                                                        value={editingChannels.email}
                                                        onChange={(e) => setEditingChannels((p) => ({ ...p, email: e.target.value }))}
                                                        placeholder="bd@domain.com"
                                                        disabled={isBusy}
                                                        style={{ width: '100%', minWidth: '150px', padding: '6px 8px', background: '#000', color: '#fff', border: '1px solid #444', borderRadius: '4px' }}
                                                    />
                                                ) : (b.email_channel || '—')}
                                            </td>
                                            <td>
                                                <span className="type-tag">{status}</span>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                                    {isEditing ? (
                                                        <>
                                                            <Button
                                                                variant="primary"
                                                                size="sm"
                                                                disabled={isBusy}
                                                                onClick={() => handleSaveBdChannels(b.user_id)}
                                                            >
                                                                Save
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={isBusy}
                                                                onClick={() => setEditingBdId(null)}
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Button
                                                                variant="secondary"
                                                                size="sm"
                                                                disabled={isBusy}
                                                                onClick={() => startEditingBdChannels(b)}
                                                            >
                                                                Edit
                                                            </Button>
                                                            <Button
                                                                variant="primary"
                                                                size="sm"
                                                                disabled={isBusy || status === 'approved'}
                                                                onClick={() => handleSetBdStatus(b.user_id, 'approved')}
                                                            >
                                                                Approve
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={isBusy || status === 'revoked'}
                                                                onClick={() => handleSetBdStatus(b.user_id, 'revoked')}
                                                            >
                                                                Revoke
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="section-header" style={{ marginTop: '8px' }}>
                    <h3>Verification Audit Log ({bdLogs.length})</h3>
                </div>
                <div className="data-table-wrapper">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>When</th>
                                <th>Who</th>
                                <th>BD</th>
                                <th>Action</th>
                                <th>Status Change</th>
                            </tr>
                        </thead>
                        <tbody>
                            {bdLogs.length === 0 ? (
                                <tr>
                                    <td colSpan={5} style={{ textAlign: 'center', color: '#888' }}>
                                        No verification activity logged yet.
                                    </td>
                                </tr>
                            ) : (
                                bdLogs.map((log) => (
                                    <tr key={log.id}>
                                        <td style={{ fontSize: '0.8rem', color: '#aaa' }}>
                                            {new Date(log.created_at).toLocaleString()}
                                        </td>
                                        <td style={{ fontSize: '0.8rem' }}>{log.actor_email || log.actor_user_id || 'system'}</td>
                                        <td style={{ fontSize: '0.8rem' }}>{log.bd_name || log.bd_user_id}</td>
                                        <td><span className="type-tag">{log.action}</span></td>
                                        <td style={{ fontSize: '0.8rem', color: '#ccc' }}>
                                            {log.previous_status && log.new_status
                                                ? `${log.previous_status} → ${log.new_status}`
                                                : (log.new_status || '—')}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    if (mode === 'verifications') {
        return (
            <div className="admin-section" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ background: '#111', border: '1px solid #222', borderRadius: '10px', padding: '16px' }}>
                    <h3 style={{ marginBottom: '6px' }}>Verify / Waive Payment by Project Email</h3>
                    <p style={{ fontSize: '0.8rem', color: '#aaa', marginBottom: '12px' }}>
                        Grant payment-free verification submissions to a project account by email. The project can submit all details without being prompted for payment.
                    </p>
                    <form onSubmit={handleWaiveByEmail} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                            type="email"
                            value={waiveEmail}
                            onChange={(e) => setWaiveEmail(e.target.value)}
                            placeholder="founder@project.xyz"
                            required
                            style={{ padding: '8px 12px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px', minWidth: '260px' }}
                        />
                        <Button type="submit" variant="primary" size="sm" disabled={waivingPayment}>
                            {waivingPayment ? 'Applying...' : 'Allow Submission Without Payment'}
                        </Button>
                    </form>
                </div>

                <div className="section-header">
                    <h3>Verification Queue ({verifications.length})</h3>
                </div>
                <div className="data-table-wrapper">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Project</th>
                                <th>Status</th>
                                <th>Checks (Clickable)</th>
                                <th>Payment</th>
                                <th>Referring BD</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {verifications.map((v) => {
                                const isHighlighted = highlightProjectId && highlightProjectId === v.project_id;
                                return (
                                    <tr
                                        key={v.id}
                                        style={isHighlighted ? { outline: '2px solid #ED5000', background: 'rgba(237,80,0,0.08)' } : undefined}
                                    >
                                        <td>
                                            <strong>{v.project?.full_name || v.project?.username || v.project_id}</strong>
                                        </td>
                                        <td><span className="type-tag">{v.status}</span></td>
                                        <td style={{ fontSize: '0.75rem', color: '#ccc' }}>
                                            <div>
                                                Domain:{' '}
                                                {v.domain ? (
                                                    <a href={formatDomainHref(v.domain)} target="_blank" rel="noreferrer" style={{ color: '#ED5000', textDecoration: 'underline' }}>
                                                        {v.domain}
                                                    </a>
                                                ) : (v.domain_skipped ? 'Skipped' : '—')}
                                            </div>
                                            <div>
                                                X:{' '}
                                                {v.x_account ? (
                                                    <a href={formatXHref(v.x_account)} target="_blank" rel="noreferrer" style={{ color: '#ED5000', textDecoration: 'underline' }}>
                                                        {v.x_account}
                                                    </a>
                                                ) : (v.x_skipped ? 'Skipped' : '—')}
                                            </div>
                                            <div>
                                                LinkedIn:{' '}
                                                {v.founder_linkedin ? (
                                                    <a href={v.founder_linkedin} target="_blank" rel="noreferrer" style={{ color: '#ED5000', textDecoration: 'underline' }}>
                                                        Profile
                                                    </a>
                                                ) : (v.founder_skipped ? 'Skipped' : '—')}
                                            </div>
                                            <div>
                                                Contract:{' '}
                                                {v.token_contract ? (
                                                    /^0x[a-fA-F0-9]{40}$/.test(v.token_contract) ? (
                                                        <a href={`https://bscscan.com/address/${v.token_contract}`} target="_blank" rel="noreferrer" style={{ color: '#ED5000', textDecoration: 'underline' }}>
                                                            {v.token_contract.slice(0, 10)}...{v.token_contract.slice(-6)}
                                                        </a>
                                                    ) : (
                                                        <code>{v.token_contract}</code>
                                                    )
                                                ) : (v.contract_skipped ? 'Skipped' : '—')}
                                            </div>
                                        </td>
                                        <td style={{ fontSize: '0.75rem', color: '#ccc' }}>
                                            {v.payment_waived ? (
                                                <span style={{ color: '#22c55e', fontWeight: 600 }}>
                                                    Payment Waived (Admin)
                                                </span>
                                            ) : v.payment_tx_hash ? (
                                                <>
                                                    <div>{v.payment_amount_token} {v.payment_token}</div>
                                                    <a
                                                        href={`https://bscscan.com/tx/${v.payment_tx_hash}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        style={{ color: '#ED5000', textDecoration: 'underline', wordBreak: 'break-all' }}
                                                    >
                                                        {v.payment_tx_hash.slice(0, 14)}...
                                                    </a>
                                                </>
                                            ) : (
                                                `$${((v.total_fee_cents || 0) / 100).toFixed(2)} (unpaid)`
                                            )}
                                        </td>
                                        <td style={{ fontSize: '0.75rem' }}>
                                            {v.referring_bd ? (
                                                <span>@{v.referring_bd.username} ({v.referring_bd.bd_referral_code})</span>
                                            ) : '—'}
                                        </td>
                                        <td>
                                            {['paid', 'pending_review'].includes(v.status) ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '170px' }}>
                                                    <input
                                                        type="text"
                                                        placeholder="Rejection reason (if rejecting)"
                                                        value={rejectReasons[v.project_id] || ''}
                                                        onChange={(e) => setRejectReasons((prev) => ({ ...prev, [v.project_id]: e.target.value }))}
                                                        style={{ padding: '5px 8px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '4px', fontSize: '0.75rem' }}
                                                    />
                                                    <div style={{ display: 'flex', gap: '6px' }}>
                                                        <Button
                                                            variant="primary"
                                                            size="sm"
                                                            disabled={busyId === v.project_id}
                                                            onClick={() => handleApprove(v.project_id)}
                                                        >
                                                            Approve
                                                        </Button>
                                                        <Button
                                                            variant="danger"
                                                            size="sm"
                                                            disabled={busyId === v.project_id}
                                                            onClick={() => handleReject(v.project_id)}
                                                        >
                                                            Reject
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : v.status === 'rejected' && v.rejection_reason ? (
                                                <span style={{ color: '#ef4444', fontSize: '0.75rem' }}>Reason: {v.rejection_reason}</span>
                                            ) : (
                                                <span style={{ color: '#888', fontSize: '0.75rem' }}>—</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    const filteredLedger = bdFilter === 'all'
        ? ledger
        : ledger.filter((row) => row.bd_id === bdFilter);

    return (
        <div className="admin-section" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Record Confirmed Platform Service Spend */}
            <div style={{ background: '#111', border: '1px solid #222', borderRadius: '10px', padding: '16px' }}>
                <h3 style={{ marginBottom: '12px' }}>Record Confirmed Platform Service Payment</h3>
                <form onSubmit={handleRecordServicePayment} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: '#aaa', marginBottom: '4px' }}>Project</label>
                        <select
                            value={spProjectId}
                            onChange={(e) => setSpProjectId(e.target.value)}
                            style={{ padding: '8px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        >
                            {projects.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.full_name || p.username} (Spend: ${((p.cumulative_service_spend_cents || 0) / 100).toFixed(2)})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: '#aaa', marginBottom: '4px' }}>Amount (USD)</label>
                        <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={spAmountUsd}
                            onChange={(e) => setSpAmountUsd(e.target.value)}
                            placeholder="300.00"
                            style={{ padding: '8px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px', width: '120px' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: '#aaa', marginBottom: '4px' }}>Description</label>
                        <input
                            type="text"
                            value={spDescription}
                            onChange={(e) => setSpDescription(e.target.value)}
                            style={{ padding: '8px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: '#aaa', marginBottom: '4px' }}>Tx Hash (optional)</label>
                        <input
                            type="text"
                            value={spTxHash}
                            onChange={(e) => setSpTxHash(e.target.value)}
                            placeholder="0x..."
                            style={{ padding: '8px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px' }}
                        />
                    </div>
                    <Button type="submit" variant="primary" size="sm" disabled={recordingPayment}>
                        {recordingPayment ? 'Recording...' : 'Record Confirmed Payment'}
                    </Button>
                </form>
            </div>

            {/* Commission Queue */}
            <div>
                <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <h3>Commission Queue ({filteredLedger.length})</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <label style={{ fontSize: '0.8rem', color: '#aaa' }}>Filter by BD:</label>
                        <select
                            value={bdFilter}
                            onChange={(e) => setBdFilter(e.target.value)}
                            style={{ padding: '6px 10px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '6px', fontSize: '0.8rem' }}
                        >
                            <option value="all">All BDs</option>
                            {bds.map((b) => (
                                <option key={b.id} value={b.id}>
                                    @{b.username} ({b.bd_referral_code})
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="data-table-wrapper">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>BD</th>
                                <th>BD Wallet</th>
                                <th>Project</th>
                                <th>Type</th>
                                <th>Amount</th>
                                <th>Status</th>
                                <th>Approval &amp; Disbursement (up to 7 days)</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredLedger.map((row) => (
                                <tr key={row.id}>
                                    <td>
                                        <strong>@{row.bd?.username || 'bd'}</strong>
                                        <div style={{ fontSize: '0.75rem', color: '#aaa' }}>{row.bd?.bd_referral_code}</div>
                                    </td>
                                    <td style={{ fontSize: '0.75rem' }}>
                                        <code>{row.bd?.bd_wallet_address || 'Not set'}</code>
                                    </td>
                                    <td>{row.project?.full_name || row.project?.username || row.project_id}</td>
                                    <td>{row.type}</td>
                                    <td><strong>{formatCommissionAmount(row.amount, row.currency)}</strong></td>
                                    <td><span className="type-tag">{row.status}</span></td>
                                    <td style={{ fontSize: '0.75rem' }}>
                                        {row.hold_until ? `Up to ${new Date(row.hold_until).toLocaleDateString()}` : '—'}
                                    </td>
                                    <td>
                                        {row.status === 'paid' ? (
                                            <div style={{ fontSize: '0.75rem', color: '#22c55e' }}>
                                                Paid {row.paid_at ? new Date(row.paid_at).toLocaleDateString() : ''}
                                                {row.paid_note && <div style={{ color: '#ccc' }}>{row.paid_note}</div>}
                                            </div>
                                        ) : (
                                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                {row.status === 'pending' && (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={busyId === row.id}
                                                        onClick={() => handleApproveCommission(row.id)}
                                                    >
                                                        Approve
                                                    </Button>
                                                )}
                                                <input
                                                    type="text"
                                                    placeholder="Tx hash / note"
                                                    value={paidNotes[row.id] || ''}
                                                    onChange={(e) => setPaidNotes((prev) => ({ ...prev, [row.id]: e.target.value }))}
                                                    style={{ padding: '6px', background: '#000', color: '#fff', border: '1px solid #333', borderRadius: '4px', fontSize: '0.75rem', width: '130px' }}
                                                />
                                                <Button
                                                    variant="primary"
                                                    size="sm"
                                                    disabled={busyId === row.id}
                                                    onClick={() => handleMarkPaid(row.id)}
                                                >
                                                    Mark Paid
                                                </Button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default AdminBdAndVerifications;
