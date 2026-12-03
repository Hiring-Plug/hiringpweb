
import { useState, useEffect } from 'react';
import { useAuth } from '../../context/useAuth';
import { supabase } from '../../supabaseClient';
// import { useData } from '../../context/useData'; // Assuming useData has some counts, or we fetch fresh
import { FaBolt, FaUserEdit, FaFolderOpen, FaChartLine, FaPlusCircle, FaUsers, FaEye, FaBriefcase, FaCheckCircle } from 'react-icons/fa';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../../components/Button';
import Skeleton from '../../components/Skeleton';
import ManageJobs from './ManageJobs';
import { calculateProfileCompletion } from '../../utils/profileCompletion';

const Dashboard = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const role = user?.user_metadata?.role || 'talent';
    const [loading, setLoading] = useState(true);
    const [profileCompletion, setProfileCompletion] = useState({ percentage: 0, missingFields: [] });
    const [isOnboardingComplete, setIsOnboardingComplete] = useState(
        user?.user_metadata?.onboarding_completed === true,
    );

    // Stats State
    const [stats, setStats] = useState([
        { label: 'Applications', value: '0', color: '#4cd137', icon: <FaFolderOpen /> },
        { label: 'Profile Views', value: '0', color: '#3498db', icon: <FaEye /> },
        { label: role === 'project' ? 'Jobs Posted' : 'Saved Jobs', value: '0', color: '#f1c40f', icon: <FaBriefcase /> },
    ]);

    useEffect(() => {
        if (user) fetchStats();
    }, [user, role]);

    const fetchStats = async () => {
        try {
            // 1. Profile Views & Completion from Profile Table
            const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
            const views = profile?.views_count || 0;
            setProfileCompletion(calculateProfileCompletion(profile, role));
            setIsOnboardingComplete(
                user?.user_metadata?.onboarding_completed === true ||
                profile?.custom_metrics?.onboarding?.completed === true,
            );

            if (role === 'project') {
                // Project Stats: Applicants count, Job count

                // Job Count
                const { count: jobCount } = await supabase.from('jobs').select('*', { count: 'exact', head: true }).eq('project_id', user.id);

                // Applicants Count (Total for my jobs)
                // Need to get IDs of my jobs first
                const { data: myJobs } = await supabase.from('jobs').select('id').eq('project_id', user.id);
                const jobIds = myJobs?.map(j => j.id) || [];
                const { count: appCount } = await supabase.from('applications').select('*', { count: 'exact', head: true }).in('job_id', jobIds);

                setStats([
                    { label: 'Total Applicants', value: appCount || 0, color: '#4cd137', icon: <FaUsers /> },
                    { label: 'Profile Views', value: views, color: '#3498db', icon: <FaEye /> },
                    { label: 'Live Jobs', value: jobCount || 0, color: '#f1c40f', icon: <FaBriefcase /> },
                ]);

            } else {
                // Talent Stats: My Applications
                const { count: myApps } = await supabase.from('applications').select('*', { count: 'exact', head: true }).eq('applicant_id', user.id);

                setStats([
                    { label: 'Applications Sent', value: myApps || 0, color: '#4cd137', icon: <FaPaperPlaneIcon /> },
                    { label: 'Profile Views', value: views, color: '#3498db', icon: <FaEye /> },
                    { label: 'Saved Jobs', value: '0', color: '#f1c40f', icon: <FaHeartIcon /> },
                ]);
            }
        } catch (error) {
            console.error('Stats fetch error:', error);
        } finally {
            setLoading(false);
        }
    };

    // Actions based on Role
    const getActions = () => {
        if (role === 'project') {
            return [
                {
                    icon: <FaPlusCircle />,
                    title: 'Post New Job',
                    desc: 'Create a new listing to find talent.',
                    link: '/app/jobs', // ideally opens modal or goes to create page
                    cta: 'Post Job',
                    variant: 'glow'
                },
                {
                    icon: <FaUsers />,
                    title: 'Check Applicants',
                    desc: 'Review candidates in your pipeline.',
                    link: '/app/applications',
                    cta: 'View Pipeline',
                    variant: 'primary'
                },
                {
                    icon: <FaUserEdit />,
                    title: 'Edit Company',
                    desc: 'Update your brand visuals and info.',
                    link: '/app/settings',
                    cta: 'Settings',
                    variant: 'secondary'
                }
            ];
        }
        // Talent Actions
        return [
            {
                icon: <FaBolt />,
                title: 'Find New Work',
                desc: 'Browse high-quality Web3 opportunities.',
                link: '/projects',
                cta: 'Browse Jobs',
                variant: 'glow'
            },
            {
                icon: <FaUserEdit />,
                title: 'Complete Profile',
                desc: 'Add your services and portfolio.',
                link: '/app/settings',
                cta: 'Edit Profile',
                variant: 'primary'
            },
            {
                icon: <FaFolderOpen />,
                title: 'My Applications',
                desc: 'Track the status of your active applications.',
                link: '/app/applications',
                cta: 'View Status',
                variant: 'secondary'
            },
        ];
    };

    return (
        <div className="dashboard-home">
            {/* Welcome Hero - Split Logic */}
            <div className="welcome-card">
                <div>
                    <h1>Welcome, <span className="highlight">{user?.user_metadata?.username || 'User'}</span></h1>
                    <p>
                        {role === 'project'
                            ? 'Manage your recruitment pipeline and company presence.'
                            : 'Your command center for managing your Web3 career.'}
                    </p>
                </div>
                <div className="stats-row">
                    {loading ? (
                        [1, 2, 3].map(i => (
                            <div key={i} className="stat-item">
                                <Skeleton width="80px" height="2rem" style={{ marginBottom: '5px' }} />
                                <Skeleton width="60px" height="0.8rem" />
                            </div>
                        ))
                    ) : (
                        stats.map((stat, i) => (
                            <div key={i} className="stat-item">
                                <span className="stat-value" style={{ color: stat.color }}>{stat.value}</span>
                                <span className="stat-label">{stat.label}</span>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Profile Completion Card */}
            {!loading && (
                <div className="completion-card">
                    <div className="completion-top">
                        <div>
                            <div className="completion-title-row">
                                <h3>Profile Completion</h3>
                                {isOnboardingComplete && (
                                    <span className="completed-badge">
                                        <FaCheckCircle /> Profile Complete
                                    </span>
                                )}
                            </div>
                            {profileCompletion.missingFields.length > 0 ? (
                                <p className="completion-sub">
                                    Add {profileCompletion.missingFields.slice(0, 3).join(', ')}
                                    {profileCompletion.missingFields.length > 3
                                        ? ` (+${profileCompletion.missingFields.length - 3} more)`
                                        : ''}{' '}
                                    to reach 100%.
                                </p>
                            ) : (
                                <p className="completion-sub">Your profile is 100% complete and ready to stand out.</p>
                            )}
                        </div>
                        <div className="completion-right">
                            <span className="completion-pct">{profileCompletion.percentage}%</span>
                            {!isOnboardingComplete && profileCompletion.percentage < 100 ? (
                                <Button variant="primary" size="sm" onClick={() => navigate('/onboarding')}>
                                    Complete Missing Steps
                                </Button>
                            ) : profileCompletion.percentage < 100 ? (
                                <Button variant="outline" size="sm" onClick={() => navigate('/app/settings')}>
                                    Improve Profile
                                </Button>
                            ) : null}
                        </div>
                    </div>
                    <div className="completion-track">
                        <div
                            className="completion-fill"
                            style={{ width: `${profileCompletion.percentage}%` }}
                        />
                    </div>
                </div>
            )}

            {/* Content Split */}
            <div className="dashboard-grid">
                <div className="main-col">
                    {role === 'project' && (
                        <div className="section-mb">
                            <ManageJobs />
                        </div>
                    )}

                    {/* For Talent: Maybe a different view (e.g. Recommended Jobs) */}
                    {role === 'talent' && (
                        <div className="activity-feed">
                            <div className="section-header">
                                <h3>Recent Activity</h3>
                            </div>
                            <div className="empty-state">
                                <FaChartLine className="empty-icon" />
                                <p>No recent activity. Start applying to jobs!</p>
                            </div>
                        </div>
                    )}
                </div>

                <div className="side-col">
                    <h2 className="section-title">Quick Actions</h2>
                    <div className="actions-list">
                        {loading ? (
                            [1, 2, 3].map(i => (
                                <div key={i} className="action-card">
                                    <Skeleton width="40px" height="40px" circle style={{ marginBottom: '1rem' }} />
                                    <Skeleton width="70%" height="1.2rem" style={{ marginBottom: '0.8rem' }} />
                                    <Skeleton width="90%" height="0.8rem" style={{ marginBottom: '1.5rem' }} />
                                    <Skeleton width="100px" height="36px" borderRadius="20px" />
                                </div>
                            ))
                        ) : (
                            getActions().map((action, idx) => (
                                <div key={idx} className={`action-card ${action.variant}`}>
                                    <div className="action-icon">{action.icon}</div>
                                    <h3>{action.title}</h3>
                                    <p>{action.desc}</p>
                                    <Button
                                        variant={action.variant === 'glow' ? 'glow' : 'primary'}
                                        onClick={() => navigate(action.link)}
                                    >
                                        {action.cta}
                                    </Button>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            <style>{`
                .dashboard-home {
                    max-width: 1200px;
                    margin: 0 auto;
                }
                
                .welcome-card {
                    background: linear-gradient(135deg, #1a1a1a 0%, #0a0a0a 100%);
                    border: 1px solid #333;
                    border-radius: 12px;
                    padding: 2rem;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 2rem;
                    flex-wrap: wrap;
                    gap: 2rem;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.2);
                }
                .highlight { color: var(--primary-orange); }
                .welcome-card h1 { font-size: 2rem; margin: 0 0 0.5rem 0; }
                .welcome-card p { color: #888; margin: 0; }

                .stats-row { display: flex; gap: 3rem; }
                .stat-item { display: flex; flex-direction: column; align-items: center; }
                .stat-value { font-size: 2rem; font-weight: 700; }
                .stat-label { color: #666; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 1px; margin-top: 5px; }

                .completion-card {
                    background: #111;
                    border: 1px solid #262626;
                    border-radius: 12px;
                    padding: 1.25rem 1.5rem;
                    margin-bottom: 2rem;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .completion-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 16px;
                    flex-wrap: wrap;
                }
                .completion-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    flex-wrap: wrap;
                }
                .completion-title-row h3 { margin: 0; font-size: 1.05rem; color: #fff; }
                .completed-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    font-size: 0.75rem;
                    font-weight: 600;
                    padding: 3px 10px;
                    border-radius: 999px;
                    background: rgba(74, 222, 128, 0.14);
                    border: 1px solid rgba(74, 222, 128, 0.35);
                    color: #4ade80;
                }
                .completion-sub { margin: 4px 0 0; font-size: 0.85rem; color: #888; }
                .completion-right { display: flex; align-items: center; gap: 12px; }
                .completion-pct { font-size: 1.4rem; font-weight: 700; color: var(--primary-orange); }
                .completion-track {
                    height: 8px;
                    background: #1e1e1e;
                    border-radius: 999px;
                    overflow: hidden;
                }
                .completion-fill {
                    height: 100%;
                    background: linear-gradient(90deg, var(--primary-orange), #ff7a33);
                    transition: width 0.3s ease;
                }

                .dashboard-grid {
                    display: grid;
                    grid-template-columns: 1fr 350px;
                    gap: 2rem;
                }

                .section-mb { margin-bottom: 2rem; }
                .section-header h3 { margin: 0 0 1rem 0; font-size: 1.2rem; display: flex; align-items: center; gap: 10px; }

                /* Actions Side Column */
                .actions-list { display: flex; flex-direction: column; gap: 1.25rem; }
                .action-card {
                    background: #0d0d0d;
                    border: 1px solid #1a1a1a;
                    border-radius: 16px;
                    padding: 1.5rem;
                    display: flex;
                    flex-direction: column;
                    gap: 1.25rem;
                    transition: all 0.2s ease;
                }
                .action-card:hover { border-color: #333; transform: translateY(-2px); box-shadow: 0 4px 20px rgba(0,0,0,0.4); }
                .action-icon { font-size: 1.6rem; color: var(--primary-orange); background: rgba(237, 80, 0, 0.1); width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 12px; }
                .action-card h3 { margin: 0; font-size: 1.15rem; font-weight: 700; color: #fff; }
                .action-card p { margin: 0; color: #888; font-size: 0.9rem; line-height: 1.5; }
                .action-card button { border-radius: 99px !important; width: fit-content; }

                .activity-feed {
                    background: #111;
                    border: 1px solid #222;
                    border-radius: 12px;
                    padding: 2rem;
                    min-height: 200px;
                }
                .empty-state { text-align: center; color: #555; padding: 2rem; }
                .empty-icon { font-size: 3rem; margin-bottom: 1rem; opacity: 0.3; }

                @media (max-width: 900px) {
                    .dashboard-grid { grid-template-columns: 1fr; }
                    .stats-row { 
                        width: 100%; 
                        justify-content: space-between;
                        gap: 1rem;
                    }
                    .welcome-card { 
                        flex-direction: column; 
                        align-items: flex-start; 
                        padding: 1.5rem;
                        text-align: center;
                    }
                    .welcome-card h1 { font-size: 1.5rem; width: 100%; }
                    .welcome-card p { width: 100%; font-size: 0.9rem; }
                    .welcome-card > div:first-child { width: 100%; }
                }

                @media (max-width: 480px) {
                    .dashboard-home { padding: 0.5rem;
                        width: 100%;
                     }
                    .stats-row {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 1.5rem;
                        width: 100%;
                    }
                    .welcome-card { padding: 1.5rem 1rem; }
                    .welcome-card h1 { font-size: 1.4rem; }
                    .welcome-card p { font-size: 0.85rem; }
                    .stat-item { border-bottom: 1px solid #222; width: 100%; padding-bottom: 0.75rem; }
                    .stat-item:last-child { border: none; }
                    .stat-value { font-size: 1.6rem; }
                    .stat-label { font-size: 0.75rem; letter-spacing: 2px; }
                    
                    .dashboard-grid { gap: 1.5rem; }
                    .activity-feed { padding: 1.25rem; }
                    
                    /* List items mobile stacked */
                    .card-content-row { flex-direction: column; align-items: flex-start; gap: 12px; }
                    .job-row-actions { width: 100%; }
                    .job-row-actions button { width: 100%; height: 34px !important; }
                    .action-card button { width: 100%; }
                }
            `}</style>
        </div>
    );
};

// Simple icons
const FaPaperPlaneIcon = () => <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 512 512" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg"><path d="M476 3.2L12.5 270.6c-18.1 10.4-15.8 35.6 2.2 43.2L121 358.4l287.3-253.2c5.5-4.9 13.3 2.6 8.6 8.3L176 407v80.5c0 23.6 28.5 32.9 42.5 15.8L282 426l124.6 52.2c14.2 6 30.4-2.9 33-18.2l72-432C515 7.8 493.3-6.8 476 3.2z"></path></svg>;
const FaHeartIcon = () => <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 512 512" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg"><path d="M462.3 62.6C407.5 15.9 326 24.3 275.7 76.2L256 96.5l-19.7-20.3C186.1 24.3 104.5 15.9 49.7 62.6c-62.8 53.6-66.1 149.8-9.9 207.9l193.5 199.8c12.5 12.9 32.8 12.9 45.3 0l193.5-199.8c56.3-58.1 53-154.3-9.8-207.9z"></path></svg>;

export default Dashboard;
