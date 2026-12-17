import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { useConfirm } from '../../components/useConfirm';
import { supabase, supabaseUrl, supabaseAnonKey } from '../../supabaseClient';
import { useAccount, useSignMessage } from 'wagmi';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import Button from '../../components/Button';
import Card from '../../components/Card';
import Badge from '../../components/Badge';
import Tabs from '../../components/Tabs';
import Input from '../../components/Input';
import {
    FaUser,
    FaBell,
    FaShieldAlt,
    FaLock,
    FaWallet,
    FaEnvelope,
    FaSpinner,
    FaTrash,
    FaFileAlt,
    FaExclamationTriangle,
    FaUserCheck,
    FaUserTimes,
    FaSignOutAlt,
    FaExternalLinkAlt,
} from 'react-icons/fa';

const Settings = () => {
    const { user, requestWalletNonce, signOut } = useAuth();
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const navigate = useNavigate();

    const role = user?.user_metadata?.role === 'project' ? 'project' : 'talent';
    const isProject = role === 'project';

    const [activeTab, setActiveTab] = useState('account'); // 'account' | 'notifications' | 'privacy' | 'security'
    const [saving, setSaving] = useState(false);

    // Account: Email & Wallet
    const [emailInput, setEmailInput] = useState('');
    const [userWallets, setUserWallets] = useState([]);
    const [isLinkingWallet, setIsLinkingWallet] = useState(false);
    const [linkingLoading, setLinkingLoading] = useState(false);
    const [pendingConnections, setPendingConnections] = useState([]);

    // Notifications
    const [notifPrefs, setNotifPrefs] = useState({
        email_messages: true,
        email_applications: true,
        in_app_sounds: true,
    });

    // Privacy
    const [deleteConfirmText, setDeleteConfirmText] = useState('');

    // Security: Password
    const [passwordForm, setPasswordForm] = useState({
        password: '',
        confirmPassword: '',
    });

    // Web3 Hooks
    const { address, isConnected } = useAccount();
    const { signMessageAsync } = useSignMessage();
    const { openConnectModal } = useConnectModal();

    const fetchWallets = useCallback(async () => {
        if (!user?.id || !supabase) return;
        const { data } = await supabase.from('wallets').select('*').eq('user_id', user.id);
        if (data) setUserWallets(data);
    }, [user?.id]);

    const fetchPendingConnections = useCallback(async () => {
        if (!user?.id || !supabase || isProject) return;
        try {
            const { data: followsData, error: followsError } = await supabase
                .from('follows')
                .select('id, follower_id')
                .eq('following_id', user.id)
                .eq('status', 'pending');

            if (followsError) throw followsError;
            if (!followsData || followsData.length === 0) {
                setPendingConnections([]);
                return;
            }

            const followerIds = followsData.map((f) => f.follower_id);
            const { data: profilesData } = await supabase
                .from('profiles')
                .select('id, username, avatar_url, full_name')
                .in('id', followerIds);

            const profilesMap = (profilesData || []).reduce((acc, p) => ({ ...acc, [p.id]: p }), {});
            setPendingConnections(
                followsData.map((f) => ({ ...f, profiles: profilesMap[f.follower_id] || null })),
            );
        } catch (err) {
            console.error('Error fetching pending connections:', err);
        }
    }, [user?.id, isProject]);

    useEffect(() => {
        if (!user) return;
        setEmailInput(user.email?.endsWith('@wallet.local') ? '' : user.email || '');
        if (user.user_metadata?.notification_prefs) {
            setNotifPrefs((prev) => ({ ...prev, ...user.user_metadata.notification_prefs }));
        }
        fetchWallets();
        fetchPendingConnections();
    }, [user, fetchWallets, fetchPendingConnections]);

    const removeWallet = useCallback(async (walletId, silent = false) => {
        if (!silent) {
            const ok = await confirm('Remove this linked wallet from your account?', {
                title: 'Remove Wallet',
                confirmText: 'Remove',
                variant: 'error',
            });
            if (!ok) return;
        }

        if (!silent) setSaving(true);
        try {
            const { error } = await supabase.from('wallets').delete().eq('id', walletId);
            if (error) throw error;
            await fetchWallets();
            if (!silent) showToast('Wallet removed.', 'success');
        } catch (err) {
            if (!silent) showToast('Error removing wallet: ' + err.message, 'error');
            throw err;
        } finally {
            if (!silent) setSaving(false);
        }
    }, [confirm, fetchWallets, showToast]);

    const handleLinkWallet = useCallback(async () => {
        if (!address || !user) return;

        if (userWallets.length > 0) {
            const currentWallet = userWallets[0].wallet_address;
            if (currentWallet.toLowerCase() === address.toLowerCase()) {
                showToast('This wallet is already linked to your account.', 'info');
                setIsLinkingWallet(false);
                return;
            }

            const ok = await confirm(
                `Replace your linked wallet (${currentWallet.slice(0, 6)}...) with ${address.slice(0, 6)}...?`,
                { title: 'Replace Wallet', confirmText: 'Replace' },
            );
            if (!ok) {
                setIsLinkingWallet(false);
                return;
            }

            setLinkingLoading(true);
            try {
                for (const w of userWallets) {
                    await removeWallet(w.id, true);
                }
            } catch {
                setLinkingLoading(false);
                setIsLinkingWallet(false);
                return;
            }
        }

        try {
            setLinkingLoading(true);
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No active session found. Please log in again.');

            const { nonce, issued_at: issuedAt } = await requestWalletNonce(address);
            const domain = window.location.host;
            const message = `Sign in to Hiring Plug with your wallet\n\nDomain: ${domain}\nAddress: ${address}\nStatement: I am linking this wallet to my Hiring Plug account.\n\nNonce: ${nonce}\nIssued At: ${issuedAt}`;
            const signature = await signMessageAsync({ message });

            const response = await fetch(`${supabaseUrl}/functions/v1/wallet-login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${supabaseAnonKey}`,
                    'apikey': supabaseAnonKey,
                },
                body: JSON.stringify({
                    address,
                    signature,
                    message,
                    siwe: true,
                    user_token: session.access_token,
                }),
            });

            const responseData = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(responseData.message || responseData.error || `Server returned ${response.status}`);
            }

            showToast(responseData.message || 'Wallet linked successfully!', 'success');
            await fetchWallets();
        } catch (err) {
            showToast(err.message || 'Failed to link wallet.', 'error');
        } finally {
            setLinkingLoading(false);
            setIsLinkingWallet(false);
        }
    }, [address, user, userWallets, confirm, removeWallet, requestWalletNonce, signMessageAsync, fetchWallets, showToast]);

    useEffect(() => {
        if (isLinkingWallet && isConnected && address) {
            handleLinkWallet();
        }
    }, [isLinkingWallet, isConnected, address, handleLinkWallet]);

    const startWalletLink = () => {
        if (linkingLoading) return;
        setIsLinkingWallet(true);
        if (!isConnected) {
            openConnectModal?.();
        }
    };

    const getWalletButtonText = () => {
        if (linkingLoading) return 'Linking...';
        if (!isConnected) return 'Connect & Link';
        const isLinked = userWallets.some((w) => w.wallet_address.toLowerCase() === address.toLowerCase());
        if (isLinked) return 'Connected';
        if (userWallets.length > 0) return 'Replace Wallet';
        return 'Link Wallet';
    };

    const handleUpdateEmail = async (e) => {
        e.preventDefault();
        const trimmed = emailInput.trim().toLowerCase();
        if (!trimmed) {
            showToast('Please enter a valid email address.', 'error');
            return;
        }
        if (trimmed === user?.email?.toLowerCase()) {
            showToast('That is already your current email.', 'info');
            return;
        }

        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser(
                { email: trimmed },
                { emailRedirectTo: window.location.origin + '/app/settings' },
            );
            if (error) throw error;
            showToast('Confirmation sent to your new email address.', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to update email.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleSaveNotifications = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser({
                data: { notification_prefs: notifPrefs },
            });
            if (error) throw error;
            showToast('Notification preferences saved.', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to save preferences.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteCv = async () => {
        const ok = await confirm(
            'This will remove your parsed CV experience and education data from your profile. You can re-upload a CV anytime.',
            { title: 'Delete CV Data', confirmText: 'Delete CV Data', variant: 'error' },
        );
        if (!ok) return;

        setSaving(true);
        try {
            const { data: profileRow } = await supabase
                .from('profiles')
                .select('custom_metrics')
                .eq('id', user.id)
                .maybeSingle();

            const nextMetrics = { ...(profileRow?.custom_metrics || {}) };
            delete nextMetrics.education;

            const { error } = await supabase
                .from('profiles')
                .update({
                    experience: [],
                    custom_metrics: nextMetrics,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', user.id);

            if (error) throw error;
            showToast('CV data cleared from your profile.', 'success');
        } catch (err) {
            showToast(err.message || 'Could not clear CV data.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
            showToast('Type DELETE to confirm account deletion.', 'error');
            return;
        }

        const ok = await confirm(
            'This will remove your profile and linked wallets and sign you out. This action cannot be undone.',
            { title: 'Confirm Account Deletion', confirmText: 'Delete Account', variant: 'error' },
        );
        if (!ok) return;

        setSaving(true);
        try {
            await supabase.from('wallets').delete().eq('user_id', user.id);
            await supabase.from('profiles').delete().eq('id', user.id);
            localStorage.removeItem(`hp_onboarding_${user.id}`);
            localStorage.removeItem(`hp_saved_jobs_${user.id}`);
            await signOut();
            showToast('Your profile data has been deleted and you have been signed out.', 'info');
            navigate('/');
        } catch (err) {
            showToast(err.message || 'Could not delete account data.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleUpdatePassword = async (e) => {
        e.preventDefault();
        if (passwordForm.password.length < 8) {
            showToast('Password must be at least 8 characters.', 'error');
            return;
        }
        if (passwordForm.password !== passwordForm.confirmPassword) {
            showToast('Passwords do not match.', 'error');
            return;
        }

        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser({ password: passwordForm.password });
            if (error) throw error;
            setPasswordForm({ password: '', confirmPassword: '' });
            showToast('Password updated successfully.', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to update password.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleApproveConnection = async (followId, followerId) => {
        try {
            const { error } = await supabase.from('follows').update({ status: 'connected' }).eq('id', followId);
            if (error) throw error;
            const myName = user?.user_metadata?.username || 'A member';
            await supabase.from('notifications').insert([{
                user_id: followerId,
                type: 'system',
                content: `${myName} approved your connection request!`,
                link: `/u/${myName}`,
            }]);
            setPendingConnections((prev) => prev.filter((c) => c.id !== followId));
            showToast('Connection approved!', 'success');
        } catch {
            showToast('Could not approve connection.', 'error');
        }
    };

    const handleDeclineConnection = async (followId) => {
        try {
            const { error } = await supabase.from('follows').delete().eq('id', followId);
            if (error) throw error;
            setPendingConnections((prev) => prev.filter((c) => c.id !== followId));
            showToast('Connection declined.', 'info');
        } catch {
            showToast('Could not decline connection.', 'error');
        }
    };

    return (
        <div className="hp-settings-page">
            <header className="hp-settings-header">
                <div>
                    <h1>Settings</h1>
                    <p>Manage your account, notification preferences, privacy controls, and security.</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/app/profile')}>
                    <FaExternalLinkAlt size={11} /> Edit Public Profile
                </Button>
            </header>

            <div className="hp-settings-tabs">
                <Tabs
                    activeTab={activeTab}
                    onChange={setActiveTab}
                    tabs={[
                        { id: 'account', label: 'Account', icon: <FaUser size={12} /> },
                        { id: 'notifications', label: 'Notifications', icon: <FaBell size={12} /> },
                        { id: 'privacy', label: 'Privacy', icon: <FaShieldAlt size={12} /> },
                        { id: 'security', label: 'Security', icon: <FaLock size={12} /> },
                    ]}
                />
            </div>

            {/* ACCOUNT TAB */}
            {activeTab === 'account' && (
                <div className="hp-settings-stack">
                    <Card
                        title="Email Address"
                        subtitle={
                            user?.email?.endsWith('@wallet.local')
                                ? 'Add a real email to enable 6-digit email login and account recovery.'
                                : 'Used for 6-digit login codes and notifications.'
                        }
                        interactive={false}
                    >
                        <form onSubmit={handleUpdateEmail} className="hp-settings-form">
                            <Input
                                label="Email"
                                type="email"
                                icon={<FaEnvelope />}
                                value={emailInput}
                                onChange={(e) => setEmailInput(e.target.value)}
                                placeholder="you@example.com"
                            />
                            <div className="hp-form-footer">
                                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                                    {saving ? 'Updating...' : 'Save Email'}
                                </Button>
                            </div>
                        </form>
                    </Card>

                    <Card
                        title="Wallet Address"
                        subtitle="Link an EVM wallet for one-click Web3 sign-in."
                        interactive={false}
                        action={
                            <Button variant="secondary" size="sm" onClick={startWalletLink} disabled={linkingLoading}>
                                {linkingLoading ? <FaSpinner className="spin" /> : <FaWallet />}
                                {getWalletButtonText()}
                            </Button>
                        }
                    >
                        {userWallets.length === 0 ? (
                            <p className="hp-muted">No wallet linked yet.</p>
                        ) : (
                            <div className="hp-wallet-list">
                                {userWallets.map((w) => (
                                    <div key={w.id} className="hp-wallet-row">
                                        <div className="hp-wallet-addr">
                                            <FaWallet color="var(--color-primary)" />
                                            <code>{w.wallet_address}</code>
                                            <Badge variant="success">Linked</Badge>
                                        </div>
                                        <Button variant="danger" size="sm" onClick={() => removeWallet(w.id)}>
                                            <FaTrash size={11} /> Remove
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    {!isProject && pendingConnections.length > 0 && (
                        <Card
                            title="Pending Connection Requests"
                            interactive={false}
                            action={<Badge variant="orange">{pendingConnections.length}</Badge>}
                        >
                            <div className="hp-wallet-list">
                                {pendingConnections.map((conn) => (
                                    <div key={conn.id} className="hp-wallet-row">
                                        <div className="hp-wallet-addr">
                                            <FaUser />
                                            <span>{conn.profiles?.username || 'Member'}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <Button variant="primary" size="sm" onClick={() => handleApproveConnection(conn.id, conn.follower_id)}>
                                                <FaUserCheck /> Approve
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={() => handleDeclineConnection(conn.id)}>
                                                <FaUserTimes /> Decline
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}
                </div>
            )}

            {/* NOTIFICATIONS TAB */}
            {activeTab === 'notifications' && (
                <Card
                    title="Notification Preferences"
                    subtitle="Choose how Hiring Plug keeps you updated."
                    interactive={false}
                >
                    <form onSubmit={handleSaveNotifications} className="hp-settings-stack">
                        <label className="hp-toggle-row">
                            <div>
                                <strong>Direct Message Emails</strong>
                                <span>Receive an email when someone sends you a new message.</span>
                            </div>
                            <input
                                type="checkbox"
                                checked={notifPrefs.email_messages}
                                onChange={(e) => setNotifPrefs({ ...notifPrefs, email_messages: e.target.checked })}
                            />
                        </label>

                        <label className="hp-toggle-row">
                            <div>
                                <strong>Application Updates</strong>
                                <span>Get notified about new applicants or application status changes.</span>
                            </div>
                            <input
                                type="checkbox"
                                checked={notifPrefs.email_applications}
                                onChange={(e) => setNotifPrefs({ ...notifPrefs, email_applications: e.target.checked })}
                            />
                        </label>

                        <label className="hp-toggle-row">
                            <div>
                                <strong>In-App Sound Alerts</strong>
                                <span>Play a subtle chime when new notifications arrive.</span>
                            </div>
                            <input
                                type="checkbox"
                                checked={notifPrefs.in_app_sounds}
                                onChange={(e) => setNotifPrefs({ ...notifPrefs, in_app_sounds: e.target.checked })}
                            />
                        </label>

                        <div className="hp-form-footer">
                            <Button type="submit" variant="primary" size="sm" disabled={saving}>
                                {saving ? 'Saving...' : 'Save Preferences'}
                            </Button>
                        </div>
                    </form>
                </Card>
            )}

            {/* PRIVACY TAB */}
            {activeTab === 'privacy' && (
                <div className="hp-settings-stack">
                    {!isProject && (
                        <Card
                            title="CV & Resume Data"
                            subtitle="Remove parsed work experience and education imported from your CV."
                            interactive={false}
                        >
                            <div className="hp-privacy-row">
                                <div className="hp-privacy-copy">
                                    <FaFileAlt className="hp-privacy-ic" />
                                    <span>Clears your imported experience and education entries from your profile.</span>
                                </div>
                                <Button variant="outline" size="sm" onClick={handleDeleteCv} disabled={saving}>
                                    <FaTrash size={11} /> Delete CV
                                </Button>
                            </div>
                        </Card>
                    )}

                    <Card
                        title="Delete Account"
                        subtitle="Permanently remove your profile data and sign out."
                        interactive={false}
                        style={{ borderColor: 'var(--color-danger)' }}
                    >
                        <div className="hp-danger-box">
                            <div className="hp-danger-warn">
                                <FaExclamationTriangle />
                                <span>Type <strong>DELETE</strong> below to confirm removing your profile and linked wallets.</span>
                            </div>
                            <div className="hp-danger-actions">
                                <Input
                                    value={deleteConfirmText}
                                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                                    placeholder="Type DELETE"
                                />
                                <Button
                                    variant="danger"
                                    size="md"
                                    disabled={saving || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                                    onClick={handleDeleteAccount}
                                >
                                    <FaTrash size={12} /> Delete Account
                                </Button>
                            </div>
                        </div>
                    </Card>
                </div>
            )}

            {/* SECURITY TAB */}
            {activeTab === 'security' && (
                <div className="hp-settings-stack">
                    <Card
                        title="Password"
                        subtitle="Set or update your account password (minimum 8 characters)."
                        interactive={false}
                    >
                        <form onSubmit={handleUpdatePassword} className="hp-settings-form">
                            <div className="hp-security-grid">
                                <Input
                                    label="New Password"
                                    type="password"
                                    icon={<FaLock />}
                                    value={passwordForm.password}
                                    onChange={(e) => setPasswordForm({ ...passwordForm, password: e.target.value })}
                                    placeholder="••••••••"
                                />
                                <Input
                                    label="Confirm Password"
                                    type="password"
                                    icon={<FaLock />}
                                    value={passwordForm.confirmPassword}
                                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                                    placeholder="••••••••"
                                />
                            </div>
                            <div className="hp-form-footer">
                                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                                    {saving ? 'Updating...' : 'Update Password'}
                                </Button>
                            </div>
                        </form>
                    </Card>

                    <Card
                        title="Active Session"
                        subtitle="Review your current authentication session."
                        interactive={false}
                        action={
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                    await signOut();
                                    navigate('/');
                                }}
                            >
                                <FaSignOutAlt /> Sign Out
                            </Button>
                        }
                    >
                        <div className="hp-session-info">
                            <div><span>Signed in as:</span> <strong>{user?.email || 'Wallet user'}</strong></div>
                            <div><span>Role:</span> <Badge variant="orange">{role}</Badge></div>
                        </div>
                    </Card>
                </div>
            )}

            <style>{`
                .hp-settings-page {
                    max-width: 920px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                    padding-bottom: var(--space-8);
                }
                .hp-settings-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-settings-header h1 {
                    margin: 0;
                    font-size: var(--text-2xl);
                    color: var(--color-text);
                }
                .hp-settings-header p {
                    margin: var(--space-1) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-settings-tabs {
                    display: flex;
                }
                .hp-settings-stack {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-settings-form {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-form-footer {
                    display: flex;
                    justify-content: flex-end;
                }
                .hp-muted {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-subtle);
                }

                .hp-wallet-list {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-wallet-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-wallet-addr {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                    min-width: 0;
                }
                .hp-wallet-addr code {
                    font-size: var(--text-xs);
                    color: var(--color-text);
                    word-break: break-all;
                }

                .hp-toggle-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    padding: var(--space-3) var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    cursor: pointer;
                }
                .hp-toggle-row > div {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }
                .hp-toggle-row strong {
                    font-size: var(--text-sm);
                    color: var(--color-text);
                }
                .hp-toggle-row span {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-toggle-row input[type="checkbox"] {
                    width: 18px;
                    height: 18px;
                    accent-color: var(--color-primary);
                    flex-shrink: 0;
                }

                .hp-privacy-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-privacy-copy {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-privacy-ic { color: var(--color-primary); flex-shrink: 0; }

                .hp-danger-box {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-danger-warn {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    color: var(--color-danger);
                    font-size: var(--text-sm);
                }
                .hp-danger-actions {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-danger-actions > div { flex: 1; min-width: 200px; }

                .hp-security-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-session-info {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-session-info strong { color: var(--color-text); }

                @media (max-width: 640px) {
                    .hp-security-grid { grid-template-columns: 1fr; }
                }
            `}</style>
        </div>
    );
};

export default Settings;
