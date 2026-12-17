import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import {
    FaMapMarkerAlt,
    FaTwitter,
    FaGithub,
    FaLinkedin,
    FaBuilding,
    FaDiscord,
    FaGlobe,
    FaUserPlus,
    FaUserCheck,
    FaClock,
    FaTelegram,
    FaShareAlt,
    FaExternalLinkAlt,
    FaBriefcase,
    FaGraduationCap,
    FaPaperPlane,
    FaPen,
    FaArrowRight,
} from 'react-icons/fa';
import Button from '../components/Button';
import Card from '../components/Card';
import Badge from '../components/Badge';
import EmptyState from '../components/EmptyState';
import Skeleton from '../components/Skeleton';
import SEO from '../components/SEO';
import VerificationBadge from '../components/VerificationBadge';
import blucmk from '../assets/blucmk.png';
import goldcmk from '../assets/goldcmk.png';
import { formatSocialLink } from '../utils/socialLinks';

const PublicProfile = () => {
    const { username } = useParams();
    const navigate = useNavigate();
    const { user, loading: authLoading } = useAuth();
    const { showToast } = useToast();

    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState(null);
    const [verification, setVerification] = useState(null);
    const [jobs, setJobs] = useState([]);
    const [error, setError] = useState(null);
    const [followStatus, setFollowStatus] = useState(null); // 'following', 'pending', 'connected', or null
    const [followCounts, setFollowCounts] = useState({ followers: 0, following: 0 });
    const [actionLoading, setActionLoading] = useState(false);

    const fetchProjectJobs = useCallback(async (projectId) => {
        try {
            const { data } = await supabase
                .from('jobs')
                .select('*')
                .eq('project_id', projectId)
                .eq('status', 'open');
            setJobs(data || []);
        } catch (err) {
            console.error('Error fetching jobs:', err);
        }
    }, []);

    const fetchFollowData = useCallback(async (targetId) => {
        try {
            const [{ count: followersCount }, { count: followingCount }] = await Promise.all([
                supabase
                    .from('follows')
                    .select('*', { count: 'exact', head: true })
                    .eq('following_id', targetId)
                    .in('status', ['following', 'connected']),
                supabase
                    .from('follows')
                    .select('*', { count: 'exact', head: true })
                    .eq('follower_id', targetId)
                    .in('status', ['following', 'connected']),
            ]);

            setFollowCounts({ followers: followersCount || 0, following: followingCount || 0 });

            if (user) {
                const { data: followData } = await supabase
                    .from('follows')
                    .select('status')
                    .eq('follower_id', user.id)
                    .eq('following_id', targetId)
                    .maybeSingle();

                setFollowStatus(followData?.status || null);
            }
        } catch (err) {
            console.error('Error fetching follow data:', err);
        }
    }, [user]);

    const fetchPublicProfile = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const { data, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('username', username)
                .single();

            if (profileError) throw profileError;

            if (data) {
                const isProject = data.role === 'project' || (data.services && data.services.trim() !== '');
                const parsedSkills = Array.isArray(data.skills)
                    ? data.skills.map((s) => (typeof s === 'string' ? s.trim() : s)).filter(Boolean)
                    : typeof data.skills === 'string'
                        ? data.skills.split(',').map((s) => s.trim()).filter(Boolean)
                        : [];

                setProfile({
                    ...data,
                    skills: parsedSkills,
                    experience: Array.isArray(data.experience) ? data.experience : [],
                    education: Array.isArray(data.custom_metrics?.education)
                        ? data.custom_metrics.education
                        : [],
                    social_links: data.social_links || {},
                });

                if (isProject) {
                    fetchProjectJobs(data.id);
                    const { data: verifData } = await supabase
                        .from('project_verifications')
                        .select('*')
                        .eq('project_id', data.id)
                        .maybeSingle();
                    setVerification(verifData || null);
                } else {
                    setJobs([]);
                    setVerification(null);
                }

                fetchFollowData(data.id);
            } else {
                setError('Profile not found.');
            }
        } catch (err) {
            console.error('Error fetching public profile:', err);
            setError('Could not load profile. It may not exist or is private.');
        } finally {
            setLoading(false);
        }
    }, [username, fetchProjectJobs, fetchFollowData]);

    useEffect(() => {
        if (username) {
            fetchPublicProfile();
        }
    }, [username, fetchPublicProfile]);

    useEffect(() => {
        if (user && profile?.id) {
            fetchFollowData(profile.id);
        }
    }, [user, profile?.id, fetchFollowData]);

    useEffect(() => {
        if (authLoading || !profile?.id || !supabase) return;
        if (user?.id === profile.id) return;

        const viewKey = `hp_viewed_profile_${profile.id}`;
        if (sessionStorage.getItem(viewKey)) return;

        sessionStorage.setItem(viewKey, '1');
        supabase
            .rpc('increment_profile_views', { target_profile_id: profile.id })
            .then(({ error: rpcErr }) => {
                if (rpcErr) console.error('Error incrementing profile views:', rpcErr);
            });
    }, [authLoading, profile?.id, user?.id]);

    const handleShare = async () => {
        const publicUrl = window.location.href;
        try {
            await navigator.clipboard.writeText(publicUrl);
            showToast('Profile link copied!', 'success');
        } catch {
            showToast('Could not copy link.', 'error');
        }
    };

    const handleFollowAction = async () => {
        if (!user) {
            navigate('/login');
            return;
        }

        if (!profile || user.id === profile.id) return;

        setActionLoading(true);
        try {
            const isProject = profile.role === 'project' || (profile.services && profile.services.trim() !== '');
            const initialStatus = isProject ? 'following' : 'pending';

            if (followStatus) {
                const { error: deleteError } = await supabase
                    .from('follows')
                    .delete()
                    .eq('follower_id', user.id)
                    .eq('following_id', profile.id);

                if (deleteError) throw deleteError;
                setFollowStatus(null);
            } else {
                const { error: upsertError } = await supabase
                    .from('follows')
                    .upsert([{
                        follower_id: user.id,
                        following_id: profile.id,
                        status: initialStatus,
                    }], { onConflict: 'follower_id,following_id' });

                if (upsertError) throw upsertError;
                setFollowStatus(initialStatus);

                const { data: newFollow } = await supabase
                    .from('follows')
                    .select('id')
                    .eq('follower_id', user.id)
                    .eq('following_id', profile.id)
                    .single();

                const senderUsername = user.user_metadata?.username;
                await supabase.from('notifications').insert([{
                    user_id: profile.id,
                    type: initialStatus === 'pending' ? 'application' : 'system',
                    content: `${senderUsername || 'Someone'} ${isProject ? 'started following' : 'wants to connect with'} you.`,
                    link: senderUsername ? `/u/${senderUsername}` : '/app/settings',
                    metadata: initialStatus === 'pending' ? { follow_id: newFollow?.id, follower_id: user.id } : {},
                }]);
            }

            fetchFollowData(profile.id);
        } catch (err) {
            console.error('Error in follow action:', err);
            showToast('Failed to update follow status. Please try again.', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleHireMe = async () => {
        if (!user) {
            navigate('/login');
            return;
        }

        if (!profile || user.id === profile.id) return;

        setActionLoading(true);
        try {
            const { data: existing } = await supabase
                .from('conversations')
                .select('id')
                .or(`and(participant1_id.eq.${user.id},participant2_id.eq.${profile.id}),and(participant1_id.eq.${profile.id},participant2_id.eq.${user.id})`)
                .maybeSingle();

            if (existing) {
                navigate('/app/messages', { state: { conversationId: existing.id } });
            } else {
                const { data: newConv, error: convError } = await supabase
                    .from('conversations')
                    .insert([{
                        participant1_id: user.id,
                        participant2_id: profile.id,
                        last_message: 'Hi, I would like to hire you!',
                    }])
                    .select()
                    .single();

                if (convError) throw convError;

                await supabase.from('messages').insert([{
                    conversation_id: newConv.id,
                    sender_id: user.id,
                    receiver_id: profile.id,
                    content: 'Hi, I would like to hire you!',
                }]);

                navigate('/app/messages', { state: { conversationId: newConv.id } });
            }
        } catch (err) {
            console.error('Error starting chat:', err);
            showToast('Could not start chat. Please try again.', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    if (error) {
        return (
            <div className="hp-public-shell">
                <div className="hp-public-inner" style={{ paddingTop: '48px' }}>
                    <EmptyState
                        icon={<FaBuilding />}
                        title="Profile Unavailable"
                        description={error}
                        actionLabel="Back to Home"
                        onAction={() => navigate('/')}
                    />
                </div>
            </div>
        );
    }

    const isProject = profile?.role === 'project' || (profile?.services && profile?.services.trim() !== '');
    const isOwnProfile = Boolean(user?.id && profile?.id && user.id === profile.id);
    const displayName = profile?.full_name?.trim() || profile?.username || 'Anonymous';
    const servicesList = profile?.services
        ? profile.services.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
    const websiteHref = profile?.website
        ? (/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`)
        : null;

    const metrics = isProject
        ? [
            profile?.tvl ? { label: 'TVL', value: profile.tvl } : null,
            profile?.funding ? { label: 'Funding', value: profile.funding } : null,
            { label: 'Open Roles', value: jobs.length },
            { label: 'Followers', value: followCounts.followers },
            { label: 'Following', value: followCounts.following },
        ].filter(Boolean)
        : [
            { label: 'Experience', value: `${profile?.experience?.length || 0} ${(profile?.experience?.length || 0) === 1 ? 'Role' : 'Roles'}` },
            { label: 'Skills', value: profile?.skills?.length || 0 },
            { label: 'Connections', value: followCounts.followers },
            { label: 'Following', value: followCounts.following },
        ];

    const hasLinks = Boolean(
        websiteHref ||
        profile?.social_links?.twitter ||
        profile?.social_links?.linkedin ||
        profile?.social_links?.telegram ||
        profile?.social_links?.discord ||
        profile?.social_links?.github
    );

    return (
        <div className={`hp-public-shell ${isProject ? 'is-project' : 'is-talent'}`}>
            <SEO
                title={`${displayName} (@${profile?.username || username})`}
                description={profile?.bio || `View ${displayName}'s verified ${isProject ? 'project' : 'talent'} profile on Hiring Plug.`}
                image={profile?.avatar_url || undefined}
                url={`/u/${username}`}
            />

            <div className="hp-public-glow" aria-hidden="true" />

            <div className="hp-public-inner">
                {/* Hero Header Card */}
                <section className="hp-public-hero">
                    {profile?.banner_url && !loading && (
                        <div
                            className="hp-hero-banner"
                            style={{ backgroundImage: `url(${profile.banner_url})` }}
                        >
                            <div className="hp-hero-banner-fade" />
                        </div>
                    )}

                    <div className="hp-hero-body">
                        <div className="hp-hero-identity">
                            <div className={`hp-public-avatar ${isProject ? 'is-project-avatar' : ''}`}>
                                {loading ? (
                                    <Skeleton width="100%" height="100%" circle={!isProject} />
                                ) : profile?.avatar_url ? (
                                    <img src={profile.avatar_url} alt={displayName} />
                                ) : isProject ? (
                                    <FaBuilding />
                                ) : (
                                    displayName.charAt(0).toUpperCase()
                                )}
                            </div>

                            <div className="hp-hero-text">
                                <div className="hp-name-row">
                                    {loading ? (
                                        <Skeleton width="220px" height="2rem" />
                                    ) : (
                                        <>
                                            <h1>{displayName}</h1>
                                            <VerificationBadge
                                                isProject={isProject}
                                                verification={verification}
                                                goldcmkSrc={goldcmk}
                                                blucmkSrc={blucmk}
                                            />
                                            <Badge variant="orange">{isProject ? 'Project' : 'Talent'}</Badge>
                                            {isProject && jobs.length > 0 && (
                                                <Badge variant="success">
                                                    Hiring • {jobs.length} {jobs.length === 1 ? 'Role' : 'Roles'}
                                                </Badge>
                                            )}
                                        </>
                                    )}
                                </div>

                                {loading ? (
                                    <Skeleton width="280px" height="1rem" />
                                ) : (
                                    <p className="hp-headline">
                                        {profile?.primary_skill || (isProject ? 'Web3 Project' : 'Web3 Professional')}
                                        {profile?.username ? ` • @${profile.username}` : ''}
                                    </p>
                                )}

                                <div className="hp-meta-strip">
                                    {loading ? (
                                        <Skeleton width="180px" height="0.9rem" />
                                    ) : (
                                        <>
                                            <span>
                                                <FaMapMarkerAlt /> {profile?.location || 'Remote'}
                                            </span>
                                            <span>
                                                {followCounts.followers} {isProject ? 'Followers' : 'Connections'}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="hp-hero-actions">
                            {loading ? (
                                <Skeleton width="210px" height="40px" borderRadius="8px" />
                            ) : (
                                <>
                                    {isOwnProfile ? (
                                        <Button variant="primary" size="sm" onClick={() => navigate('/app/profile')}>
                                            <FaPen size={11} /> Edit Profile
                                        </Button>
                                    ) : isProject ? (
                                        websiteHref && (
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                onClick={() => window.open(websiteHref, '_blank', 'noopener,noreferrer')}
                                            >
                                                Visit Website <FaExternalLinkAlt size={11} />
                                            </Button>
                                        )
                                    ) : (
                                        <Button variant="primary" size="sm" onClick={handleHireMe} disabled={actionLoading}>
                                            <FaPaperPlane size={11} /> {actionLoading ? 'Opening...' : 'Hire Me'}
                                        </Button>
                                    )}

                                    {!isOwnProfile && (
                                        <Button
                                            variant={followStatus ? 'outline' : 'secondary'}
                                            size="sm"
                                            onClick={handleFollowAction}
                                            disabled={actionLoading}
                                        >
                                            {actionLoading ? (
                                                '...'
                                            ) : followStatus === 'following' ? (
                                                <><FaUserCheck size={12} /> Following</>
                                            ) : followStatus === 'pending' ? (
                                                <><FaClock size={12} /> Pending</>
                                            ) : followStatus === 'connected' ? (
                                                <><FaUserCheck size={12} /> Connected</>
                                            ) : isProject ? (
                                                <><FaUserPlus size={12} /> Follow</>
                                            ) : (
                                                <><FaUserPlus size={12} /> Connect</>
                                            )}
                                        </Button>
                                    )}

                                    <Button variant="outline" size="sm" onClick={handleShare} title="Copy public profile link">
                                        <FaShareAlt size={11} /> Share
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Metrics Strip */}
                    <div className="hp-metrics-strip">
                        {loading
                            ? [1, 2, 3, 4].map((i) => (
                                <div key={i} className="hp-metric-tile">
                                    <Skeleton width="48px" height="1.35rem" />
                                    <Skeleton width="72px" height="0.75rem" />
                                </div>
                            ))
                            : metrics.map((m) => (
                                <div key={m.label} className="hp-metric-tile">
                                    <span className="hp-metric-value">{m.value}</span>
                                    <span className="hp-metric-label">{m.label}</span>
                                </div>
                            ))}
                    </div>
                </section>

                {/* 2-Column Content Grid */}
                <div className="hp-public-grid">
                    {/* Sidebar Column */}
                    <div className="hp-public-col">
                        <Card title={isProject ? 'About Project' : 'About'} interactive={false}>
                            {loading ? (
                                <Skeleton height="84px" />
                            ) : (
                                <div className="hp-about-content">
                                    <p className="hp-bio-text">
                                        {profile?.bio || 'No bio provided yet.'}
                                    </p>
                                    <div className="hp-about-meta">
                                        <span>
                                            <FaMapMarkerAlt /> {profile?.location || 'Remote'}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </Card>

                        <Card title={isProject ? 'Services & Focus' : 'Skills'} interactive={false}>
                            {loading ? (
                                <div className="hp-badges-wrap">
                                    {[1, 2, 3, 4].map((i) => (
                                        <Skeleton key={i} width="72px" height="24px" borderRadius="8px" />
                                    ))}
                                </div>
                            ) : isProject ? (
                                servicesList.length > 0 ? (
                                    <div className="hp-badges-wrap">
                                        {servicesList.map((service) => (
                                            <Badge key={service} variant="orange">{service}</Badge>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="hp-muted">No services listed yet.</p>
                                )
                            ) : profile?.skills?.length > 0 ? (
                                <div className="hp-badges-wrap">
                                    {profile.skills.map((skill, idx) => (
                                        <Badge key={`${skill}-${idx}`} variant="orange">{skill}</Badge>
                                    ))}
                                </div>
                            ) : (
                                <p className="hp-muted">No skills listed yet.</p>
                            )}
                        </Card>

                        <Card title="Links & Socials" interactive={false}>
                            {loading ? (
                                <Skeleton height="42px" />
                            ) : hasLinks ? (
                                <div className="hp-links-list">
                                    {websiteHref && (
                                        <a href={websiteHref} target="_blank" rel="noreferrer" className="hp-link-item">
                                            <FaGlobe /> {profile.website.replace(/^https?:\/\//i, '')}
                                        </a>
                                    )}
                                    {profile?.social_links?.twitter && (
                                        <a
                                            href={formatSocialLink(profile.social_links.twitter, 'twitter')}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="hp-link-item"
                                        >
                                            <FaTwitter /> Twitter / X
                                        </a>
                                    )}
                                    {profile?.social_links?.linkedin && (
                                        <a
                                            href={formatSocialLink(profile.social_links.linkedin, 'linkedin')}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="hp-link-item"
                                        >
                                            <FaLinkedin /> LinkedIn
                                        </a>
                                    )}
                                    {profile?.social_links?.telegram && (
                                        <a
                                            href={formatSocialLink(profile.social_links.telegram, 'telegram')}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="hp-link-item"
                                        >
                                            <FaTelegram /> Telegram
                                        </a>
                                    )}
                                    {profile?.social_links?.discord && (
                                        <a
                                            href={formatSocialLink(profile.social_links.discord, 'discord')}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="hp-link-item"
                                        >
                                            <FaDiscord /> Discord
                                        </a>
                                    )}
                                    {profile?.social_links?.github && (
                                        <a
                                            href={formatSocialLink(profile.social_links.github, 'github')}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="hp-link-item"
                                        >
                                            <FaGithub /> GitHub
                                        </a>
                                    )}
                                </div>
                            ) : (
                                <p className="hp-muted">No links added yet.</p>
                            )}
                        </Card>
                    </div>

                    {/* Main Content Column */}
                    <div className="hp-public-col">
                        {isProject ? (
                            <Card
                                title="Active Roles"
                                subtitle="Open positions currently hiring"
                                interactive={false}
                                action={<Badge variant="orange">{jobs.length} Open</Badge>}
                            >
                                {loading ? (
                                    <Skeleton height="140px" />
                                ) : jobs.length === 0 ? (
                                    <EmptyState
                                        icon={<FaBriefcase />}
                                        title="No active roles"
                                        description="This project doesn't have any open positions right now. Follow them to stay updated."
                                    />
                                ) : (
                                    <div className="hp-jobs-stack">
                                        {jobs.map((job) => (
                                            <div
                                                key={job.id}
                                                className="hp-job-row"
                                                onClick={() => navigate(`/jobs/${job.id}`)}
                                            >
                                                <div className="hp-job-row-top">
                                                    <div className="hp-job-title-wrap">
                                                        <h4>{job.title}</h4>
                                                        <div className="hp-job-badges">
                                                            {job.type && <Badge variant="orange">{job.type}</Badge>}
                                                            {job.category && <Badge variant="default">{job.category}</Badge>}
                                                            {job.location && (
                                                                <span className="hp-job-loc">
                                                                    <FaMapMarkerAlt size={11} /> {job.location}
                                                                </span>
                                                            )}
                                                            {job.salary && (
                                                                <span className="hp-job-salary">{job.salary}</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigate(`/jobs/${job.id}`);
                                                        }}
                                                    >
                                                        Apply <FaArrowRight size={10} />
                                                    </Button>
                                                </div>
                                                {job.description && (
                                                    <p className="hp-job-desc">
                                                        {job.description.length > 220
                                                            ? `${job.description.substring(0, 220)}...`
                                                            : job.description}
                                                    </p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>
                        ) : (
                            <>
                                <Card
                                    title="Experience"
                                    interactive={false}
                                    action={
                                        !loading && profile?.experience?.length > 0 ? (
                                            <Badge variant="default">{profile.experience.length}</Badge>
                                        ) : null
                                    }
                                >
                                    {loading ? (
                                        <Skeleton height="140px" />
                                    ) : profile?.experience?.length > 0 ? (
                                        <div className="hp-timeline-cards">
                                            {profile.experience.map((exp, i) => (
                                                <div key={i} className="hp-exp-row">
                                                    <div className="hp-exp-icon">
                                                        <FaBriefcase size={14} />
                                                    </div>
                                                    <div className="hp-exp-content">
                                                        <h4>{exp.title}</h4>
                                                        <span className="hp-exp-meta">
                                                            {exp.company}
                                                            {exp.duration ? ` • ${exp.duration}` : ''}
                                                        </span>
                                                        {exp.description && <p>{exp.description}</p>}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="hp-muted">No experience listed yet.</p>
                                    )}
                                </Card>

                                <Card
                                    title="Education"
                                    interactive={false}
                                    action={
                                        !loading && profile?.education?.length > 0 ? (
                                            <Badge variant="default">{profile.education.length}</Badge>
                                        ) : null
                                    }
                                >
                                    {loading ? (
                                        <Skeleton height="96px" />
                                    ) : profile?.education?.length > 0 ? (
                                        <div className="hp-timeline-cards">
                                            {profile.education.map((edu, i) => (
                                                <div key={i} className="hp-exp-row">
                                                    <div className="hp-exp-icon">
                                                        <FaGraduationCap size={15} />
                                                    </div>
                                                    <div className="hp-exp-content">
                                                        <h4>{edu.degree || 'Degree'}</h4>
                                                        <span className="hp-exp-meta">
                                                            {edu.school}
                                                            {edu.dates ? ` • ${edu.dates}` : ''}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="hp-muted">No education listed yet.</p>
                                    )}
                                </Card>
                            </>
                        )}
                    </div>
                </div>
            </div>

            <style>{`
                .hp-public-shell {
                    position: relative;
                    min-height: 85vh;
                    padding: 96px var(--space-5) var(--space-8);
                    background: var(--color-bg);
                    overflow-x: hidden;
                }

                .hp-public-glow {
                    position: absolute;
                    top: 0;
                    left: 50%;
                    transform: translateX(-50%);
                    width: 100%;
                    max-width: 1100px;
                    height: 360px;
                    background: radial-gradient(ellipse 70% 55% at 50% 0%, rgba(237, 80, 0, 0.14), transparent 72%);
                    pointer-events: none;
                    z-index: 0;
                }

                .hp-public-inner {
                    position: relative;
                    z-index: 1;
                    max-width: 1120px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-6);
                }

                /* Hero Header Card */
                .hp-public-hero {
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    overflow: hidden;
                    box-shadow: var(--shadow-md);
                }

                .hp-hero-banner {
                    height: 140px;
                    background-size: cover;
                    background-position: center;
                    position: relative;
                    border-bottom: 1px solid var(--color-border);
                }

                .hp-hero-banner-fade {
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.15) 0%, rgba(0, 0, 0, 0.85) 100%);
                }

                .hp-hero-body {
                    padding: var(--space-6);
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: var(--space-6);
                    flex-wrap: wrap;
                }

                .hp-hero-identity {
                    display: flex;
                    align-items: center;
                    gap: var(--space-5);
                    flex-wrap: wrap;
                }

                .hp-public-avatar {
                    width: 88px;
                    height: 88px;
                    border-radius: var(--radius-full);
                    background: var(--color-primary-soft);
                    border: 2px solid var(--color-border-strong);
                    color: var(--color-primary);
                    font-size: 2rem;
                    font-weight: 800;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    flex-shrink: 0;
                    box-shadow: var(--shadow-sm);
                }

                .hp-public-avatar.is-project-avatar {
                    border-radius: 18px;
                }

                .hp-public-avatar img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .hp-hero-text {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }

                .hp-name-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }

                .hp-name-row h1 {
                    margin: 0;
                    font-size: var(--text-2xl);
                    font-weight: 800;
                    color: var(--color-text);
                    letter-spacing: -0.02em;
                }

                .hp-verified-icon {
                    width: 18px;
                    height: 18px;
                    object-fit: contain;
                }

                .hp-headline {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }

                .hp-meta-strip {
                    display: flex;
                    align-items: center;
                    gap: var(--space-4);
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    flex-wrap: wrap;
                }

                .hp-meta-strip span {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }

                .hp-hero-actions {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }

                /* Metrics Strip */
                .hp-metrics-strip {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
                    border-top: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }

                .hp-metric-tile {
                    padding: var(--space-4) var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    border-right: 1px solid var(--color-border);
                }

                .hp-metric-tile:last-child {
                    border-right: none;
                }

                .hp-metric-value {
                    font-size: var(--text-lg);
                    font-weight: 800;
                    color: var(--color-text);
                }

                .hp-metric-label {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    font-weight: 600;
                }

                /* 2-Column Content Grid */
                .hp-public-grid {
                    display: grid;
                    grid-template-columns: 360px minmax(0, 1fr);
                    gap: var(--space-5);
                    align-items: start;
                }

                .hp-public-col {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }

                .hp-about-content {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }

                .hp-bio-text {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.65;
                    white-space: pre-wrap;
                }

                .hp-about-meta {
                    padding-top: var(--space-3);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-3);
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }

                .hp-about-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }

                .hp-muted {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-subtle);
                }

                .hp-badges-wrap {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }

                .hp-links-list {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }

                .hp-link-item {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: var(--space-2) var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    font-size: var(--text-xs);
                    font-weight: 600;
                    transition: border-color 0.15s ease, color 0.15s ease;
                }

                .hp-link-item:hover {
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                }

                /* Talent Experience & Education Rows */
                .hp-timeline-cards {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }

                .hp-exp-row {
                    display: flex;
                    gap: var(--space-3);
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }

                .hp-exp-icon {
                    width: 36px;
                    height: 36px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }

                .hp-exp-content {
                    min-width: 0;
                }

                .hp-exp-content h4 {
                    margin: 0 0 2px;
                    font-size: var(--text-base);
                    color: var(--color-text);
                }

                .hp-exp-meta {
                    display: block;
                    font-size: var(--text-xs);
                    color: var(--color-primary);
                    font-weight: 600;
                }

                .hp-exp-content p {
                    margin: var(--space-2) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.55;
                    white-space: pre-wrap;
                }

                /* Project Jobs Stack */
                .hp-jobs-stack {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }

                .hp-job-row {
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    cursor: pointer;
                    transition: border-color 0.18s ease, transform 0.18s ease;
                }

                .hp-job-row:hover {
                    border-color: var(--color-primary-border);
                    transform: translateY(-1px);
                }

                .hp-job-row-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-4);
                }

                .hp-job-title-wrap h4 {
                    margin: 0 0 var(--space-2);
                    font-size: var(--text-base);
                    color: var(--color-text);
                }

                .hp-job-badges {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }

                .hp-job-loc {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }

                .hp-job-salary {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-success);
                }

                .hp-job-desc {
                    margin: var(--space-3) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.55;
                }

                @media (max-width: 900px) {
                    .hp-public-grid {
                        grid-template-columns: 1fr;
                    }
                    .hp-hero-actions {
                        width: 100%;
                    }
                }

                @media (max-width: 640px) {
                    .hp-public-shell {
                        padding: 84px var(--space-3) var(--space-6);
                    }
                    .hp-hero-body {
                        padding: var(--space-4);
                    }
                    .hp-public-avatar {
                        width: 72px;
                        height: 72px;
                    }
                    .hp-metric-tile {
                        border-bottom: 1px solid var(--color-border);
                    }
                    .hp-job-row-top {
                        flex-direction: column;
                    }
                }
            `}</style>
        </div>
    );
};

export default PublicProfile;
