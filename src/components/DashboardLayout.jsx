import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { supabase } from '../supabaseClient';
import { calculateProfileCompletion } from '../utils/profileCompletion';
import { getAccountProfiles, switchActiveProfile } from '../utils/bdApi';
import {
    FaHome,
    FaBriefcase,
    FaUser,
    FaCog,
    FaSignOutAlt,
    FaBars,
    FaComments,
    FaBolt,
    FaPlusCircle,
    FaArrowLeft,
    FaFileAlt,
    FaSearch,
    FaChevronLeft,
    FaChevronRight,
    FaChevronDown,
    FaExchangeAlt,
    FaShieldAlt,
} from 'react-icons/fa';
import NotificationBell from './NotificationBell';
import Badge from './Badge';

const DashboardLayout = () => {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [isCollapsed, setIsCollapsed] = useState(false);
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
    const [profileData, setProfileData] = useState(null);
    const [accountProfiles, setAccountProfiles] = useState(null);
    const [switchingProfile, setSwitchingProfile] = useState(false);

    const avatarMenuRef = useRef(null);
    const role = accountProfiles?.active_profile ||
        profileData?.active_profile ||
        user?.user_metadata?.active_profile ||
        (user?.user_metadata?.role === 'project'
            ? 'project'
            : user?.user_metadata?.role === 'bd'
                ? 'bd'
                : 'talent');
    const canSwitchProfile = Boolean(accountProfiles?.has_talent && accountProfiles?.has_bd && !accountProfiles?.has_project);

    // Fetch profile for sidebar completion card & avatar
    useEffect(() => {
        if (!user?.id || !supabase) return;
        let cancelled = false;
        const fetchProfile = async () => {
            try {
                const [{ data }, acct] = await Promise.all([
                    supabase
                        .from('profiles')
                        .select('*')
                        .eq('id', user.id)
                        .maybeSingle(),
                    getAccountProfiles().catch(() => null),
                ]);
                if (!cancelled) {
                    setProfileData(data || null);
                    if (acct) setAccountProfiles(acct);
                }
            } catch {
                // Non-blocking
            }
        };
        fetchProfile();
        const handleProfileUpdated = () => {
            fetchProfile();
        };
        window.addEventListener('hp-profile-updated', handleProfileUpdated);
        return () => {
            cancelled = true;
            window.removeEventListener('hp-profile-updated', handleProfileUpdated);
        };
    }, [user?.id, location.pathname]);

    // Online presence & last_seen_at heartbeat for offline message email notifications
    useEffect(() => {
        if (!user?.id || !supabase) return;

        const updateHeartbeat = () => {
            if (document.visibilityState !== 'visible') return;
            supabase
                .from('profiles')
                .update({ last_seen_at: new Date().toISOString() })
                .eq('id', user.id)
                .then(() => {});
        };

        updateHeartbeat();
        const interval = setInterval(updateHeartbeat, 60000);
        window.addEventListener('focus', updateHeartbeat);

        const presenceChannel = supabase.channel('hp-online-users', {
            config: { presence: { key: user.id } },
        });
        presenceChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
                presenceChannel.track({ user_id: user.id, online_at: new Date().toISOString() });
            }
        });

        return () => {
            clearInterval(interval);
            window.removeEventListener('focus', updateHeartbeat);
            supabase.removeChannel(presenceChannel);
        };
    }, [user?.id]);

    // Close avatar dropdown on outside click
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
                setIsAvatarMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleSwitchProfile = async () => {
        if (!canSwitchProfile || switchingProfile) return;
        const target = role === 'bd' ? 'talent' : 'bd';
        setSwitchingProfile(true);
        try {
            await switchActiveProfile(target);
            setAccountProfiles((prev) => (prev ? { ...prev, active_profile: target } : prev));
            setIsAvatarMenuOpen(false);
            window.dispatchEvent(new CustomEvent('hp-profile-updated'));
            navigate('/app/dashboard');
        } catch (err) {
            console.error('Switch profile error:', err);
        } finally {
            setSwitchingProfile(false);
        }
    };

    const handleSignOut = async () => {
        try {
            await signOut();
        } catch (err) {
            console.error('Logout error:', err);
        } finally {
            navigate('/');
        }
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const q = searchQuery.trim();
        navigate(q ? `/app/jobs?q=${encodeURIComponent(q)}` : '/app/jobs');
    };

    const navItems = role === 'bd' ? [
        { path: '/app/dashboard', icon: <FaHome />, label: 'BD Dashboard', mobileLabel: 'BD' },
        { path: '/app/profile', icon: <FaUser />, label: 'BD Profile', mobileLabel: 'Profile' },
        { path: '/app/settings', icon: <FaCog />, label: 'Settings', mobileLabel: 'Settings' },
    ] : role === 'project' ? [
        { path: '/app/dashboard', icon: <FaHome />, label: 'Overview', mobileLabel: 'Home' },
        { path: '/app/jobs', icon: <FaPlusCircle />, label: 'Manage Jobs', mobileLabel: 'Jobs' },
        { path: '/app/applications', icon: <FaUser />, label: 'Applicants', mobileLabel: 'Apps' },
        { path: '/app/messages', icon: <FaComments />, label: 'Messages', mobileLabel: 'Chat' },
        { path: '/app/profile', icon: <FaBriefcase />, label: 'Company Profile', mobileLabel: 'Profile' },
        { path: '/app/verification', icon: <FaShieldAlt />, label: 'Verification', mobileLabel: 'Verify' },
        { path: '/app/settings', icon: <FaCog />, label: 'Settings', mobileLabel: 'Settings' },
    ] : [
        { path: '/app/dashboard', icon: <FaHome />, label: 'Overview', mobileLabel: 'Home' },
        { path: '/app/jobs', icon: <FaBriefcase />, label: 'Find Work', mobileLabel: 'Jobs' },
        { path: '/app/applications', icon: <FaFileAlt />, label: 'My Applications', mobileLabel: 'Apps' },
        { path: '/app/messages', icon: <FaComments />, label: 'Messages', mobileLabel: 'Chat' },
        { path: '/app/profile', icon: <FaUser />, label: 'My Profile', mobileLabel: 'Profile' },
        { path: '/app/settings', icon: <FaCog />, label: 'Settings', mobileLabel: 'Settings' },
    ];

    const mobileBottomItems = navItems.slice(0, 5);

    const getPageTitle = () => {
        const current = navItems.find((item) => location.pathname.startsWith(item.path));
        return current ? current.label : 'Dashboard';
    };

    const username = profileData?.username || user?.user_metadata?.username || 'User';
    const avatarUrl = profileData?.avatar_url || user?.user_metadata?.avatar_url;
    const { percentage: completionPct } = calculateProfileCompletion(profileData, role);
    const isOnboardingComplete =
        user?.user_metadata?.onboarding_completed === true ||
        profileData?.custom_metrics?.onboarding?.completed === true;
    const showCompletionCard = role !== 'bd' && completionPct < 100;

    return (
        <div className="hp-shell">
            {/* Mobile Drawer Overlay */}
            <div
                className={`hp-mobile-overlay ${isMobileOpen ? 'open' : ''}`}
                onClick={() => setIsMobileOpen(false)}
            />

            {/* Sidebar */}
            <aside className={`hp-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}>
                <div className="hp-sidebar-header">
                    <div className="hp-brand" onClick={() => navigate('/app/dashboard')}>
                        <span className="hp-brand-mark">HP</span>
                        {!isCollapsed && <span className="hp-brand-text">Hiring Plug</span>}
                    </div>
                    <button
                        type="button"
                        className="hp-collapse-btn"
                        onClick={() => setIsCollapsed((prev) => !prev)}
                        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {isCollapsed ? <FaChevronRight size={12} /> : <FaChevronLeft size={12} />}
                    </button>
                </div>

                <nav className="hp-sidebar-nav" aria-label="Primary navigation">
                    {navItems.map((item) => (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            className={({ isActive }) => `hp-nav-item ${isActive ? 'active' : ''}`}
                            onClick={() => setIsMobileOpen(false)}
                            title={isCollapsed ? item.label : undefined}
                        >
                            <span className="hp-nav-icon">{item.icon}</span>
                            {!isCollapsed && <span className="hp-nav-label">{item.label}</span>}
                        </NavLink>
                    ))}
                </nav>

                {/* Sidebar Profile Completion Card (when < 100%) */}
                {showCompletionCard && (
                    <div className="hp-sidebar-completion-wrap">
                        {isCollapsed ? (
                            <button
                                type="button"
                                className="hp-completion-mini"
                                onClick={() => navigate(isOnboardingComplete ? '/app/profile?complete=1' : '/onboarding')}
                                title={`Profile ${completionPct}% complete`}
                            >
                                {completionPct}%
                            </button>
                        ) : (
                            <div
                                className="hp-completion-card"
                                onClick={() => {
                                    setIsMobileOpen(false);
                                    navigate(isOnboardingComplete ? '/app/profile?complete=1' : '/onboarding');
                                }}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        navigate(isOnboardingComplete ? '/app/profile?complete=1' : '/onboarding');
                                    }
                                }}
                            >
                                <div className="hp-completion-head">
                                    <span>Profile Completion</span>
                                    <Badge variant="orange">{completionPct}%</Badge>
                                </div>
                                <div className="hp-completion-track">
                                    <div className="hp-completion-fill" style={{ width: `${completionPct}%` }} />
                                </div>
                                <span className="hp-completion-cta">
                                    {isOnboardingComplete ? 'Complete Profile →' : 'Resume Onboarding →'}
                                </span>
                            </div>
                        )}
                    </div>
                )}

                <div className="hp-sidebar-footer">
                    <button
                        type="button"
                        onClick={() => {
                            setIsMobileOpen(false);
                            navigate('/');
                        }}
                        className="hp-nav-item"
                        title={isCollapsed ? 'Back to Website' : undefined}
                    >
                        <span className="hp-nav-icon"><FaArrowLeft /></span>
                        {!isCollapsed && <span className="hp-nav-label">Back to Website</span>}
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setIsMobileOpen(false);
                            handleSignOut();
                        }}
                        className="hp-nav-item hp-logout-item"
                        title={isCollapsed ? 'Sign Out' : undefined}
                    >
                        <span className="hp-nav-icon"><FaSignOutAlt /></span>
                        {!isCollapsed && <span className="hp-nav-label">Sign Out</span>}
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className="hp-main">
                {/* Topbar */}
                <header className="hp-topbar">
                    <div className="hp-topbar-left">
                        <button
                            type="button"
                            className="hp-mobile-menu-btn"
                            onClick={() => setIsMobileOpen(true)}
                            aria-label="Open menu"
                        >
                            <FaBars />
                        </button>
                        <div className="hp-breadcrumbs">
                            <span className="hp-crumb-root">App</span>
                            <span className="hp-crumb-sep">/</span>
                            <span className="hp-crumb-page">{getPageTitle()}</span>
                        </div>
                    </div>

                    {/* Topbar Search */}
                    <form className="hp-topbar-search" onSubmit={handleSearchSubmit}>
                        <FaSearch className="hp-search-icon" />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={role === 'project' ? 'Search jobs or talent...' : 'Search jobs, skills, protocols...'}
                            aria-label="Search"
                        />
                    </form>

                    {/* Topbar Right: Notifications & Avatar Menu */}
                    <div className="hp-topbar-right">
                        <NotificationBell />

                        <div className="hp-avatar-menu-wrap" ref={avatarMenuRef}>
                            <button
                                type="button"
                                className="hp-avatar-trigger"
                                onClick={() => setIsAvatarMenuOpen((prev) => !prev)}
                                aria-expanded={isAvatarMenuOpen}
                            >
                                <div className="hp-avatar-circle">
                                    {avatarUrl ? (
                                        <img src={avatarUrl} alt={username} />
                                    ) : (
                                        username.charAt(0).toUpperCase()
                                    )}
                                </div>
                                <span className="hp-avatar-name">{username}</span>
                                <span
                                    style={{
                                        fontSize: '10px',
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        padding: '2px 6px',
                                        borderRadius: '999px',
                                        background: 'var(--color-primary-soft)',
                                        color: 'var(--color-primary)',
                                        border: '1px solid var(--color-primary-border)',
                                    }}
                                >
                                    {role === 'bd' ? 'BD' : role === 'project' ? 'Project' : 'Talent'}
                                </span>
                                <FaChevronDown size={11} className="hp-avatar-caret" />
                            </button>

                            {isAvatarMenuOpen && (
                                <div className="hp-avatar-dropdown">
                                    <div className="hp-dropdown-user">
                                        <strong>@{username}</strong>
                                        <Badge variant="orange">{role === 'bd' ? 'BD' : role === 'project' ? 'Project' : 'Talent'}</Badge>
                                    </div>
                                    <div className="hp-dropdown-divider" />
                                    {canSwitchProfile && (
                                        <button
                                            type="button"
                                            disabled={switchingProfile}
                                            onClick={handleSwitchProfile}
                                        >
                                            <FaExchangeAlt /> {switchingProfile ? 'Switching...' : `Switch profile (${role === 'bd' ? 'Talent' : 'BD'})`}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAvatarMenuOpen(false);
                                            navigate('/app/profile');
                                        }}
                                    >
                                        <FaUser /> My Profile
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAvatarMenuOpen(false);
                                            navigate('/app/settings');
                                        }}
                                    >
                                        <FaCog /> Settings
                                    </button>
                                    <div className="hp-dropdown-divider" />
                                    <button
                                        type="button"
                                        className="danger"
                                        onClick={() => {
                                            setIsAvatarMenuOpen(false);
                                            handleSignOut();
                                        }}
                                    >
                                        <FaSignOutAlt /> Sign Out
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Scrollable Page Content */}
                <div className="hp-content-scrollable">
                    {user?.email?.endsWith('@wallet.local') && (
                        <div className="hp-security-banner">
                            <FaBolt className="hp-banner-icon" />
                            <span>
                                <strong>Secure your account:</strong> Add an email address and password in{' '}
                                <NavLink to="/app/settings" className="hp-banner-link">Settings</NavLink> to recover your account anytime.
                            </span>
                        </div>
                    )}
                    <Outlet />
                </div>
            </main>

            {/* Mobile Bottom Navigation */}
            <nav className="hp-mobile-bottom-nav" aria-label="Mobile navigation">
                {mobileBottomItems.map((item) => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        className={({ isActive }) => `hp-bottom-link ${isActive ? 'active' : ''}`}
                    >
                        <span className="hp-bottom-icon">{item.icon}</span>
                        <span className="hp-bottom-label">{item.mobileLabel}</span>
                    </NavLink>
                ))}
            </nav>

            <style>{`
                .hp-shell {
                    display: flex;
                    height: 100vh;
                    background: var(--color-bg);
                    color: var(--color-text);
                    overflow: hidden;
                }

                .hp-mobile-overlay {
                    display: none;
                }

                /* Sidebar */
                .hp-sidebar {
                    width: 260px;
                    background: var(--color-surface);
                    border-right: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    transition: width 0.22s ease, transform 0.22s ease;
                    flex-shrink: 0;
                    z-index: 40;
                }
                .hp-sidebar.collapsed {
                    width: 78px;
                }
                .hp-sidebar-header {
                    height: 64px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 0 var(--space-4);
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-sidebar.collapsed .hp-sidebar-header {
                    justify-content: center;
                    padding: 0 var(--space-2);
                    gap: var(--space-1);
                }
                .hp-brand {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    cursor: pointer;
                }
                .hp-brand-mark {
                    width: 32px;
                    height: 32px;
                    border-radius: var(--radius);
                    background: var(--color-primary);
                    color: var(--color-text);
                    font-weight: 800;
                    font-size: var(--text-sm);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: var(--shadow-glow);
                    flex-shrink: 0;
                }
                .hp-brand-text {
                    font-size: var(--text-base);
                    font-weight: 700;
                    letter-spacing: -0.02em;
                    white-space: nowrap;
                }
                .hp-collapse-btn {
                    width: 28px;
                    height: 28px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transition: all 0.18s ease;
                }
                .hp-collapse-btn:hover {
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                }

                .hp-sidebar-nav {
                    flex: 1;
                    padding: var(--space-4) var(--space-3);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                    overflow-y: auto;
                }
                .hp-nav-item {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    padding: var(--space-3) var(--space-3);
                    border-radius: var(--radius);
                    color: var(--color-text-muted);
                    font-size: var(--text-sm);
                    font-weight: 500;
                    width: 100%;
                    transition: all 0.18s ease;
                    border: 1px solid transparent;
                }
                .hp-sidebar.collapsed .hp-nav-item {
                    justify-content: center;
                    padding: var(--space-3) var(--space-2);
                }
                .hp-nav-item:hover {
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                }
                .hp-nav-item.active {
                    background: var(--color-primary);
                    color: var(--color-text);
                    font-weight: 600;
                    box-shadow: var(--shadow-glow);
                }
                .hp-nav-icon {
                    font-size: var(--text-base);
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .hp-nav-label {
                    white-space: nowrap;
                }
                .hp-logout-item:hover {
                    color: var(--color-danger);
                    background: var(--color-danger-soft);
                }

                /* Sidebar Profile Completion Card */
                .hp-sidebar-completion-wrap {
                    padding: 0 var(--space-3) var(--space-3);
                }
                .hp-completion-card {
                    background: var(--color-surface-white);
                    border: 1px solid var(--color-surface-white);
                    border-radius: var(--radius);
                    padding: var(--space-3);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    cursor: pointer;
                    box-shadow: var(--shadow-sm);
                    transition: transform 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-completion-card:hover {
                    transform: translateY(-1px);
                    box-shadow: var(--shadow-md);
                }
                .hp-completion-head {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    font-size: var(--text-xs);
                    font-weight: 700;
                    color: var(--color-text-on-white);
                }
                .hp-completion-track {
                    height: 6px;
                    background: rgba(0, 0, 0, 0.12);
                    border-radius: var(--radius-full);
                    overflow: hidden;
                }
                .hp-completion-fill {
                    height: 100%;
                    background: var(--color-primary);
                    border-radius: var(--radius-full);
                    transition: width 0.25s ease;
                }
                .hp-completion-cta {
                    font-size: var(--text-xs);
                    color: var(--color-primary);
                    font-weight: 700;
                }
                .hp-completion-mini {
                    width: 100%;
                    padding: var(--space-2) 0;
                    border-radius: var(--radius);
                    background: var(--color-surface-white);
                    border: 1px solid var(--color-surface-white);
                    color: var(--color-text-on-white);
                    font-size: var(--text-xs);
                    font-weight: 800;
                }

                .hp-sidebar-footer {
                    padding: var(--space-3);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                }

                /* Main & Topbar */
                .hp-main {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    min-width: 0;
                    background: var(--color-bg);
                }
                .hp-topbar {
                    height: 64px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    padding: 0 var(--space-6);
                    border-bottom: 1px solid var(--color-border);
                    background: var(--color-surface);
                }
                .hp-topbar-left {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    min-width: 0;
                }
                .hp-mobile-menu-btn {
                    display: none;
                    color: var(--color-text);
                    font-size: var(--text-lg);
                    padding: var(--space-2);
                    border-radius: var(--radius);
                }
                .hp-breadcrumbs {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    font-size: var(--text-sm);
                    white-space: nowrap;
                }
                .hp-crumb-root { color: var(--color-text-subtle); }
                .hp-crumb-sep { color: var(--color-text-subtle); }
                .hp-crumb-page { color: var(--color-text); font-weight: 600; }

                .hp-topbar-search {
                    position: relative;
                    flex: 1;
                    max-width: 380px;
                    display: flex;
                    align-items: center;
                }
                .hp-search-icon {
                    position: absolute;
                    left: var(--space-3);
                    color: var(--color-text-subtle);
                    font-size: var(--text-sm);
                    pointer-events: none;
                }
                .hp-topbar-search input {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-2) var(--space-4) var(--space-2) calc(var(--space-6) + var(--space-3));
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    transition: border-color 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-topbar-search input::placeholder {
                    color: var(--color-text-subtle);
                }
                .hp-topbar-search input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }

                .hp-topbar-right {
                    display: flex;
                    align-items: center;
                    gap: var(--space-4);
                }

                /* Avatar Menu */
                .hp-avatar-menu-wrap {
                    position: relative;
                }
                .hp-avatar-trigger {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-1) var(--space-3) var(--space-1) var(--space-1);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-surface-white);
                    background: var(--color-surface-white);
                    color: var(--color-text-on-white);
                    transition: transform 0.18s ease, box-shadow 0.18s ease;
                }
                .hp-avatar-trigger:hover {
                    transform: translateY(-1px);
                    box-shadow: var(--shadow-sm);
                }
                .hp-avatar-circle {
                    width: 28px;
                    height: 28px;
                    border-radius: var(--radius-full);
                    background: var(--color-primary);
                    color: var(--color-text);
                    font-weight: 700;
                    font-size: var(--text-xs);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                }
                .hp-avatar-circle img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-avatar-name {
                    font-size: var(--text-sm);
                    font-weight: 700;
                    max-width: 110px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .hp-avatar-caret {
                    color: var(--color-text-on-white);
                }
                .hp-avatar-dropdown {
                    position: absolute;
                    top: calc(100% + var(--space-2));
                    right: 0;
                    width: 210px;
                    background: var(--color-surface);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius);
                    box-shadow: var(--shadow-md);
                    padding: var(--space-2);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                    z-index: 60;
                }
                .hp-dropdown-user {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: var(--space-2);
                    font-size: var(--text-sm);
                }
                .hp-dropdown-divider {
                    height: 1px;
                    background: var(--color-border);
                    margin: var(--space-1) 0;
                }
                .hp-avatar-dropdown button {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    width: 100%;
                    padding: var(--space-2) var(--space-3);
                    border-radius: var(--radius-sm);
                    color: var(--color-text-muted);
                    font-size: var(--text-sm);
                    text-align: left;
                    transition: all 0.15s ease;
                }
                .hp-avatar-dropdown button:hover {
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                }
                .hp-avatar-dropdown button.danger:hover {
                    background: var(--color-danger-soft);
                    color: var(--color-danger);
                }

                /* Content Area */
                .hp-content-scrollable {
                    flex: 1;
                    padding: var(--space-6);
                    overflow-y: auto;
                }
                .hp-security-banner {
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    margin-bottom: var(--space-6);
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    font-size: var(--text-sm);
                    color: var(--color-text);
                }
                .hp-banner-icon { color: var(--color-primary); flex-shrink: 0; }
                .hp-banner-link { color: var(--color-primary); text-decoration: underline; font-weight: 600; }

                /* Mobile Bottom Nav */
                .hp-mobile-bottom-nav {
                    display: none;
                }

                @media (max-width: 768px) {
                    .hp-mobile-overlay.open {
                        display: block;
                        position: fixed;
                        inset: 0;
                        background: rgba(0, 0, 0, 0.72);
                        backdrop-filter: blur(4px);
                        z-index: 90;
                    }
                    .hp-sidebar {
                        position: fixed;
                        top: 0;
                        left: 0;
                        bottom: 0;
                        width: 260px !important;
                        transform: translateX(-100%);
                        z-index: 100;
                    }
                    .hp-sidebar.mobile-open {
                        transform: translateX(0);
                    }
                    .hp-collapse-btn {
                        display: none;
                    }
                    .hp-mobile-menu-btn {
                        display: inline-flex;
                    }
                    .hp-topbar {
                        padding: 0 var(--space-4);
                        gap: var(--space-2);
                    }
                    .hp-breadcrumbs,
                    .hp-avatar-name,
                    .hp-avatar-caret {
                        display: none;
                    }
                    .hp-topbar-search {
                        max-width: none;
                        min-width: 0;
                    }
                    .hp-content-scrollable {
                        padding: var(--space-4);
                        padding-bottom: 84px;
                    }
                    .hp-mobile-bottom-nav {
                        position: fixed;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        height: 64px;
                        padding: 0 var(--space-2);
                        padding-bottom: env(safe-area-inset-bottom, 0px);
                        background: var(--color-surface);
                        border-top: 1px solid var(--color-border);
                        display: flex;
                        align-items: stretch;
                        justify-content: space-evenly;
                        z-index: 50;
                    }
                    .hp-bottom-link {
                        flex: 1;
                        max-width: 100px;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 3px;
                        color: var(--color-text-subtle);
                        font-size: 0.7rem;
                        font-weight: 500;
                        text-align: center;
                        transition: color 0.15s ease;
                    }
                    .hp-bottom-icon {
                        font-size: 1.05rem;
                    }
                    .hp-bottom-link.active {
                        color: var(--color-primary);
                        font-weight: 700;
                    }
                }
            `}</style>
        </div>
    );
};

export default DashboardLayout;
