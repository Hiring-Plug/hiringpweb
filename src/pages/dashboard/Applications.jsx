import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../context/useAuth';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/useToast';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import Tabs from '../../components/Tabs';
import EmptyState from '../../components/EmptyState';
import Skeleton from '../../components/Skeleton';
import {
    FaUser,
    FaBuilding,
    FaCheck,
    FaTimes,
    FaClock,
    FaComments,
    FaFilePdf,
    FaBriefcase,
    FaCalendarAlt,
    FaArrowRight,
    FaStar,
} from 'react-icons/fa';

function normalizeStatus(status) {
    const s = (status || 'pending').toLowerCase();
    if (s === 'interview' || s === 'reviewed' || s === 'shortlisted') return 'shortlisted';
    if (s === 'rejected' || s === 'declined') return 'rejected';
    if (s === 'hired' || s === 'accepted') return 'hired';
    return 'pending';
}

const STATUS_META = {
    pending: { label: 'Pending', variant: 'warning', icon: <FaClock size={11} /> },
    shortlisted: { label: 'Shortlisted', variant: 'orange', icon: <FaStar size={11} /> },
    rejected: { label: 'Rejected', variant: 'danger', icon: <FaTimes size={11} /> },
    hired: { label: 'Hired', variant: 'success', icon: <FaCheck size={11} /> },
};

const Applications = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { showToast } = useToast();

    const [applications, setApplications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('all'); // 'all' | 'pending' | 'shortlisted' | 'rejected' | 'hired'
    const [selectedApp, setSelectedApp] = useState(null);
    const [chatLoadingId, setChatLoadingId] = useState(null);

    const role = user?.user_metadata?.role === 'project' ? 'project' : 'talent';
    const isProject = role === 'project';

    const fetchApplications = useCallback(async () => {
        if (!user?.id || !supabase) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            if (!isProject) {
                const { data: appsData, error: appsError } = await supabase
                    .from('applications')
                    .select('*')
                    .eq('applicant_id', user.id)
                    .order('created_at', { ascending: false });

                if (appsError) throw appsError;

                if (appsData && appsData.length > 0) {
                    const jobIds = appsData.map((a) => a.job_id).filter(Boolean);
                    const projectIds = appsData.map((a) => a.project_id).filter(Boolean);

                    const [{ data: jobsData }, { data: profilesData }] = await Promise.all([
                        jobIds.length > 0
                            ? supabase.from('jobs').select('id, title, logo_url, company').in('id', jobIds)
                            : Promise.resolve({ data: [] }),
                        projectIds.length > 0
                            ? supabase.from('profiles').select('id, username, avatar_url, primary_skill').in('id', projectIds)
                            : Promise.resolve({ data: [] }),
                    ]);

                    const formatted = appsData.map((app) => {
                        const job = jobsData?.find((j) => j.id === app.job_id);
                        const company = profilesData?.find((p) => p.id === app.project_id);

                        return {
                            ...app,
                            normalizedStatus: normalizeStatus(app.status),
                            jobTitle: app.job_title || job?.title || 'Open Role',
                            companyName: job?.company || company?.username || 'Hiring Project',
                            companyTagline: company?.primary_skill || 'Web3 Team',
                            entityAvatar: job?.logo_url || company?.avatar_url || null,
                            chatTargetId: app.project_id || null,
                        };
                    });
                    setApplications(formatted);
                } else {
                    setApplications([]);
                }
            } else {
                const { data: apps, error } = await supabase
                    .from('applications')
                    .select('*, profiles:applicant_id(username, avatar_url, primary_skill, bio), jobs:job_id(title)')
                    .eq('project_id', user.id)
                    .order('created_at', { ascending: false });

                if (error) throw error;

                const formatted = (apps || []).map((app) => {
                    const profile = app.profiles || {
                        username: 'Applicant',
                        primary_skill: 'Candidate',
                        bio: 'No profile summary yet.',
                    };
                    return {
                        ...app,
                        normalizedStatus: normalizeStatus(app.status),
                        jobTitle: app.job_title || app.jobs?.title || 'Open Role',
                        companyName: profile.username || 'Applicant',
                        companyTagline: profile.primary_skill || 'Candidate',
                        entityAvatar: profile.avatar_url || null,
                        chatTargetId: app.applicant_id || null,
                        profiles: profile,
                    };
                });
                setApplications(formatted);
            }
        } catch (error) {
            console.error('Error fetching applications:', error);
            showToast('Could not load applications.', 'error');
        } finally {
            setLoading(false);
        }
    }, [user?.id, isProject, showToast]);

    useEffect(() => {
        fetchApplications();
    }, [fetchApplications]);

    const handleUpdateStatus = async (appId, newStatus) => {
        try {
            const { error } = await supabase
                .from('applications')
                .update({ status: newStatus })
                .eq('id', appId);

            if (error) throw error;

            const normalized = normalizeStatus(newStatus);
            setApplications((prev) =>
                prev.map((app) =>
                    app.id === appId ? { ...app, status: newStatus, normalizedStatus: normalized } : app,
                ),
            );
            setSelectedApp((prev) =>
                prev && prev.id === appId
                    ? { ...prev, status: newStatus, normalizedStatus: normalized }
                    : prev,
            );
            showToast(`Status updated to ${STATUS_META[normalized]?.label || newStatus}.`, 'success');
        } catch (error) {
            console.error('Error updating status:', error);
            showToast('Failed to update status. Please try again.', 'error');
        }
    };

    const handleStartChat = async (app, e) => {
        if (e) e.stopPropagation();
        const targetId = app.chatTargetId;
        if (!targetId) {
            showToast('Messaging is unavailable for this application.', 'info');
            return;
        }

        setChatLoadingId(app.id);
        try {
            const { data: existingConv } = await supabase
                .from('conversations')
                .select('id')
                .or(
                    `and(participant1_id.eq.${user.id},participant2_id.eq.${targetId}),and(participant1_id.eq.${targetId},participant2_id.eq.${user.id})`,
                )
                .maybeSingle();

            if (existingConv) {
                navigate('/app/messages', { state: { conversationId: existingConv.id } });
                return;
            }

            const introMsg = isProject
                ? `Hi! Following up on your application for ${app.jobTitle}.`
                : `Hi! Following up on my application for ${app.jobTitle}.`;

            const { data: newConv, error: convError } = await supabase
                .from('conversations')
                .insert([{
                    participant1_id: user.id,
                    participant2_id: targetId,
                    last_message: introMsg,
                    updated_at: new Date(),
                }])
                .select()
                .maybeSingle();

            if (convError) throw convError;

            if (newConv) {
                await supabase.from('messages').insert([{
                    conversation_id: newConv.id,
                    sender_id: user.id,
                    receiver_id: targetId,
                    content: introMsg,
                }]);
            }

            navigate('/app/messages', { state: { conversationId: newConv?.id } });
        } catch (error) {
            console.error('Error starting chat:', error);
            showToast('Failed to open conversation. Please try again.', 'error');
        } finally {
            setChatLoadingId(null);
        }
    };

    const counts = useMemo(() => {
        return {
            all: applications.length,
            pending: applications.filter((a) => a.normalizedStatus === 'pending').length,
            shortlisted: applications.filter((a) => a.normalizedStatus === 'shortlisted').length,
            rejected: applications.filter((a) => a.normalizedStatus === 'rejected').length,
            hired: applications.filter((a) => a.normalizedStatus === 'hired').length,
        };
    }, [applications]);

    const filteredApps = useMemo(() => {
        if (activeTab === 'all') return applications;
        return applications.filter((a) => a.normalizedStatus === activeTab);
    }, [applications, activeTab]);

    const buildTimelineSteps = (app) => {
        const st = app.normalizedStatus;
        const appliedDate = new Date(app.created_at).toLocaleDateString();

        if (st === 'rejected') {
            return [
                { label: 'Applied', sub: appliedDate, state: 'done' },
                { label: 'Under Review', sub: 'Completed', state: 'done' },
                { label: 'Decision', sub: 'Not selected', state: 'rejected' },
            ];
        }

        return [
            { label: 'Applied', sub: appliedDate, state: 'done' },
            {
                label: 'Pending Review',
                sub: st === 'pending' ? 'In queue' : 'Reviewed',
                state: st === 'pending' ? 'active' : 'done',
            },
            {
                label: 'Shortlisted',
                sub: st === 'shortlisted' ? 'In progress' : st === 'hired' ? 'Passed' : 'Upcoming',
                state: st === 'shortlisted' ? 'active' : st === 'hired' ? 'done' : 'upcoming',
            },
            {
                label: 'Hired',
                sub: st === 'hired' ? 'Offer accepted' : 'Final step',
                state: st === 'hired' ? 'done' : 'upcoming',
            },
        ];
    };

    return (
        <div className="hp-apps-page">
            {/* Header */}
            <header className="hp-apps-header">
                <div>
                    <div className="hp-apps-title-row">
                        <h1>{isProject ? 'Candidate Pipeline' : 'My Applications'}</h1>
                        <Badge variant="orange">{applications.length} total</Badge>
                    </div>
                    <p>
                        {isProject
                            ? 'Review applicants, shortlist top talent, and message candidates directly.'
                            : 'Track every application status, view your timeline, and message hiring teams.'}
                    </p>
                </div>

                {!isProject && (
                    <Button variant="primary" onClick={() => navigate('/app/jobs')}>
                        <FaBriefcase /> Find Work
                    </Button>
                )}
            </header>

            {/* Status Tabs */}
            <div className="hp-apps-tabs-wrap">
                <Tabs
                    activeTab={activeTab}
                    onChange={setActiveTab}
                    tabs={[
                        { id: 'all', label: 'All', count: counts.all },
                        { id: 'pending', label: 'Pending', count: counts.pending },
                        { id: 'shortlisted', label: 'Shortlisted', count: counts.shortlisted },
                        { id: 'rejected', label: 'Rejected', count: counts.rejected },
                        { id: 'hired', label: 'Hired', count: counts.hired },
                    ]}
                />
            </div>

            {/* Content */}
            {loading ? (
                <div className="hp-apps-grid">
                    {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="hp-app-card-skeleton">
                            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                <Skeleton width="44px" height="44px" />
                                <div style={{ flex: 1 }}>
                                    <Skeleton width="60%" height="1.1rem" style={{ marginBottom: '6px' }} />
                                    <Skeleton width="40%" height="0.85rem" />
                                </div>
                                <Skeleton width="80px" height="24px" />
                            </div>
                            <Skeleton width="100%" height="1px" />
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <Skeleton width="110px" height="0.9rem" />
                                <Skeleton width="96px" height="32px" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : filteredApps.length === 0 ? (
                <EmptyState
                    icon={<FaBriefcase />}
                    title={
                        applications.length === 0
                            ? isProject
                                ? 'No applicants yet'
                                : 'No applications yet'
                            : `No ${activeTab} applications`
                    }
                    description={
                        applications.length === 0
                            ? isProject
                                ? 'Post an open role to start receiving applications from Web3 talent.'
                                : 'Explore open roles across DeFi, NFT, Infrastructure, and DAO teams.'
                            : 'Switch tabs or view all applications.'
                    }
                    actionLabel={
                        applications.length === 0
                            ? isProject
                                ? 'Manage Jobs'
                                : 'Find Work'
                            : 'View All Applications'
                    }
                    onAction={() => {
                        if (applications.length === 0) {
                            navigate('/app/jobs');
                        } else {
                            setActiveTab('all');
                        }
                    }}
                />
            ) : (
                <div className="hp-apps-grid">
                    {filteredApps.map((app) => {
                        const meta = STATUS_META[app.normalizedStatus] || STATUS_META.pending;
                        return (
                            <article
                                key={app.id}
                                className={`hp-app-card ${selectedApp?.id === app.id ? 'is-selected' : ''}`}
                                onClick={() => setSelectedApp(app)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') setSelectedApp(app);
                                }}
                            >
                                <div className="hp-app-top">
                                    <div className="hp-entity-avatar">
                                        {app.entityAvatar ? (
                                            <img src={app.entityAvatar} alt={app.companyName} />
                                        ) : isProject ? (
                                            <FaUser />
                                        ) : (
                                            <FaBuilding />
                                        )}
                                    </div>

                                    <div className="hp-entity-info">
                                        <h3>{app.jobTitle}</h3>
                                        <span className="hp-entity-sub">
                                            {app.companyName} • {app.companyTagline}
                                        </span>
                                    </div>

                                    <Badge variant={meta.variant}>
                                        {meta.icon} {meta.label}
                                    </Badge>
                                </div>

                                <div className="hp-app-meta">
                                    <span>
                                        <FaCalendarAlt size={11} /> Applied {new Date(app.created_at).toLocaleDateString()}
                                    </span>
                                    {app.resume_url && (
                                        <span className="hp-resume-tag">
                                            <FaFilePdf size={11} /> Resume attached
                                        </span>
                                    )}
                                </div>

                                <div className="hp-app-footer">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedApp(app);
                                        }}
                                    >
                                        Timeline &amp; Details <FaArrowRight size={10} />
                                    </Button>

                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        disabled={chatLoadingId === app.id || !app.chatTargetId}
                                        onClick={(e) => handleStartChat(app, e)}
                                    >
                                        <FaComments size={12} /> {chatLoadingId === app.id ? 'Opening...' : 'Message'}
                                    </Button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {/* Application Detail Slide-Over Panel with Status Timeline */}
            {selectedApp && (
                <div className="hp-detail-overlay" onClick={() => setSelectedApp(null)}>
                    <aside className="hp-detail-panel" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-detail-head">
                            <div>
                                <span className="hp-detail-eyebrow">{selectedApp.companyName}</span>
                                <h2>{selectedApp.jobTitle}</h2>
                            </div>
                            <button type="button" className="hp-close-icon" onClick={() => setSelectedApp(null)} aria-label="Close">
                                <FaTimes />
                            </button>
                        </div>

                        <div className="hp-detail-status-row">
                            <Badge variant={(STATUS_META[selectedApp.normalizedStatus] || STATUS_META.pending).variant}>
                                {(STATUS_META[selectedApp.normalizedStatus] || STATUS_META.pending).icon}{' '}
                                {(STATUS_META[selectedApp.normalizedStatus] || STATUS_META.pending).label}
                            </Badge>
                            <span className="hp-detail-date">
                                Applied {new Date(selectedApp.created_at).toLocaleDateString()}
                            </span>
                        </div>

                        {/* Status Timeline */}
                        <div className="hp-detail-section">
                            <h4>Status Timeline</h4>
                            <ol className="hp-timeline">
                                {buildTimelineSteps(selectedApp).map((step, idx) => (
                                    <li key={idx} className={`hp-timeline-item is-${step.state}`}>
                                        <div className="hp-timeline-dot">
                                            {step.state === 'done' && <FaCheck size={9} />}
                                            {step.state === 'rejected' && <FaTimes size={9} />}
                                        </div>
                                        <div className="hp-timeline-body">
                                            <strong>{step.label}</strong>
                                            <span>{step.sub}</span>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>

                        {/* Cover Letter */}
                        <div className="hp-detail-section">
                            <h4>Cover Note</h4>
                            <p className="hp-cover-note">
                                {selectedApp.cover_letter || 'No cover letter was included with this application.'}
                            </p>
                        </div>

                        {/* Resume */}
                        {selectedApp.resume_url && (
                            <div className="hp-detail-section">
                                <h4>Attachment</h4>
                                <a
                                    href={selectedApp.resume_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hp-resume-link"
                                >
                                    <FaFilePdf /> Open Resume PDF
                                </a>
                            </div>
                        )}

                        {/* Project Owner Pipeline Actions */}
                        {isProject && (
                            <div className="hp-detail-section">
                                <h4>Update Pipeline Stage</h4>
                                <div className="hp-pipeline-actions">
                                    <Button
                                        variant={selectedApp.normalizedStatus === 'shortlisted' ? 'primary' : 'outline'}
                                        size="sm"
                                        onClick={() => handleUpdateStatus(selectedApp.id, 'shortlisted')}
                                    >
                                        Shortlist
                                    </Button>
                                    <Button
                                        variant={selectedApp.normalizedStatus === 'hired' ? 'primary' : 'outline'}
                                        size="sm"
                                        onClick={() => handleUpdateStatus(selectedApp.id, 'hired')}
                                    >
                                        Mark Hired
                                    </Button>
                                    <Button
                                        variant="danger"
                                        size="sm"
                                        onClick={() => handleUpdateStatus(selectedApp.id, 'rejected')}
                                    >
                                        Reject
                                    </Button>
                                </div>
                            </div>
                        )}

                        <div className="hp-detail-footer">
                            {selectedApp.job_id && (
                                <Button
                                    variant="outline"
                                    onClick={() => navigate(`/app/jobs/${selectedApp.job_id}`)}
                                >
                                    View Job
                                </Button>
                            )}
                            <Button
                                variant="primary"
                                style={{ flex: 1 }}
                                disabled={chatLoadingId === selectedApp.id || !selectedApp.chatTargetId}
                                onClick={() => handleStartChat(selectedApp)}
                            >
                                <FaComments /> {chatLoadingId === selectedApp.id ? 'Opening...' : 'Message'}
                            </Button>
                        </div>
                    </aside>
                </div>
            )}

            <style>{`
                .hp-apps-page {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }

                .hp-apps-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-apps-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-apps-header h1 {
                    margin: 0;
                    font-size: var(--text-2xl);
                    color: var(--color-text);
                }
                .hp-apps-header p {
                    margin: var(--space-1) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-apps-tabs-wrap {
                    display: flex;
                    align-items: center;
                }

                .hp-apps-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-app-card,
                .hp-app-card-skeleton {
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                    box-shadow: var(--shadow-sm);
                    transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-app-card {
                    cursor: pointer;
                }
                .hp-app-card:hover,
                .hp-app-card.is-selected {
                    border-color: var(--color-primary);
                    transform: translateY(-2px);
                    box-shadow: var(--shadow-md);
                }

                .hp-app-top {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-entity-avatar {
                    width: 44px;
                    height: 44px;
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.15rem;
                    flex-shrink: 0;
                    overflow: hidden;
                }
                .hp-entity-avatar img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-entity-info {
                    flex: 1;
                    min-width: 0;
                }
                .hp-entity-info h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                    line-height: 1.25;
                }
                .hp-entity-sub {
                    display: block;
                    margin-top: 2px;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }

                .hp-app-meta {
                    display: flex;
                    align-items: center;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
                .hp-app-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }
                .hp-resume-tag {
                    color: var(--color-primary);
                    font-weight: 600;
                }

                .hp-app-footer {
                    margin-top: auto;
                    padding-top: var(--space-3);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                }

                /* Detail Drawer */
                .hp-detail-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.78);
                    backdrop-filter: blur(6px);
                    z-index: 120;
                    display: flex;
                    justify-content: flex-end;
                }
                .hp-detail-panel {
                    width: 100%;
                    max-width: 480px;
                    height: 100%;
                    background: var(--color-bg);
                    border-left: 1px solid var(--color-border-strong);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                    overflow-y: auto;
                    box-shadow: var(--shadow-md);
                }
                .hp-detail-head {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-detail-eyebrow {
                    font-size: var(--text-xs);
                    color: var(--color-primary);
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .hp-detail-head h2 {
                    margin: 4px 0 0;
                    font-size: var(--text-xl);
                    color: var(--color-text);
                }
                .hp-close-icon {
                    width: 34px;
                    height: 34px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .hp-close-icon:hover {
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                }
                .hp-detail-status-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                }
                .hp-detail-date {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
                .hp-detail-section {
                    padding-top: var(--space-4);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-detail-section h4 {
                    margin: 0;
                    font-size: var(--text-xs);
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    color: var(--color-text-subtle);
                }

                /* Status Timeline */
                .hp-timeline {
                    list-style: none;
                    margin: 0;
                    padding: 0;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-timeline-item {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                    position: relative;
                }
                .hp-timeline-item:not(:last-child)::after {
                    content: '';
                    position: absolute;
                    left: 9px;
                    top: 22px;
                    bottom: -14px;
                    width: 2px;
                    background: var(--color-border);
                }
                .hp-timeline-item.is-done:not(:last-child)::after {
                    background: var(--color-primary);
                }
                .hp-timeline-dot {
                    width: 20px;
                    height: 20px;
                    border-radius: var(--radius-full);
                    border: 2px solid var(--color-border-strong);
                    background: var(--color-bg);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: var(--color-text);
                    flex-shrink: 0;
                    margin-top: 2px;
                    z-index: 1;
                }
                .hp-timeline-item.is-done .hp-timeline-dot {
                    background: var(--color-primary);
                    border-color: var(--color-primary);
                }
                .hp-timeline-item.is-active .hp-timeline-dot {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 4px var(--color-primary-soft);
                }
                .hp-timeline-item.is-rejected .hp-timeline-dot {
                    background: var(--color-danger);
                    border-color: var(--color-danger);
                }
                .hp-timeline-body {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }
                .hp-timeline-body strong {
                    font-size: var(--text-sm);
                    color: var(--color-text);
                }
                .hp-timeline-body span {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }

                .hp-cover-note {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                    white-space: pre-wrap;
                }
                .hp-resume-link {
                    display: inline-flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-2) var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-primary-border);
                    background: var(--color-primary-soft);
                    color: var(--color-primary);
                    font-size: var(--text-sm);
                    font-weight: 600;
                    width: fit-content;
                }
                .hp-pipeline-actions {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-detail-footer {
                    margin-top: auto;
                    padding-top: var(--space-4);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    gap: var(--space-3);
                    position: sticky;
                    bottom: 0;
                    background: var(--color-bg);
                }

                @media (max-width: 900px) {
                    .hp-apps-grid { grid-template-columns: 1fr; }
                }
            `}</style>
        </div>
    );
};

export default Applications;
