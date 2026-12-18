import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/useAuth';
import { supabase } from '../../supabaseClient';
import { useNavigate } from 'react-router-dom';
import {
    FaBolt,
    FaUserEdit,
    FaFolderOpen,
    FaPlusCircle,
    FaUsers,
    FaEye,
    FaBriefcase,
    FaCheckCircle,
    FaArrowRight,
    FaComments,
    FaMapMarkerAlt,
    FaMoneyBillWave,
    FaPaperPlane,
    FaRocket,
    FaShieldAlt,
} from 'react-icons/fa';
import Button from '../../components/Button';
import Card from '../../components/Card';
import Badge from '../../components/Badge';
import EmptyState from '../../components/EmptyState';
import Skeleton from '../../components/Skeleton';
import ManageJobs from './ManageJobs';
import BdDashboard from './BdDashboard';
import { calculateProfileCompletion } from '../../utils/profileCompletion';
import { getJobLimitState } from '../../config/verificationConfig';

const STATUS_BADGE_VARIANT = {
    pending: 'warning',
    reviewed: 'orange',
    accepted: 'success',
    rejected: 'danger',
};

const Dashboard = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [activeProfile, setActiveProfile] = useState(
        user?.user_metadata?.active_profile ||
        (user?.user_metadata?.role === 'project'
            ? 'project'
            : user?.user_metadata?.role === 'bd'
                ? 'bd'
                : 'talent'),
    );
    const role = activeProfile;
    const isProject = role === 'project';
    const isBd = role === 'bd';

    const [loading, setLoading] = useState(true);
    const [profileCompletion, setProfileCompletion] = useState({ percentage: 0, missingFields: [] });
    const [isOnboardingComplete, setIsOnboardingComplete] = useState(
        user?.user_metadata?.onboarding_completed === true,
    );
    const [stats, setStats] = useState([]);
    const [openJobs, setOpenJobs] = useState([]);
    const [recentApps, setRecentApps] = useState([]);
    const [verification, setVerification] = useState(null);
    const [totalJobsPosted, setTotalJobsPosted] = useState(0);

    const fetchDashboardData = useCallback(async () => {
        if (!user?.id || !supabase) {
            setLoading(false);
            return;
        }
        try {
            const { data: profile } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', user.id)
                .maybeSingle();

            if (profile?.active_profile && profile.active_profile !== activeProfile) {
                setActiveProfile(profile.active_profile);
            }

            const views = profile?.views_count || 0;
            const completion = calculateProfileCompletion(profile, role);
            setProfileCompletion(completion);
            setIsOnboardingComplete(
                user?.user_metadata?.onboarding_completed === true ||
                profile?.custom_metrics?.onboarding?.completed === true,
            );

            if (isProject) {
                const [{ count: jobCount }, { data: myJobs }, { data: verifData }] = await Promise.all([
                    supabase
                        .from('jobs')
                        .select('*', { count: 'exact', head: true })
                        .eq('project_id', user.id),
                    supabase
                        .from('jobs')
                        .select('id')
                        .eq('project_id', user.id),
                    supabase
                        .from('project_verifications')
                        .select('status, last_step')
                        .eq('project_id', user.id)
                        .maybeSingle(),
                ]);

                setVerification(verifData || null);
                setTotalJobsPosted(Math.max(Number(profile?.total_jobs_posted) || 0, jobCount || 0));

                const jobIds = myJobs?.map((j) => j.id) || [];
                let appCount = 0;
                if (jobIds.length > 0) {
                    const { count } = await supabase
                        .from('applications')
                        .select('*', { count: 'exact', head: true })
                        .in('job_id', jobIds);
                    appCount = count || 0;
                }

                setStats([
                    { label: 'Total Applicants', value: appCount, icon: <FaUsers />, accent: 'orange' },
                    { label: 'Live Jobs', value: jobCount || 0, icon: <FaBriefcase />, accent: 'white' },
                    { label: 'Profile Views', value: views, icon: <FaEye />, accent: 'white' },
                    { label: 'Profile Score', value: `${completion.percentage}%`, icon: <FaRocket />, accent: 'orange' },
                ]);
            } else {
                const [
                    { count: myAppsCount },
                    { count: openJobsCount },
                    { data: jobsPreview },
                    { data: appsPreview },
                ] = await Promise.all([
                    supabase
                        .from('applications')
                        .select('*', { count: 'exact', head: true })
                        .eq('applicant_id', user.id),
                    supabase
                        .from('jobs')
                        .select('*', { count: 'exact', head: true })
                        .eq('status', 'open'),
                    supabase
                        .from('jobs')
                        .select('id, title, company, location, salary_range, type, category')
                        .eq('status', 'open')
                        .order('created_at', { ascending: false })
                        .limit(4),
                    supabase
                        .from('applications')
                        .select('id, job_id, job_title, status, created_at')
                        .eq('applicant_id', user.id)
                        .order('created_at', { ascending: false })
                        .limit(3),
                ]);

                setOpenJobs(jobsPreview || []);
                setRecentApps(appsPreview || []);
                setStats([
                    { label: 'Applications', value: myAppsCount || 0, icon: <FaPaperPlane />, accent: 'orange' },
                    { label: 'Open Roles', value: openJobsCount || 0, icon: <FaBriefcase />, accent: 'white' },
                    { label: 'Profile Views', value: views, icon: <FaEye />, accent: 'white' },
                    { label: 'Profile Score', value: `${completion.percentage}%`, icon: <FaRocket />, accent: 'orange' },
                ]);
            }
        } catch (error) {
            console.error('Dashboard fetch error:', error);
        } finally {
            setLoading(false);
        }
    }, [user, role, isProject]);

    useEffect(() => {
        fetchDashboardData();
        const onProfileUpdated = () => fetchDashboardData();
        window.addEventListener('hp-profile-updated', onProfileUpdated);
        return () => window.removeEventListener('hp-profile-updated', onProfileUpdated);
    }, [fetchDashboardData]);

    const keyActions = isProject
        ? [
            {
                icon: <FaPlusCircle />,
                title: 'Post a New Role',
                desc: 'Publish an opening to reach vetted Web3 talent.',
                to: '/app/jobs',
                badge: 'Primary',
            },
            {
                icon: <FaUsers />,
                title: 'Review Applicants',
                desc: 'Screen candidates and move them through your pipeline.',
                to: '/app/applications',
            },
            {
                icon: <FaComments />,
                title: 'Candidate Messages',
                desc: 'Reply directly to shortlisted talent.',
                to: '/app/messages',
            },
        ]
        : [
            {
                icon: <FaBolt />,
                title: 'Browse Open Jobs',
                desc: 'Explore verified Web3 roles and apply in one click.',
                to: '/app/jobs',
                badge: 'Primary',
            },
            {
                icon: <FaFolderOpen />,
                title: 'Track Applications',
                desc: 'Check status updates across your submitted roles.',
                to: '/app/applications',
            },
            {
                icon: <FaComments />,
                title: 'Messages & Outreach',
                desc: 'Connect directly with hiring teams.',
                to: '/app/messages',
            },
            {
                icon: <FaUserEdit />,
                title: 'Update Profile & CV',
                desc: 'Keep your skills and portfolio sharp.',
                to: '/app/settings',
            },
        ];

    if (isBd) {
        return <BdDashboard />;
    }

    const username = user?.user_metadata?.username || 'User';
    const jobLimit = getJobLimitState(totalJobsPosted, verification);

    return (
        <div className="hp-dash">
            {/* Hero Action Banner */}
            <section className="hp-dash-hero">
                <div className="hp-hero-copy">
                    <div className="hp-hero-meta">
                        <Badge variant="orange">{isProject ? 'Project Workspace' : 'Talent Workspace'}</Badge>
                        {isOnboardingComplete && (
                            <Badge variant="success">
                                <FaCheckCircle size={11} /> Profile Complete
                            </Badge>
                        )}
                        {isProject && !loading && !jobLimit.isVerified && (
                            <Badge variant={jobLimit.isLimitReached ? 'warning' : 'default'}>
                                {jobLimit.used} of {jobLimit.limit} free job posts used
                            </Badge>
                        )}
                    </div>
                    <h1>
                        Welcome back, <span className="hp-accent">{username}</span>
                    </h1>
                    <p>
                        {isProject
                            ? 'Launch open roles, review incoming applicants, and message top Web3 talent.'
                            : 'Discover open Web3 roles, track your applications, and stand out to hiring teams.'}
                    </p>
                </div>

                <div className="hp-hero-actions">
                    <Button
                        variant="primary"
                        size="md"
                        disabled={isProject && jobLimit.isLimitReached}
                        onClick={() => navigate('/app/jobs')}
                    >
                        {isProject ? <><FaPlusCircle /> Post a Job</> : <><FaBolt /> Find Work</>}
                    </Button>
                    <Button
                        variant="secondary"
                        size="md"
                        onClick={() => navigate(isProject ? '/app/applications' : '/app/profile')}
                    >
                        {isProject ? 'Review Applicants' : 'View My Profile'}
                    </Button>
                </div>
            </section>

            {/* Friendly Verification / Job Limit Banner for Unverified Projects */}
            {isProject && !loading && !jobLimit.isVerified && (
                <Card
                    interactive={false}
                    style={{
                        borderColor: 'var(--color-primary-border)',
                        background: 'var(--color-primary-soft)',
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                            <FaShieldAlt style={{ color: 'var(--color-primary)', flexShrink: 0 }} size={18} />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                                    {jobLimit.isLimitReached
                                        ? `You've used your ${jobLimit.limit} free job posts. Verify your project to post more.`
                                        : 'Your profile is live. Verify it to earn a badge and build trust with talent.'}
                                </strong>
                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                                    {jobLimit.used} of {jobLimit.limit} free job posts used
                                </span>
                            </div>
                        </div>
                        <Button variant="primary" size="sm" onClick={() => navigate('/app/verification')}>
                            {verification?.status === 'draft'
                                ? 'Resume verification'
                                : verification?.status === 'awaiting_payment'
                                    ? 'View payment summary'
                                    : 'Get verified'}
                        </Button>
                    </div>
                </Card>
            )}

            {/* KPI Strip */}
            <section className="hp-kpi-grid" aria-label="Key metrics">
                {loading
                    ? [1, 2, 3, 4].map((i) => (
                        <div key={i} className="hp-kpi-card">
                            <Skeleton width="36px" height="36px" />
                            <Skeleton width="64px" height="1.75rem" />
                            <Skeleton width="90px" height="0.75rem" />
                        </div>
                    ))
                    : stats.map((stat, idx) => (
                        <div key={idx} className="hp-kpi-card">
                            <div className={`hp-kpi-icon ${stat.accent === 'orange' ? 'is-orange' : ''}`}>
                                {stat.icon}
                            </div>
                            <div className="hp-kpi-value">{stat.value}</div>
                            <div className="hp-kpi-label">{stat.label}</div>
                        </div>
                    ))}
            </section>

            {/* Main 2-Column Workspace */}
            <div className="hp-dash-grid">
                {/* Left Column */}
                <div className="hp-dash-main">
                    {isProject ? (
                        <ManageJobs jobLimit={jobLimit} />
                    ) : (
                        <>
                            {/* Recommended Open Jobs */}
                            <Card
                                title="Open Roles"
                                subtitle="Fresh opportunities ready for your application"
                                interactive={false}
                                action={
                                    <Button variant="ghost" size="sm" onClick={() => navigate('/app/jobs')}>
                                        View all <FaArrowRight size={11} />
                                    </Button>
                                }
                            >
                                {loading ? (
                                    <div className="hp-stack">
                                        {[1, 2, 3].map((i) => (
                                            <Skeleton key={i} height="68px" />
                                        ))}
                                    </div>
                                ) : openJobs.length === 0 ? (
                                    <EmptyState
                                        icon={<FaBriefcase />}
                                        title="No open roles right now"
                                        description="Check back soon or browse the public projects board."
                                        actionLabel="Explore Projects"
                                        onAction={() => navigate('/projects')}
                                    />
                                ) : (
                                    <div className="hp-job-list">
                                        {openJobs.map((job) => (
                                            <div
                                                key={job.id}
                                                className="hp-job-row"
                                                onClick={() => navigate(`/app/jobs/${job.id}`)}
                                                role="button"
                                                tabIndex={0}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') navigate(`/app/jobs/${job.id}`);
                                                }}
                                            >
                                                <div className="hp-job-info">
                                                    <div className="hp-job-title-row">
                                                        <h4>{job.title}</h4>
                                                        {job.category && <Badge variant="orange">{job.category}</Badge>}
                                                    </div>
                                                    <div className="hp-job-meta">
                                                        <span>{job.company || 'Hiring Project'}</span>
                                                        {job.location && (
                                                            <span><FaMapMarkerAlt size={11} /> {job.location}</span>
                                                        )}
                                                        {job.salary_range && (
                                                            <span><FaMoneyBillWave size={11} /> {job.salary_range}</span>
                                                        )}
                                                    </div>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        navigate(`/app/jobs/${job.id}`);
                                                    }}
                                                >
                                                    Apply <FaArrowRight size={10} />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>

                            {/* Recent Applications */}
                            <Card
                                title="Recent Applications"
                                subtitle="Your latest submissions and their current status"
                                interactive={false}
                                action={
                                    <Button variant="ghost" size="sm" onClick={() => navigate('/app/applications')}>
                                        View all <FaArrowRight size={11} />
                                    </Button>
                                }
                            >
                                {loading ? (
                                    <div className="hp-stack">
                                        {[1, 2].map((i) => (
                                            <Skeleton key={i} height="52px" />
                                        ))}
                                    </div>
                                ) : recentApps.length === 0 ? (
                                    <EmptyState
                                        icon={<FaPaperPlane />}
                                        title="No applications yet"
                                        description="Find a role that matches your skills and submit your first application."
                                        actionLabel="Browse Open Jobs"
                                        onAction={() => navigate('/app/jobs')}
                                    />
                                ) : (
                                    <div className="hp-app-list">
                                        {recentApps.map((app) => {
                                            const statusKey = (app.status || 'pending').toLowerCase();
                                            return (
                                                <div
                                                    key={app.id}
                                                    className="hp-app-row"
                                                    onClick={() => navigate('/app/applications')}
                                                    role="button"
                                                    tabIndex={0}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') navigate('/app/applications');
                                                    }}
                                                >
                                                    <div>
                                                        <strong>{app.job_title || 'Job Application'}</strong>
                                                        <span className="hp-app-date">
                                                            Applied {new Date(app.created_at).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                    <Badge variant={STATUS_BADGE_VARIANT[statusKey] || 'default'}>
                                                        {app.status || 'Pending'}
                                                    </Badge>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </Card>
                        </>
                    )}
                </div>

                {/* Right Action Rail */}
                <aside className="hp-dash-rail">
                    {/* Profile Completion Card */}
                    {!loading && (
                        <Card
                            title="Profile Readiness"
                            interactive={false}
                            action={<Badge variant={profileCompletion.percentage === 100 ? 'success' : 'orange'}>{profileCompletion.percentage}%</Badge>}
                        >
                            <div className="hp-readiness">
                                <div className="hp-readiness-track">
                                    <div
                                        className="hp-readiness-fill"
                                        style={{ width: `${profileCompletion.percentage}%` }}
                                    />
                                </div>

                                {profileCompletion.missingFields.length > 0 ? (
                                    <>
                                        <p className="hp-readiness-text">
                                            Add <strong>{profileCompletion.missingFields.slice(0, 3).join(', ')}</strong>
                                            {profileCompletion.missingFields.length > 3
                                                ? ` (+${profileCompletion.missingFields.length - 3} more)`
                                                : ''}{' '}
                                            to reach 100%.
                                        </p>
                                        <Button
                                            variant={!isOnboardingComplete ? 'primary' : 'secondary'}
                                            size="sm"
                                            style={{ width: '100%' }}
                                            onClick={() => navigate(!isOnboardingComplete ? '/onboarding' : '/app/settings')}
                                        >
                                            {!isOnboardingComplete ? 'Complete Missing Steps' : 'Improve Profile'}
                                        </Button>
                                    </>
                                ) : (
                                    <p className="hp-readiness-text">
                                        Your profile is 100% complete and ready to stand out.
                                    </p>
                                )}
                            </div>
                        </Card>
                    )}

                    {/* Quick Key Actions */}
                    <Card title="Quick Actions" subtitle="Jump straight into your workflow" interactive={false}>
                        <div className="hp-actions-stack">
                            {keyActions.map((item, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    className={`hp-action-row ${item.badge ? 'is-primary' : ''}`}
                                    onClick={() => navigate(item.to)}
                                >
                                    <div className="hp-action-icon">{item.icon}</div>
                                    <div className="hp-action-text">
                                        <div className="hp-action-title-row">
                                            <strong>{item.title}</strong>
                                            {item.badge && <Badge variant="white">{item.badge}</Badge>}
                                        </div>
                                        <span>{item.desc}</span>
                                    </div>
                                    <FaArrowRight className="hp-action-arrow" size={12} />
                                </button>
                            ))}
                        </div>
                    </Card>
                </aside>
            </div>

            <style>{`
                .hp-dash {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-6);
                }

                /* Hero Action Banner */
                .hp-dash-hero {
                    position: relative;
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6) var(--space-8);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-6);
                    flex-wrap: wrap;
                    box-shadow: var(--shadow-sm);
                    overflow: hidden;
                    background-image: radial-gradient(circle at 95% 10%, rgba(237, 80, 0, 0.16), transparent 45%);
                }
                .hp-hero-copy {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    max-width: 600px;
                }
                .hp-hero-meta {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-dash-hero h1 {
                    margin: 0;
                    font-size: var(--text-2xl);
                    color: var(--color-text);
                    letter-spacing: -0.02em;
                }
                .hp-accent { color: var(--color-primary); }
                .hp-dash-hero p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-hero-actions {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }

                /* KPI Strip */
                .hp-kpi-grid {
                    display: grid;
                    grid-template-columns: repeat(4, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-kpi-card {
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    box-shadow: var(--shadow-sm);
                    transition: border-color 0.2s ease, transform 0.2s ease;
                }
                .hp-kpi-card:hover {
                    border-color: var(--color-primary-border);
                    transform: translateY(-2px);
                }
                .hp-kpi-icon {
                    width: 36px;
                    height: 36px;
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    color: var(--color-text);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: var(--text-base);
                }
                .hp-kpi-icon.is-orange {
                    background: var(--color-primary-soft);
                    border-color: var(--color-primary-border);
                    color: var(--color-primary);
                }
                .hp-kpi-value {
                    font-size: var(--text-2xl);
                    font-weight: 800;
                    color: var(--color-text);
                    font-variant-numeric: tabular-nums;
                    line-height: 1.1;
                }
                .hp-kpi-label {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    font-weight: 600;
                }

                /* 2-Column Workspace */
                .hp-dash-grid {
                    display: grid;
                    grid-template-columns: minmax(0, 1fr) 360px;
                    gap: var(--space-6);
                    align-items: start;
                }
                .hp-dash-main,
                .hp-dash-rail,
                .hp-stack {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }

                /* Job & Application Rows */
                .hp-job-list,
                .hp-app-list {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-job-row,
                .hp-app-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    cursor: pointer;
                    transition: border-color 0.18s ease, background 0.18s ease;
                }
                .hp-job-row:hover,
                .hp-app-row:hover {
                    border-color: var(--color-primary-border);
                    background: var(--color-surface-hover);
                }
                .hp-job-info {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                    min-width: 0;
                }
                .hp-job-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-job-title-row h4 {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text);
                }
                .hp-job-meta {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-job-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                }
                .hp-app-row > div {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }
                .hp-app-row strong {
                    font-size: var(--text-sm);
                    color: var(--color-text);
                }
                .hp-app-date {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }

                /* Readiness & Quick Actions */
                .hp-readiness {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-readiness-track {
                    height: 8px;
                    background: var(--color-surface-elevated);
                    border-radius: var(--radius-full);
                    overflow: hidden;
                }
                .hp-readiness-fill {
                    height: 100%;
                    background: var(--color-primary);
                    border-radius: var(--radius-full);
                    transition: width 0.3s ease;
                }
                .hp-readiness-text {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.5;
                }
                .hp-readiness-text strong {
                    color: var(--color-text);
                }

                .hp-actions-stack {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }
                .hp-action-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    width: 100%;
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    text-align: left;
                    transition: all 0.18s ease;
                }
                .hp-action-row.is-primary {
                    border-color: var(--color-primary-border);
                    background: var(--color-primary-soft);
                }
                .hp-action-row:hover {
                    border-color: var(--color-primary);
                    transform: translateX(2px);
                }
                .hp-action-icon {
                    width: 36px;
                    height: 36px;
                    border-radius: var(--radius);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .hp-action-text {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }
                .hp-action-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                }
                .hp-action-text strong {
                    font-size: var(--text-sm);
                    color: var(--color-text);
                }
                .hp-action-text span {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-action-arrow {
                    color: var(--color-text-subtle);
                    flex-shrink: 0;
                }

                @media (max-width: 1024px) {
                    .hp-kpi-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                    .hp-dash-grid {
                        grid-template-columns: 1fr;
                    }
                }

                @media (max-width: 640px) {
                    .hp-dash-hero {
                        padding: var(--space-5);
                    }
                    .hp-hero-actions {
                        width: 100%;
                    }
                    .hp-hero-actions button {
                        flex: 1;
                    }
                    .hp-job-row {
                        flex-direction: column;
                        align-items: flex-start;
                    }
                    .hp-job-row button {
                        width: 100%;
                    }
                }
            `}</style>
        </div>
    );
};

export default Dashboard;
