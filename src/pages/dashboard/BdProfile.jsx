import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { supabase } from '../../supabaseClient';
import { fetchBdDashboard, updateBdWallet, updateBdChannels } from '../../utils/bdApi';
import { normalizeBdChannels } from '../../utils/bdChannels';
import Card from '../../components/Card';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import Skeleton from '../../components/Skeleton';
import {
    FaCamera,
    FaCopy,
    FaDiscord,
    FaEnvelope,
    FaGlobe,
    FaLinkedin,
    FaMapMarkerAlt,
    FaSpinner,
    FaTelegram,
    FaTwitter,
    FaUserTie,
    FaWallet,
} from 'react-icons/fa';

const BdProfile = () => {
    const { user } = useAuth();
    const { showToast } = useToast();

    const [loading, setLoading] = useState(true);
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingChannels, setSavingChannels] = useState(false);
    const [savingWallet, setSavingWallet] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [channelsError, setChannelsError] = useState('');
    const [verificationStatus, setVerificationStatus] = useState('pending');
    const [officialChannels, setOfficialChannels] = useState({
        telegram: '',
        x: '',
        discord: '',
        email: '',
    });

    const [bdInfo, setBdInfo] = useState({
        username: '',
        full_name: '',
        location: '',
        bio: '',
        avatar_url: '',
        bd_referral_code: '',
        bd_wallet_address: '',
        social_links: { twitter: '', linkedin: '', telegram: '' },
    });
    const [walletInput, setWalletInput] = useState('');

    const loadProfile = useCallback(async () => {
        if (!user?.id || !supabase) return;
        try {
            const [{ data: prof }, bdRes] = await Promise.all([
                supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
                fetchBdDashboard(),
            ]);

            const code = bdRes?.profile?.bd_referral_code || prof?.bd_referral_code || '';
            const wallet = bdRes?.profile?.bd_wallet_address || prof?.bd_wallet_address || '';
            const bdProf = bdRes?.bd_profile || {};

            setVerificationStatus(bdProf?.verification_status || 'pending');
            setOfficialChannels({
                telegram: bdProf?.telegram_channel || '',
                x: bdProf?.x_channel || '',
                discord: bdProf?.discord_channel || '',
                email: bdProf?.email_channel || '',
            });

            setBdInfo({
                username: prof?.username || user.user_metadata?.username || '',
                full_name: prof?.full_name || user.user_metadata?.full_name || '',
                location: prof?.location || '',
                bio: prof?.bio || '',
                avatar_url: prof?.avatar_url || '',
                bd_referral_code: code,
                bd_wallet_address: wallet,
                social_links: {
                    twitter: prof?.social_links?.twitter || '',
                    linkedin: prof?.social_links?.linkedin || '',
                    telegram: prof?.social_links?.telegram || '',
                },
            });
            setWalletInput(wallet);
        } catch (err) {
            showToast(err.message || 'Could not load BD profile.', 'error');
        } finally {
            setLoading(false);
        }
    }, [user, showToast]);

    useEffect(() => {
        loadProfile();
    }, [loadProfile]);

    const handleAvatarUpload = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !user?.id || !supabase) return;
        try {
            setUploadingAvatar(true);
            const ext = file.name.split('.').pop();
            const filePath = `${user.id}/${Date.now()}.${ext}`;
            const { error: upErr } = await supabase.storage.from('avatars').upload(filePath, file);
            if (upErr) throw upErr;
            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
            await supabase.from('profiles').update({ avatar_url: publicUrl, updated_at: new Date().toISOString() }).eq('id', user.id);
            setBdInfo((prev) => ({ ...prev, avatar_url: publicUrl }));
            showToast('Avatar updated!', 'success');
        } catch (err) {
            showToast(err.message || 'Avatar upload failed.', 'error');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSaveDetails = async (e) => {
        e.preventDefault();
        if (!user?.id || !supabase) return;
        setSavingProfile(true);
        try {
            const { error } = await supabase
                .from('profiles')
                .update({
                    full_name: bdInfo.full_name.trim(),
                    location: bdInfo.location.trim(),
                    bio: bdInfo.bio.trim(),
                    social_links: bdInfo.social_links,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', user.id);
            if (error) throw error;
            await supabase.auth.updateUser({ data: { full_name: bdInfo.full_name.trim() } });
            showToast('BD profile updated!', 'success');
        } catch (err) {
            showToast(err.message || 'Could not update profile.', 'error');
        } finally {
            setSavingProfile(false);
        }
    };

    const handleSaveChannels = async (e) => {
        e.preventDefault();
        setChannelsError('');
        const normalized = normalizeBdChannels(officialChannels);

        if (normalized.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
            const msg = 'Please enter a valid email address.';
            setChannelsError(msg);
            showToast(msg, 'error');
            return;
        }

        setSavingChannels(true);
        try {
            const res = await updateBdChannels(normalized);
            const saved = res?.bd_profile || {};
            setOfficialChannels({
                telegram: saved.telegram_channel ?? normalized.telegram ?? '',
                x: saved.x_channel ?? normalized.x ?? '',
                discord: saved.discord_channel ?? normalized.discord ?? '',
                email: saved.email_channel ?? normalized.email ?? '',
            });
            if (saved.verification_status) {
                setVerificationStatus(saved.verification_status);
            }
            showToast('Official channels saved!', 'success');
        } catch (err) {
            const msg = err.message || 'Could not save official channels.';
            setChannelsError(msg);
            showToast(msg, 'error');
        } finally {
            setSavingChannels(false);
        }
    };

    const handleSaveWallet = async (e) => {
        e.preventDefault();
        setSavingWallet(true);
        try {
            const res = await updateBdWallet(walletInput.trim());
            const nextWallet = res?.profile?.bd_wallet_address || '';
            setBdInfo((prev) => ({ ...prev, bd_wallet_address: nextWallet }));
            setWalletInput(nextWallet);
            showToast('Payout wallet updated!', 'success');
        } catch (err) {
            showToast(err.message || 'Could not save wallet address.', 'error');
        } finally {
            setSavingWallet(false);
        }
    };

    const handleCopyCode = async () => {
        if (!bdInfo.bd_referral_code) return;
        try {
            await navigator.clipboard.writeText(bdInfo.bd_referral_code);
            showToast('Referral code copied!', 'success');
        } catch {
            showToast('Could not copy code.', 'error');
        }
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <Skeleton height="140px" />
                <Skeleton height="260px" />
            </div>
        );
    }

    const displayName = bdInfo.full_name || bdInfo.username || 'BD Partner';

    return (
        <div className="hp-bd-profile">
            <Card interactive={false}>
                <div className="hp-bd-prof-head">
                    <label className="hp-bd-avatar" title="Change avatar">
                        {bdInfo.avatar_url ? (
                            <img src={bdInfo.avatar_url} alt={displayName} />
                        ) : (
                            <FaUserTie size={28} />
                        )}
                        <span className="hp-bd-avatar-cam">
                            {uploadingAvatar ? <FaSpinner className="spin" size={12} /> : <FaCamera size={12} />}
                        </span>
                        <input type="file" accept="image/*" onChange={handleAvatarUpload} disabled={uploadingAvatar} hidden />
                    </label>

                    <div className="hp-bd-prof-meta">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <h1 style={{ margin: 0, fontSize: 'var(--text-2xl)' }}>{displayName}</h1>
                            <Badge variant="orange">Business Developer</Badge>
                            <Badge
                                variant={
                                    verificationStatus === 'approved'
                                        ? 'success'
                                        : verificationStatus === 'revoked'
                                            ? 'danger'
                                            : 'warning'
                                }
                            >
                                Verification: {verificationStatus}
                            </Badge>
                            {bdInfo.bd_referral_code && (
                                <Badge variant="default">Code: {bdInfo.bd_referral_code}</Badge>
                            )}
                        </div>
                        <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                            @{bdInfo.username} {bdInfo.location ? `• ${bdInfo.location}` : ''}
                        </p>
                    </div>
                </div>
            </Card>

            <div className="hp-bd-prof-grid">
                <Card title="BD Profile Details" subtitle="Your public partner identity and outreach channels." interactive={false}>
                    <form onSubmit={handleSaveDetails} className="hp-inline-form">
                        <div className="hp-inline-grid">
                            <div className="hp-field">
                                <label>Display Name</label>
                                <input
                                    value={bdInfo.full_name}
                                    onChange={(e) => setBdInfo((p) => ({ ...p, full_name: e.target.value }))}
                                    placeholder="Your name or agency"
                                />
                            </div>
                            <div className="hp-field">
                                <label><FaMapMarkerAlt size={11} /> Region / Timezone</label>
                                <input
                                    value={bdInfo.location}
                                    onChange={(e) => setBdInfo((p) => ({ ...p, location: e.target.value }))}
                                    placeholder="e.g. Global / UTC+1"
                                />
                            </div>
                        </div>

                        <div className="hp-field">
                            <label>Partner Bio</label>
                            <textarea
                                rows={3}
                                value={bdInfo.bio}
                                onChange={(e) => setBdInfo((p) => ({ ...p, bio: e.target.value }))}
                                placeholder="Describe the Web3 ecosystems, founders, and projects you work with."
                            />
                        </div>

                        <div className="hp-inline-grid">
                            <div className="hp-field">
                                <label><FaTwitter size={11} /> X / Twitter</label>
                                <input
                                    value={bdInfo.social_links.twitter}
                                    onChange={(e) => setBdInfo((p) => ({
                                        ...p,
                                        social_links: { ...p.social_links, twitter: e.target.value },
                                    }))}
                                    placeholder="@handle"
                                />
                            </div>
                            <div className="hp-field">
                                <label><FaTelegram size={11} /> Telegram</label>
                                <input
                                    value={bdInfo.social_links.telegram}
                                    onChange={(e) => setBdInfo((p) => ({
                                        ...p,
                                        social_links: { ...p.social_links, telegram: e.target.value },
                                    }))}
                                    placeholder="@handle"
                                />
                            </div>
                        </div>

                        <div className="hp-field">
                            <label><FaLinkedin size={11} /> LinkedIn</label>
                            <input
                                value={bdInfo.social_links.linkedin}
                                onChange={(e) => setBdInfo((p) => ({
                                    ...p,
                                    social_links: { ...p.social_links, linkedin: e.target.value },
                                }))}
                                placeholder="https://linkedin.com/in/..."
                            />
                        </div>

                        <Button type="submit" variant="primary" size="sm" disabled={savingProfile} style={{ alignSelf: 'flex-start' }}>
                            {savingProfile ? 'Saving...' : 'Save Profile'}
                        </Button>
                    </form>
                </Card>

                <Card title="Payout & Referral Credentials" subtitle="Manage your BSC/EVM payout wallet and referral identifier." interactive={false}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        <div className="hp-field">
                            <label><FaGlobe size={11} /> Unique Referral Code</label>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                <code style={{
                                    flex: 1,
                                    padding: '10px 12px',
                                    background: 'var(--color-surface-elevated)',
                                    border: '1px solid var(--color-border)',
                                    borderRadius: 'var(--radius)',
                                    fontSize: 'var(--text-sm)',
                                }}>
                                    {bdInfo.bd_referral_code || 'Pending'}
                                </code>
                                <Button type="button" variant="outline" size="sm" onClick={handleCopyCode} disabled={!bdInfo.bd_referral_code}>
                                    <FaCopy size={11} /> Copy
                                </Button>
                            </div>
                        </div>

                        <form onSubmit={handleSaveWallet} className="hp-inline-form">
                            <div className="hp-field">
                                <label><FaWallet size={11} /> Payout Wallet Address (BSC / EVM)</label>
                                <input
                                    value={walletInput}
                                    onChange={(e) => setWalletInput(e.target.value)}
                                    placeholder="0x..."
                                    disabled={savingWallet}
                                />
                            </div>
                            <Button type="submit" variant="secondary" size="sm" disabled={savingWallet} style={{ alignSelf: 'flex-start' }}>
                                {savingWallet ? 'Saving...' : 'Update Wallet'}
                            </Button>
                        </form>
                    </div>
                </Card>
            </div>

            <Card
                title="Official channels"
                subtitle="Optional verified outreach channels. Entries are normalized and whitelisted while your BD status is approved."
                interactive={false}
                action={
                    <Badge
                        variant={
                            verificationStatus === 'approved'
                                ? 'success'
                                : verificationStatus === 'revoked'
                                    ? 'danger'
                                    : 'warning'
                        }
                    >
                        {verificationStatus}
                    </Badge>
                }
            >
                <form onSubmit={handleSaveChannels} className="hp-inline-form">
                    <div className="hp-inline-grid">
                        <div className="hp-field">
                            <label><FaTelegram size={11} /> Telegram (optional)</label>
                            <input
                                value={officialChannels.telegram}
                                onChange={(e) => {
                                    setChannelsError('');
                                    setOfficialChannels((p) => ({ ...p, telegram: e.target.value }));
                                }}
                                placeholder="@name or t.me/name"
                                disabled={savingChannels}
                            />
                        </div>
                        <div className="hp-field">
                            <label><FaTwitter size={11} /> X (optional)</label>
                            <input
                                value={officialChannels.x}
                                onChange={(e) => {
                                    setChannelsError('');
                                    setOfficialChannels((p) => ({ ...p, x: e.target.value }));
                                }}
                                placeholder="@handle or x.com/handle"
                                disabled={savingChannels}
                            />
                        </div>
                        <div className="hp-field">
                            <label><FaDiscord size={11} /> Discord (optional)</label>
                            <input
                                value={officialChannels.discord}
                                onChange={(e) => {
                                    setChannelsError('');
                                    setOfficialChannels((p) => ({ ...p, discord: e.target.value }));
                                }}
                                placeholder="username"
                                disabled={savingChannels}
                            />
                        </div>
                        <div className="hp-field">
                            <label><FaEnvelope size={11} /> Email (optional)</label>
                            <input
                                type="text"
                                value={officialChannels.email}
                                onChange={(e) => {
                                    setChannelsError('');
                                    setOfficialChannels((p) => ({ ...p, email: e.target.value }));
                                }}
                                placeholder="bd@domain.com"
                                disabled={savingChannels}
                            />
                        </div>
                    </div>

                    {channelsError && (
                        <p style={{ margin: 0, color: '#ef4444', fontSize: 'var(--text-sm)' }}>
                            {channelsError}
                        </p>
                    )}

                    <Button type="submit" variant="primary" size="sm" disabled={savingChannels} style={{ alignSelf: 'flex-start' }}>
                        {savingChannels ? 'Saving...' : 'Save Official Channels'}
                    </Button>
                </form>
            </Card>

            <style>{`
                .hp-bd-profile {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }
                .hp-bd-prof-head {
                    display: flex;
                    align-items: center;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-bd-avatar {
                    position: relative;
                    width: 78px;
                    height: 78px;
                    border-radius: 50%;
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    cursor: pointer;
                    flex-shrink: 0;
                }
                .hp-bd-avatar img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-bd-avatar-cam {
                    position: absolute;
                    bottom: 4px;
                    right: 4px;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    background: var(--color-surface);
                    border: 1px solid var(--color-border-strong);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .hp-bd-prof-grid {
                    display: grid;
                    grid-template-columns: 1.2fr 1fr;
                    gap: var(--space-5);
                }
                @media (max-width: 860px) {
                    .hp-bd-prof-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .hp-inline-form {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-inline-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: var(--space-3);
                }
                @media (max-width: 600px) {
                    .hp-inline-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .hp-field {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .hp-field label {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-muted);
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .hp-field input,
                .hp-field textarea {
                    width: 100%;
                    min-width: 0;
                    padding: 10px 12px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border-strong);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    font-size: 16px;
                    font-family: inherit;
                }
                @media (max-width: 600px) {
                    .hp-bd-prof-head {
                        flex-direction: row;
                        align-items: center;
                        gap: var(--space-3);
                    }
                    .hp-bd-avatar {
                        width: 60px;
                        height: 60px;
                    }
                    .hp-bd-prof-meta h1 {
                        font-size: var(--text-xl) !important;
                    }
                    .hp-bd-profile button[type="submit"] {
                        width: 100%;
                    }
                }
            `}</style>
        </div>
    );
};

export default BdProfile;
