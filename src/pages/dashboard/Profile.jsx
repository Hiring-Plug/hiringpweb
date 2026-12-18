import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { supabase } from '../../supabaseClient';
import { extractCvText } from '../../utils/cvExtractor';
import { calculateProfileCompletion } from '../../utils/profileCompletion';
import { formatSocialLink } from '../../utils/socialLinks';
import Button from '../../components/Button';
import Card from '../../components/Card';
import Badge from '../../components/Badge';
import Skeleton from '../../components/Skeleton';
import VerificationBadge from '../../components/VerificationBadge';
import ProjectVerificationCard from '../../components/ProjectVerificationCard';
import BdProfile from './BdProfile';
import { FaShieldAlt } from 'react-icons/fa';
import {
    FaMapMarkerAlt,
    FaLink,
    FaTwitter,
    FaLinkedin,
    FaPen,
    FaGlobe,
    FaCheckCircle,
    FaBuilding,
    FaDiscord,
    FaShareAlt,
    FaTelegram,
    FaPlus,
    FaTimes,
    FaTrash,
    FaCloudUploadAlt,
    FaSpinner,
    FaGraduationCap,
    FaBriefcase,
    FaFileAlt,
    FaCamera,
} from 'react-icons/fa';
import { useNavigate, useSearchParams } from 'react-router-dom';
import blucmk from '../../assets/blucmk.png';
import goldcmk from '../../assets/goldcmk.png';

const EMPTY_PROFILE = {
    username: '',
    full_name: '',
    primary_skill: '',
    location: '',
    bio: '',
    website: '',
    avatar_url: '',
    banner_url: '',
    skills: [],
    experience: [],
    education: [],
    services: '',
    tvl: '',
    funding: '',
    stage: '',
    team_size: '',
    social_links: {
        twitter: '',
        linkedin: '',
        telegram: '',
        discord: '',
    },
    custom_metrics: {},
};

const STAGE_OPTIONS = [
    'Idea / Pre-seed',
    'MVP / Testnet',
    'Live / Mainnet',
    'Growth / Scaling',
];

const TEAM_SIZE_OPTIONS = [
    '1-5',
    '6-15',
    '16-50',
    '51-200',
    '200+',
];

const Profile = () => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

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
    const [savingSection, setSavingSection] = useState(null);
    const [profile, setProfile] = useState(EMPTY_PROFILE);
    const [followCounts, setFollowCounts] = useState({ followers: 0, following: 0 });
    const [jobs, setJobs] = useState([]);
    const [verification, setVerification] = useState(null);

    // Inline editing state: 'about' | 'skills' | 'experience' | 'education' | 'links' | 'metrics' | null
    const [editingSection, setEditingSection] = useState(null);
    const [draftAbout, setDraftAbout] = useState({ username: '', full_name: '', primary_skill: '', location: '', bio: '' });
    const [draftSkills, setDraftSkills] = useState([]);
    const [skillInput, setSkillInput] = useState('');
    const [draftServices, setDraftServices] = useState('');
    const [draftExperience, setDraftExperience] = useState([]);
    const [draftEducation, setDraftEducation] = useState([]);
    const [draftLinks, setDraftLinks] = useState({ website: '', twitter: '', linkedin: '', telegram: '', discord: '' });
    const [draftMetrics, setDraftMetrics] = useState({ stage: '', team_size: '', funding: '', tvl: '' });

    const avatarInputRef = useRef(null);
    const aboutSectionRef = useRef(null);
    const skillsSectionRef = useRef(null);
    const linksSectionRef = useRef(null);
    const metricsSectionRef = useRef(null);
    const autoOpenedMissingRef = useRef(false);

    // Avatar upload
    const [uploadingAvatar, setUploadingAvatar] = useState(false);

    // Re-upload CV modal & review state
    const [cvModalOpen, setCvModalOpen] = useState(false);
    const [cvFileName, setCvFileName] = useState('');
    const [parsingCv, setParsingCv] = useState(false);
    const [cvParseError, setCvParseError] = useState(null);
    const [parsedCvDraft, setParsedCvDraft] = useState(null);
    const [cvDraftSkillInput, setCvDraftSkillInput] = useState('');

    const fetchProfileData = useCallback(async () => {
        if (!user?.id || !supabase) {
            setLoading(false);
            return;
        }
        try {
            const [{ data: profileRow }, { count: followersCount }, { count: followingCount }] = await Promise.all([
                supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
                supabase
                    .from('follows')
                    .select('*', { count: 'exact', head: true })
                    .eq('following_id', user.id)
                    .in('status', ['following', 'connected']),
                supabase
                    .from('follows')
                    .select('*', { count: 'exact', head: true })
                    .eq('follower_id', user.id)
                    .in('status', ['following', 'connected']),
            ]);

            setFollowCounts({ followers: followersCount || 0, following: followingCount || 0 });

            if (profileRow?.active_profile && profileRow.active_profile !== activeProfile) {
                setActiveProfile(profileRow.active_profile);
            }

            const parsedSkills = Array.isArray(profileRow?.skills)
                ? profileRow.skills
                : typeof profileRow?.skills === 'string'
                    ? profileRow.skills.split(',').map((s) => s.trim()).filter(Boolean)
                    : [];

            setProfile({
                ...EMPTY_PROFILE,
                username: profileRow?.username || user.user_metadata?.username || '',
                full_name: profileRow?.full_name || user.user_metadata?.full_name || '',
                primary_skill: profileRow?.primary_skill || user.user_metadata?.primary_skill || '',
                location: profileRow?.location || user.user_metadata?.location || '',
                bio: profileRow?.bio || '',
                website: profileRow?.website || '',
                avatar_url: profileRow?.avatar_url || '',
                banner_url: profileRow?.banner_url || '',
                skills: parsedSkills,
                experience: Array.isArray(profileRow?.experience) ? profileRow.experience : [],
                education: Array.isArray(profileRow?.custom_metrics?.education)
                    ? profileRow.custom_metrics.education
                    : [],
                services: profileRow?.services || '',
                tvl: profileRow?.tvl || '',
                funding: profileRow?.funding || '',
                stage: profileRow?.custom_metrics?.stage || '',
                team_size: profileRow?.custom_metrics?.team_size || '',
                social_links: {
                    twitter: profileRow?.social_links?.twitter || '',
                    linkedin: profileRow?.social_links?.linkedin || '',
                    telegram: profileRow?.social_links?.telegram || '',
                    discord: profileRow?.social_links?.discord || '',
                },
                custom_metrics: profileRow?.custom_metrics || {},
            });

            if (isProject) {
                const [{ data: projectJobs }, { data: verifData }] = await Promise.all([
                    supabase
                        .from('jobs')
                        .select('id, title, type, location')
                        .eq('project_id', user.id)
                        .eq('status', 'open'),
                    supabase
                        .from('project_verifications')
                        .select('*')
                        .eq('project_id', user.id)
                        .maybeSingle(),
                ]);
                setJobs(projectJobs || []);
                setVerification(verifData || null);
            }
        } catch (err) {
            console.error('Error loading profile:', err);
        } finally {
            setLoading(false);
        }
    }, [user, isProject]);

    useEffect(() => {
        fetchProfileData();
        const onProfileUpdated = () => fetchProfileData();
        window.addEventListener('hp-profile-updated', onProfileUpdated);
        return () => window.removeEventListener('hp-profile-updated', onProfileUpdated);
    }, [fetchProfileData]);

    const saveProfileUpdates = async (sectionName, dbPatch, nextLocalState, metaPatch = null) => {
        if (!user?.id || !supabase) return;
        setSavingSection(sectionName);
        try {
            const payload = {
                id: user.id,
                role,
                ...dbPatch,
                updated_at: new Date().toISOString(),
            };
            const { error } = await supabase.from('profiles').upsert(payload, { onConflict: 'id' });
            if (error) throw error;

            if (metaPatch) {
                await supabase.auth.updateUser({ data: metaPatch });
            }

            setProfile((prev) => ({ ...prev, ...nextLocalState }));
            setEditingSection(null);
            window.dispatchEvent(new CustomEvent('hp-profile-updated'));
            showToast('Profile updated!', 'success');
        } catch (err) {
            showToast(err.message || 'Could not save changes.', 'error');
        } finally {
            setSavingSection(null);
        }
    };

    const handleAvatarUpload = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !user?.id || !supabase) return;
        try {
            setUploadingAvatar(true);
            const ext = file.name.split('.').pop();
            const filePath = `${user.id}/${Date.now()}.${ext}`;
            const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, file);
            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
            await saveProfileUpdates('avatar', { avatar_url: publicUrl }, { avatar_url: publicUrl }, { avatar_url: publicUrl });
        } catch (err) {
            showToast(err.message || 'Image upload failed.', 'error');
        } finally {
            setUploadingAvatar(false);
        }
    };

    // Open inline editors
    const openAboutEdit = useCallback(() => {
        setDraftAbout({
            username: profile.username,
            full_name: profile.full_name,
            primary_skill: profile.primary_skill,
            location: profile.location,
            bio: profile.bio,
        });
        setEditingSection('about');
    }, [profile.username, profile.full_name, profile.primary_skill, profile.location, profile.bio]);

    const openSkillsEdit = useCallback(() => {
        setDraftSkills([...profile.skills]);
        setDraftServices(profile.services);
        setSkillInput('');
        setEditingSection('skills');
    }, [profile.skills, profile.services]);

    const openExperienceEdit = useCallback(() => {
        setDraftExperience(profile.experience.map((e) => ({ ...e })));
        setEditingSection('experience');
    }, [profile.experience]);

    const openEducationEdit = () => {
        setDraftEducation(profile.education.map((e) => ({ ...e })));
        setEditingSection('education');
    };

    const openLinksEdit = useCallback(() => {
        setDraftLinks({
            website: profile.website,
            twitter: profile.social_links.twitter,
            linkedin: profile.social_links.linkedin,
            telegram: profile.social_links.telegram,
            discord: profile.social_links.discord,
        });
        setEditingSection('links');
    }, [profile.website, profile.social_links]);

    const openMetricsEdit = useCallback(() => {
        setDraftMetrics({
            stage: profile.stage || profile.custom_metrics?.stage || '',
            team_size: profile.team_size || profile.custom_metrics?.team_size || '',
            funding: profile.funding || '',
            tvl: profile.tvl || '',
        });
        setEditingSection('metrics');
    }, [profile.stage, profile.team_size, profile.custom_metrics, profile.funding, profile.tvl]);

    const handleShare = () => {
        if (!profile.username) return;
        const publicUrl = `${window.location.origin}/u/${profile.username}`;
        navigator.clipboard.writeText(publicUrl);
        showToast('Public profile link copied!', 'success');
    };

    // CV Re-upload Flow (reusing cvExtractor + parse-cv + editable review step)
    const handleCvFileChange = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !supabase) return;

        setCvFileName(file.name);
        setCvParseError(null);
        setParsedCvDraft(null);
        setParsingCv(true);

        try {
            const extractedText = await extractCvText(file);
            const { data, error: fnError } = await supabase.functions.invoke('parse-cv', {
                body: { text: extractedText },
            });
            if (fnError || data?.error || !data?.parsed) {
                throw new Error('cv parsing service temporarily unavailable');
            }
            setParsedCvDraft({
                skills: Array.isArray(data.parsed.skills) ? data.parsed.skills : [],
                experience: Array.isArray(data.parsed.experience) ? data.parsed.experience : [],
                education: Array.isArray(data.parsed.education) ? data.parsed.education : [],
            });
        } catch {
            setCvParseError('cv parsing service temporarily unavailable');
        } finally {
            setParsingCv(false);
        }
    };

    const handleConfirmCvRefresh = async () => {
        if (!parsedCvDraft) return;
        const mergedSkills = [...profile.skills];
        for (const s of parsedCvDraft.skills) {
            if (s.trim() && !mergedSkills.some((x) => x.toLowerCase() === s.trim().toLowerCase())) {
                mergedSkills.push(s.trim());
            }
        }
        const nextExp = parsedCvDraft.experience.length > 0 ? parsedCvDraft.experience : profile.experience;
        const nextEdu = parsedCvDraft.education.length > 0 ? parsedCvDraft.education : profile.education;
        const nextMetrics = { ...profile.custom_metrics, education: nextEdu };

        await saveProfileUpdates(
            'cv',
            { skills: mergedSkills, experience: nextExp, custom_metrics: nextMetrics },
            { skills: mergedSkills, experience: nextExp, education: nextEdu, custom_metrics: nextMetrics },
        );
        setCvModalOpen(false);
        setParsedCvDraft(null);
        setCvFileName('');
    };

    const { percentage: completionPct, missingFields } = calculateProfileCompletion(profile, role);

    const handleMissingItemClick = useCallback((label) => {
        const lower = label.toLowerCase();
        const scrollToRef = (ref) => {
            setTimeout(() => {
                ref?.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 60);
        };

        if (lower.includes('logo') || lower.includes('avatar')) {
            avatarInputRef.current?.click();
        } else if (lower.includes('stage') || lower.includes('team size') || lower.includes('funding') || lower.includes('tvl')) {
            openMetricsEdit();
            scrollToRef(metricsSectionRef);
        } else if (lower.includes('name') || lower.includes('handle') || lower.includes('location') || lower.includes('country') || lower.includes('headline') || lower.includes('bio') || lower.includes('category') || lower.includes('about')) {
            openAboutEdit();
            scrollToRef(aboutSectionRef);
        } else if (lower.includes('skill') || lower.includes('service')) {
            openSkillsEdit();
            scrollToRef(skillsSectionRef);
        } else if (lower.includes('experience')) {
            openExperienceEdit();
        } else if (lower.includes('link') || lower.includes('website')) {
            openLinksEdit();
            scrollToRef(linksSectionRef);
        }
    }, [openMetricsEdit, openAboutEdit, openSkillsEdit, openExperienceEdit, openLinksEdit]);

    // When arriving via "Complete Profile →" (/app/profile?complete=1), open the first missing item directly
    useEffect(() => {
        if (loading || autoOpenedMissingRef.current) return;
        if (searchParams.get('complete') === '1' && missingFields.length > 0) {
            autoOpenedMissingRef.current = true;
            handleMissingItemClick(missingFields[0]);
            setSearchParams({}, { replace: true });
        }
    }, [loading, searchParams, missingFields, handleMissingItemClick, setSearchParams]);

    if (isBd) {
        return <BdProfile />;
    }

    const displayName = profile.full_name || profile.username || 'Member';

    return (
        <div className="hp-profile-page">
            {/* Header Card */}
            <section className="hp-profile-header-card">
                <div className="hp-profile-identity">
                    <label className="hp-avatar-box" title="Change avatar">
                        {loading ? (
                            <Skeleton width="84px" height="84px" circle />
                        ) : profile.avatar_url ? (
                            <img src={profile.avatar_url} alt={displayName} />
                        ) : isProject ? (
                            <FaBuilding />
                        ) : (
                            displayName.charAt(0).toUpperCase()
                        )}
                        <span className="hp-avatar-overlay">
                            {uploadingAvatar ? <FaSpinner className="spin" size={14} /> : <FaCamera size={14} />}
                        </span>
                        <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} disabled={uploadingAvatar} hidden />
                    </label>

                    <div className="hp-identity-text">
                        <div className="hp-name-row">
                            {loading ? (
                                <Skeleton width="200px" height="1.75rem" />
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
                                </>
                            )}
                        </div>

                        {loading ? (
                            <Skeleton width="260px" height="1rem" />
                        ) : (
                            <p className="hp-headline">
                                {profile.primary_skill || (isProject ? 'Web3 Project' : 'Add your headline')}
                                {profile.username ? ` • @${profile.username}` : ''}
                            </p>
                        )}

                        <div className="hp-meta-strip">
                            <span><FaMapMarkerAlt /> {profile.location || 'Add location'}</span>
                            <span>{followCounts.followers} {isProject ? 'Followers' : 'Connections'}</span>
                        </div>
                    </div>
                </div>

                <div className="hp-header-right">
                    <div className="hp-completion-box">
                        <div className="hp-completion-row">
                            <span>Profile Completion</span>
                            <strong>{completionPct}%</strong>
                        </div>
                        <div className="hp-completion-track">
                            <div className="hp-completion-fill" style={{ width: `${completionPct}%` }} />
                        </div>
                    </div>

                    <div className="hp-header-btns">
                        {!isProject && (
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => {
                                    setCvParseError(null);
                                    setParsedCvDraft(null);
                                    setCvModalOpen(true);
                                }}
                            >
                                <FaCloudUploadAlt /> Re-upload CV to refresh skills
                            </Button>
                        )}
                        {profile.username && (
                            <Button variant="secondary" size="sm" onClick={handleShare}>
                                <FaShareAlt /> Share
                            </Button>
                        )}
                    </div>
                </div>
            </section>

            {/* Friendly Verification Prompt for Unverified Projects */}
            {isProject && !loading && verification?.status !== 'verified' && (
                <Card interactive={false} style={{ borderColor: 'var(--color-primary-border)', background: 'var(--color-primary-soft)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                            <FaShieldAlt style={{ color: 'var(--color-primary)', flexShrink: 0 }} size={18} />
                            <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                                Your profile is live. Verify it to earn a badge and build trust with talent.
                            </span>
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

            {/* Main 2-Column Layout */}
            <div className="hp-profile-grid">
                {/* Left Column */}
                <div className="hp-profile-col">
                    {/* Missing Items Checklist (when < 100%) */}
                    {!loading && missingFields.length > 0 && (
                        <Card
                            title="Complete Your Profile"
                            subtitle="Finish these items to raise your completion score"
                            interactive={false}
                            action={<Badge variant="orange">{missingFields.length} left</Badge>}
                        >
                            <ul className="hp-checklist">
                                {missingFields.map((item) => (
                                    <li key={item}>
                                        <button type="button" className="hp-check-item" onClick={() => handleMissingItemClick(item)}>
                                            <span className="hp-check-circle" />
                                            <span>Add {item}</span>
                                            <span className="hp-check-cta">Fix →</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}

                    {/* About Section */}
                    <div ref={aboutSectionRef}>
                    <Card
                        title={isProject ? 'About Project' : 'About'}
                        interactive={false}
                        action={
                            editingSection !== 'about' && (
                                <Button variant="ghost" size="sm" onClick={openAboutEdit}>
                                    <FaPen size={11} /> Edit
                                </Button>
                            )
                        }
                    >
                        {loading ? (
                            <Skeleton height="72px" />
                        ) : editingSection === 'about' ? (
                            <div className="hp-inline-form">
                                <div className="hp-inline-grid">
                                    <div className="hp-field">
                                        <label>{isProject ? 'Project Name' : 'Full Name'}</label>
                                        <input
                                            value={draftAbout.full_name}
                                            onChange={(e) => setDraftAbout({ ...draftAbout, full_name: e.target.value })}
                                        />
                                    </div>
                                    <div className="hp-field">
                                        <label>{isProject ? 'Category' : 'Headline'}</label>
                                        <input
                                            value={draftAbout.primary_skill}
                                            onChange={(e) => setDraftAbout({ ...draftAbout, primary_skill: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="hp-inline-grid">
                                    <div className="hp-field">
                                        <label>Handle</label>
                                        <input
                                            value={draftAbout.username}
                                            onChange={(e) => setDraftAbout({ ...draftAbout, username: e.target.value })}
                                            placeholder="yourhandle"
                                        />
                                    </div>
                                    <div className="hp-field">
                                        <label>Location / Country</label>
                                        <input
                                            value={draftAbout.location}
                                            onChange={(e) => setDraftAbout({ ...draftAbout, location: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="hp-field">
                                    <label>Bio</label>
                                    <textarea
                                        rows={3}
                                        value={draftAbout.bio}
                                        onChange={(e) => setDraftAbout({ ...draftAbout, bio: e.target.value })}
                                    />
                                </div>
                                <div className="hp-inline-actions">
                                    <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        disabled={savingSection === 'about'}
                                        onClick={() =>
                                            saveProfileUpdates('about', {
                                                username: draftAbout.username.trim(),
                                                full_name: draftAbout.full_name,
                                                primary_skill: draftAbout.primary_skill,
                                                location: draftAbout.location,
                                                bio: draftAbout.bio,
                                            }, {
                                                username: draftAbout.username.trim(),
                                                full_name: draftAbout.full_name,
                                                primary_skill: draftAbout.primary_skill,
                                                location: draftAbout.location,
                                                bio: draftAbout.bio,
                                            }, {
                                                username: draftAbout.username.trim(),
                                                full_name: draftAbout.full_name,
                                                primary_skill: draftAbout.primary_skill,
                                                location: draftAbout.location,
                                            })
                                        }
                                    >
                                        {savingSection === 'about' ? 'Saving...' : 'Save'}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <p className="hp-bio-text">
                                {profile.bio || 'No bio added yet. Click Edit to introduce yourself.'}
                            </p>
                        )}
                    </Card>
                    </div>

                    {/* Skills / Services Section */}
                    <div ref={skillsSectionRef}>
                    <Card
                        title={isProject ? 'Services' : 'Skills'}
                        interactive={false}
                        action={
                            editingSection !== 'skills' && (
                                <Button variant="ghost" size="sm" onClick={openSkillsEdit}>
                                    <FaPen size={11} /> Edit
                                </Button>
                            )
                        }
                    >
                        {editingSection === 'skills' ? (
                            isProject ? (
                                <div className="hp-inline-form">
                                    <div className="hp-field">
                                        <label>Services (comma separated)</label>
                                        <input value={draftServices} onChange={(e) => setDraftServices(e.target.value)} />
                                    </div>
                                    <div className="hp-inline-actions">
                                        <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            onClick={() => saveProfileUpdates('skills', { services: draftServices }, { services: draftServices })}
                                        >
                                            Save
                                        </Button>
                                    </div>
                                </div>
                            ) : (
                                <div className="hp-inline-form">
                                    <div className="hp-skill-add-row">
                                        <input
                                            value={skillInput}
                                            onChange={(e) => setSkillInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' && skillInput.trim()) {
                                                    e.preventDefault();
                                                    const clean = skillInput.trim();
                                                    if (!draftSkills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
                                                        setDraftSkills([...draftSkills, clean]);
                                                    }
                                                    setSkillInput('');
                                                }
                                            }}
                                            placeholder="Add a skill and press Enter"
                                        />
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                const clean = skillInput.trim();
                                                if (clean && !draftSkills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
                                                    setDraftSkills([...draftSkills, clean]);
                                                }
                                                setSkillInput('');
                                            }}
                                        >
                                            <FaPlus />
                                        </Button>
                                    </div>
                                    <div className="hp-badges-wrap">
                                        {draftSkills.map((s) => (
                                            <Badge key={s} variant="orange">
                                                {s}
                                                <button
                                                    type="button"
                                                    className="hp-chip-x"
                                                    onClick={() => setDraftSkills(draftSkills.filter((x) => x !== s))}
                                                >
                                                    <FaTimes size={10} />
                                                </button>
                                            </Badge>
                                        ))}
                                    </div>
                                    <div className="hp-inline-actions">
                                        <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            disabled={savingSection === 'skills'}
                                            onClick={() => saveProfileUpdates('skills', { skills: draftSkills }, { skills: draftSkills })}
                                        >
                                            {savingSection === 'skills' ? 'Saving...' : 'Save'}
                                        </Button>
                                    </div>
                                </div>
                            )
                        ) : isProject ? (
                            <div className="hp-badges-wrap">
                                {(profile.services ? profile.services.split(',').map((s) => s.trim()).filter(Boolean) : []).length > 0 ? (
                                    profile.services.split(',').map((s, i) => <Badge key={i} variant="orange">{s.trim()}</Badge>)
                                ) : (
                                    <p className="hp-muted">No services listed yet.</p>
                                )}
                            </div>
                        ) : (
                            <div className="hp-badges-wrap">
                                {profile.skills.length > 0 ? (
                                    profile.skills.map((s, i) => <Badge key={i} variant="orange">{s}</Badge>)
                                ) : (
                                    <p className="hp-muted">No skills added yet. Click Edit or re-upload your CV.</p>
                                )}
                            </div>
                        )}
                    </Card>
                    </div>

                    {/* Links / Portfolio Section */}
                    <div ref={linksSectionRef}>
                    <Card
                        title="Links & Portfolio"
                        interactive={false}
                        action={
                            editingSection !== 'links' && (
                                <Button variant="ghost" size="sm" onClick={openLinksEdit}>
                                    <FaPen size={11} /> Edit
                                </Button>
                            )
                        }
                    >
                        {editingSection === 'links' ? (
                            <div className="hp-inline-form">
                                <div className="hp-field">
                                    <label>Website / Portfolio</label>
                                    <input
                                        value={draftLinks.website}
                                        onChange={(e) => setDraftLinks({ ...draftLinks, website: e.target.value })}
                                        placeholder="https://..."
                                    />
                                </div>
                                <div className="hp-inline-grid">
                                    <div className="hp-field">
                                        <label>Twitter / X</label>
                                        <input
                                            value={draftLinks.twitter}
                                            onChange={(e) => setDraftLinks({ ...draftLinks, twitter: e.target.value })}
                                        />
                                    </div>
                                    <div className="hp-field">
                                        <label>LinkedIn</label>
                                        <input
                                            value={draftLinks.linkedin}
                                            onChange={(e) => setDraftLinks({ ...draftLinks, linkedin: e.target.value })}
                                        />
                                    </div>
                                    <div className="hp-field">
                                        <label>Telegram</label>
                                        <input
                                            value={draftLinks.telegram}
                                            onChange={(e) => setDraftLinks({ ...draftLinks, telegram: e.target.value })}
                                        />
                                    </div>
                                    <div className="hp-field">
                                        <label>Discord</label>
                                        <input
                                            value={draftLinks.discord}
                                            onChange={(e) => setDraftLinks({ ...draftLinks, discord: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="hp-inline-actions">
                                    <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        disabled={savingSection === 'links'}
                                        onClick={() => {
                                            const nextSocials = {
                                                twitter: draftLinks.twitter,
                                                linkedin: draftLinks.linkedin,
                                                telegram: draftLinks.telegram,
                                                discord: draftLinks.discord,
                                            };
                                            saveProfileUpdates(
                                                'links',
                                                { website: draftLinks.website, social_links: nextSocials },
                                                { website: draftLinks.website, social_links: nextSocials },
                                                { website: draftLinks.website },
                                            );
                                        }}
                                    >
                                        {savingSection === 'links' ? 'Saving...' : 'Save'}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <div className="hp-links-list">
                                {profile.website && (
                                    <a href={profile.website.startsWith('http') ? profile.website : `https://${profile.website}`} target="_blank" rel="noreferrer" className="hp-link-item">
                                        <FaGlobe /> {profile.website}
                                    </a>
                                )}
                                {profile.social_links?.twitter && (
                                    <a href={formatSocialLink(profile.social_links.twitter, 'twitter')} target="_blank" rel="noreferrer" className="hp-link-item">
                                        <FaTwitter /> {profile.social_links.twitter}
                                    </a>
                                )}
                                {profile.social_links?.linkedin && (
                                    <a href={formatSocialLink(profile.social_links.linkedin, 'linkedin')} target="_blank" rel="noreferrer" className="hp-link-item">
                                        <FaLinkedin /> LinkedIn
                                    </a>
                                )}
                                {profile.social_links?.telegram && (
                                    <a href={formatSocialLink(profile.social_links.telegram, 'telegram')} target="_blank" rel="noreferrer" className="hp-link-item">
                                        <FaTelegram /> {profile.social_links.telegram}
                                    </a>
                                )}
                                {profile.social_links?.discord && (
                                    <a href={formatSocialLink(profile.social_links.discord, 'discord')} target="_blank" rel="noreferrer" className="hp-link-item">
                                        <FaDiscord /> Discord
                                    </a>
                                )}
                                {!profile.website &&
                                    !profile.social_links?.twitter &&
                                    !profile.social_links?.linkedin &&
                                    !profile.social_links?.telegram &&
                                    !profile.social_links?.discord && (
                                        <p className="hp-muted">No links added yet.</p>
                                    )}
                            </div>
                        )}
                    </Card>
                    </div>
                </div>

                {/* Right Column */}
                <div className="hp-profile-col">
                    {!isProject ? (
                        <>
                            {/* Experience Section */}
                            <Card
                                title="Experience"
                                interactive={false}
                                action={
                                    editingSection !== 'experience' && (
                                        <Button variant="ghost" size="sm" onClick={openExperienceEdit}>
                                            <FaPen size={11} /> Edit
                                        </Button>
                                    )
                                }
                            >
                                {editingSection === 'experience' ? (
                                    <div className="hp-inline-form">
                                        {draftExperience.map((exp, idx) => (
                                            <div key={idx} className="hp-sub-card">
                                                <div className="hp-inline-grid">
                                                    <div className="hp-field">
                                                        <label>Title</label>
                                                        <input
                                                            value={exp.title || ''}
                                                            onChange={(e) => {
                                                                const next = [...draftExperience];
                                                                next[idx] = { ...next[idx], title: e.target.value };
                                                                setDraftExperience(next);
                                                            }}
                                                        />
                                                    </div>
                                                    <div className="hp-field">
                                                        <label>Company</label>
                                                        <input
                                                            value={exp.company || ''}
                                                            onChange={(e) => {
                                                                const next = [...draftExperience];
                                                                next[idx] = { ...next[idx], company: e.target.value };
                                                                setDraftExperience(next);
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                                <div className="hp-field">
                                                    <label>Duration</label>
                                                    <input
                                                        value={exp.duration || ''}
                                                        onChange={(e) => {
                                                            const next = [...draftExperience];
                                                            next[idx] = { ...next[idx], duration: e.target.value };
                                                            setDraftExperience(next);
                                                        }}
                                                    />
                                                </div>
                                                <div className="hp-field">
                                                    <label>Description</label>
                                                    <textarea
                                                        rows={2}
                                                        value={exp.description || ''}
                                                        onChange={(e) => {
                                                            const next = [...draftExperience];
                                                            next[idx] = { ...next[idx], description: e.target.value };
                                                            setDraftExperience(next);
                                                        }}
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    className="hp-remove-link"
                                                    onClick={() => setDraftExperience(draftExperience.filter((_, i) => i !== idx))}
                                                >
                                                    <FaTrash size={11} /> Remove
                                                </button>
                                            </div>
                                        ))}
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setDraftExperience([...draftExperience, { title: '', company: '', duration: '', description: '' }])}
                                        >
                                            <FaPlus /> Add Role
                                        </Button>
                                        <div className="hp-inline-actions">
                                            <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                disabled={savingSection === 'experience'}
                                                onClick={() => saveProfileUpdates('experience', { experience: draftExperience }, { experience: draftExperience })}
                                            >
                                                {savingSection === 'experience' ? 'Saving...' : 'Save'}
                                            </Button>
                                        </div>
                                    </div>
                                ) : profile.experience.length > 0 ? (
                                    <div className="hp-timeline-cards">
                                        {profile.experience.map((exp, i) => (
                                            <div key={i} className="hp-exp-row">
                                                <div className="hp-exp-icon"><FaBriefcase /></div>
                                                <div>
                                                    <h4>{exp.title}</h4>
                                                    <span className="hp-exp-meta">{exp.company} {exp.duration ? `• ${exp.duration}` : ''}</span>
                                                    {exp.description && <p>{exp.description}</p>}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="hp-muted">No experience added yet.</p>
                                )}
                            </Card>

                            {/* Education Section */}
                            <Card
                                title="Education"
                                interactive={false}
                                action={
                                    editingSection !== 'education' && (
                                        <Button variant="ghost" size="sm" onClick={openEducationEdit}>
                                            <FaPen size={11} /> Edit
                                        </Button>
                                    )
                                }
                            >
                                {editingSection === 'education' ? (
                                    <div className="hp-inline-form">
                                        {draftEducation.map((edu, idx) => (
                                            <div key={idx} className="hp-sub-card">
                                                <div className="hp-inline-grid">
                                                    <div className="hp-field">
                                                        <label>School / University</label>
                                                        <input
                                                            value={edu.school || ''}
                                                            onChange={(e) => {
                                                                const next = [...draftEducation];
                                                                next[idx] = { ...next[idx], school: e.target.value };
                                                                setDraftEducation(next);
                                                            }}
                                                        />
                                                    </div>
                                                    <div className="hp-field">
                                                        <label>Degree / Field</label>
                                                        <input
                                                            value={edu.degree || ''}
                                                            onChange={(e) => {
                                                                const next = [...draftEducation];
                                                                next[idx] = { ...next[idx], degree: e.target.value };
                                                                setDraftEducation(next);
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                                <div className="hp-field">
                                                    <label>Dates</label>
                                                    <input
                                                        value={edu.dates || ''}
                                                        onChange={(e) => {
                                                            const next = [...draftEducation];
                                                            next[idx] = { ...next[idx], dates: e.target.value };
                                                            setDraftEducation(next);
                                                        }}
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    className="hp-remove-link"
                                                    onClick={() => setDraftEducation(draftEducation.filter((_, i) => i !== idx))}
                                                >
                                                    <FaTrash size={11} /> Remove
                                                </button>
                                            </div>
                                        ))}
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setDraftEducation([...draftEducation, { school: '', degree: '', dates: '' }])}
                                        >
                                            <FaPlus /> Add Education
                                        </Button>
                                        <div className="hp-inline-actions">
                                            <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                disabled={savingSection === 'education'}
                                                onClick={() => {
                                                    const nextMetrics = { ...profile.custom_metrics, education: draftEducation };
                                                    saveProfileUpdates('education', { custom_metrics: nextMetrics }, { education: draftEducation, custom_metrics: nextMetrics });
                                                }}
                                            >
                                                {savingSection === 'education' ? 'Saving...' : 'Save'}
                                            </Button>
                                        </div>
                                    </div>
                                ) : profile.education.length > 0 ? (
                                    <div className="hp-timeline-cards">
                                        {profile.education.map((edu, i) => (
                                            <div key={i} className="hp-exp-row">
                                                <div className="hp-exp-icon"><FaGraduationCap /></div>
                                                <div>
                                                    <h4>{edu.degree || 'Degree'}</h4>
                                                    <span className="hp-exp-meta">{edu.school} {edu.dates ? `• ${edu.dates}` : ''}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="hp-muted">No education added yet.</p>
                                )}
                            </Card>
                        </>
                    ) : (
                        <>
                            <ProjectVerificationCard
                                verification={verification}
                                onVerificationUpdated={setVerification}
                            />

                            {/* Project Metrics (Stage, Team Size, Funding, TVL) */}
                            <div ref={metricsSectionRef}>
                            <Card
                                title="Project Metrics"
                                subtitle="Stage, team size, funding, and traction"
                                interactive={false}
                                action={
                                    editingSection !== 'metrics' && (
                                        <Button variant="ghost" size="sm" onClick={openMetricsEdit}>
                                            <FaPen size={11} /> Edit
                                        </Button>
                                    )
                                }
                            >
                                {editingSection === 'metrics' ? (
                                    <div className="hp-inline-form">
                                        <div className="hp-inline-grid">
                                            <div className="hp-field">
                                                <label>Project Stage</label>
                                                <select
                                                    value={draftMetrics.stage}
                                                    onChange={(e) => setDraftMetrics({ ...draftMetrics, stage: e.target.value })}
                                                    style={{
                                                        width: '100%',
                                                        padding: '10px 12px',
                                                        borderRadius: 'var(--radius)',
                                                        border: '1px solid var(--color-border-strong)',
                                                        background: 'var(--color-surface-elevated)',
                                                        color: 'var(--color-text)',
                                                    }}
                                                >
                                                    <option value="" style={{ background: '#111' }}>Select stage</option>
                                                    {STAGE_OPTIONS.map((opt) => (
                                                        <option key={opt} value={opt} style={{ background: '#111' }}>{opt}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="hp-field">
                                                <label>Team Size</label>
                                                <select
                                                    value={draftMetrics.team_size}
                                                    onChange={(e) => setDraftMetrics({ ...draftMetrics, team_size: e.target.value })}
                                                    style={{
                                                        width: '100%',
                                                        padding: '10px 12px',
                                                        borderRadius: 'var(--radius)',
                                                        border: '1px solid var(--color-border-strong)',
                                                        background: 'var(--color-surface-elevated)',
                                                        color: 'var(--color-text)',
                                                    }}
                                                >
                                                    <option value="" style={{ background: '#111' }}>Select team size</option>
                                                    {TEAM_SIZE_OPTIONS.map((opt) => (
                                                        <option key={opt} value={opt} style={{ background: '#111' }}>{opt}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                        <div className="hp-inline-grid">
                                            <div className="hp-field">
                                                <label>Funding</label>
                                                <input
                                                    value={draftMetrics.funding}
                                                    onChange={(e) => setDraftMetrics({ ...draftMetrics, funding: e.target.value })}
                                                    placeholder="e.g. Bootstrapped, Seed, $2M"
                                                />
                                            </div>
                                            <div className="hp-field">
                                                <label>TVL (Optional)</label>
                                                <input
                                                    value={draftMetrics.tvl}
                                                    onChange={(e) => setDraftMetrics({ ...draftMetrics, tvl: e.target.value })}
                                                    placeholder="e.g. $15M"
                                                />
                                            </div>
                                        </div>
                                        <div className="hp-inline-actions">
                                            <Button variant="ghost" size="sm" onClick={() => setEditingSection(null)}>Cancel</Button>
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                disabled={savingSection === 'metrics'}
                                                onClick={() => {
                                                    const nextMetrics = {
                                                        ...profile.custom_metrics,
                                                        stage: draftMetrics.stage,
                                                        team_size: draftMetrics.team_size,
                                                    };
                                                    saveProfileUpdates(
                                                        'metrics',
                                                        {
                                                            funding: draftMetrics.funding.trim(),
                                                            tvl: draftMetrics.tvl.trim(),
                                                            custom_metrics: nextMetrics,
                                                        },
                                                        {
                                                            stage: draftMetrics.stage,
                                                            team_size: draftMetrics.team_size,
                                                            funding: draftMetrics.funding.trim(),
                                                            tvl: draftMetrics.tvl.trim(),
                                                            custom_metrics: nextMetrics,
                                                        },
                                                    );
                                                }}
                                            >
                                                {savingSection === 'metrics' ? 'Saving...' : 'Save'}
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--space-3)' }}>
                                        <div>
                                            <span className="hp-muted" style={{ fontSize: 'var(--text-xs)' }}>Stage</span>
                                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{profile.stage || 'Not set'}</div>
                                        </div>
                                        <div>
                                            <span className="hp-muted" style={{ fontSize: 'var(--text-xs)' }}>Team Size</span>
                                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{profile.team_size || 'Not set'}</div>
                                        </div>
                                        <div>
                                            <span className="hp-muted" style={{ fontSize: 'var(--text-xs)' }}>Funding</span>
                                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{profile.funding || 'Not set'}</div>
                                        </div>
                                        <div>
                                            <span className="hp-muted" style={{ fontSize: 'var(--text-xs)' }}>TVL</span>
                                            <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{profile.tvl || 'Not set'}</div>
                                        </div>
                                    </div>
                                )}
                            </Card>
                            </div>

                            <Card
                                title="Active Roles"
                            interactive={false}
                            action={<Button variant="primary" size="sm" onClick={() => navigate('/app/jobs')}><FaPlus /> Post Job</Button>}
                        >
                            {jobs.length === 0 ? (
                                <p className="hp-muted">No open roles posted yet.</p>
                            ) : (
                                <div className="hp-timeline-cards">
                                    {jobs.map((job) => (
                                        <div key={job.id} className="hp-exp-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                                            <div>
                                                <h4>{job.title}</h4>
                                                <span className="hp-exp-meta">{job.type} • {job.location}</span>
                                            </div>
                                            <Button size="sm" variant="outline" onClick={() => navigate(`/app/jobs/${job.id}`)}>View</Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                        </>
                    )}
                </div>
            </div>

            {/* Re-upload CV Modal with Editable Review Step */}
            {cvModalOpen && (
                <div className="hp-modal-overlay" onClick={() => setCvModalOpen(false)}>
                    <div className="hp-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-modal-head">
                            <div>
                                <h2>Re-upload CV to refresh skills</h2>
                                <p className="hp-modal-sub">Upload a PDF or DOCX (max 50 MB) and review before saving.</p>
                            </div>
                            <button type="button" className="hp-close-icon" onClick={() => setCvModalOpen(false)}>
                                <FaTimes />
                            </button>
                        </div>

                        <div className="hp-modal-body">
                            <label className={`hp-cv-dropzone ${parsingCv ? 'is-loading' : ''}`}>
                                {parsingCv ? <FaSpinner className="spin" size={24} /> : <FaCloudUploadAlt size={26} />}
                                <strong>{parsingCv ? `Reading ${cvFileName}...` : cvFileName ? `Selected: ${cvFileName}` : 'Click to choose PDF or DOCX'}</strong>
                                <span>Max 50 MB</span>
                                <input
                                    type="file"
                                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                    onChange={handleCvFileChange}
                                    disabled={parsingCv}
                                    hidden
                                />
                            </label>

                            <p className="hp-cv-consent">
                                <FaFileAlt size={12} /> We use your CV to fill your profile. Nothing is saved until you confirm below.
                            </p>

                            {cvParseError && (
                                <div className="hp-cv-error">
                                    <strong>Could not parse cv automatically</strong>
                                    <p>{cvParseError}</p>
                                </div>
                            )}

                            {parsedCvDraft && (
                                <div className="hp-cv-review">
                                    <h4>Review Parsed Skills ({parsedCvDraft.skills.length})</h4>
                                    <div className="hp-skill-add-row">
                                        <input
                                            value={cvDraftSkillInput}
                                            onChange={(e) => setCvDraftSkillInput(e.target.value)}
                                            placeholder="Add a skill..."
                                        />
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                const clean = cvDraftSkillInput.trim();
                                                if (clean && !parsedCvDraft.skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
                                                    setParsedCvDraft({ ...parsedCvDraft, skills: [...parsedCvDraft.skills, clean] });
                                                }
                                                setCvDraftSkillInput('');
                                            }}
                                        >
                                            <FaPlus />
                                        </Button>
                                    </div>
                                    <div className="hp-badges-wrap">
                                        {parsedCvDraft.skills.map((s) => (
                                            <Badge key={s} variant="orange">
                                                {s}
                                                <button
                                                    type="button"
                                                    className="hp-chip-x"
                                                    onClick={() =>
                                                        setParsedCvDraft({
                                                            ...parsedCvDraft,
                                                            skills: parsedCvDraft.skills.filter((x) => x !== s),
                                                        })
                                                    }
                                                >
                                                    <FaTimes size={10} />
                                                </button>
                                            </Badge>
                                        ))}
                                    </div>

                                    {parsedCvDraft.experience.length > 0 && (
                                        <p className="hp-muted">
                                            Also detected {parsedCvDraft.experience.length} experience item(s) and {parsedCvDraft.education.length} education entry(ies).
                                        </p>
                                    )}

                                    <div className="hp-inline-actions">
                                        <Button variant="ghost" size="sm" onClick={() => setParsedCvDraft(null)}>Discard</Button>
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            disabled={savingSection === 'cv'}
                                            onClick={handleConfirmCvRefresh}
                                        >
                                            {savingSection === 'cv' ? 'Saving...' : 'Confirm & Refresh Profile'}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .hp-profile-page {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-6);
                }

                /* Header Card */
                .hp-profile-header-card {
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-6);
                    flex-wrap: wrap;
                    box-shadow: var(--shadow-sm);
                }
                .hp-profile-identity {
                    display: flex;
                    align-items: center;
                    gap: var(--space-5);
                    flex-wrap: wrap;
                }
                .hp-avatar-box {
                    position: relative;
                    width: 84px;
                    height: 84px;
                    border-radius: var(--radius-full);
                    background: var(--color-primary);
                    color: var(--color-text);
                    font-size: 2rem;
                    font-weight: 800;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    cursor: pointer;
                    border: 2px solid var(--color-border-strong);
                    flex-shrink: 0;
                }
                .hp-avatar-box img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-avatar-overlay {
                    position: absolute;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.55);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    opacity: 0;
                    transition: opacity 0.2s ease;
                }
                .hp-avatar-box:hover .hp-avatar-overlay { opacity: 1; }

                .hp-identity-text {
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
                    color: var(--color-text);
                }
                .hp-verified-icon { width: 18px; height: 18px; }
                .hp-headline {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-meta-strip {
                    display: flex;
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

                .hp-header-right {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-end;
                    gap: var(--space-3);
                    min-width: 240px;
                }
                .hp-completion-box {
                    width: 100%;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .hp-completion-row {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-completion-row strong {
                    color: var(--color-primary);
                    font-size: var(--text-sm);
                }
                .hp-completion-track {
                    height: 6px;
                    background: var(--color-surface-elevated);
                    border-radius: var(--radius-full);
                    overflow: hidden;
                }
                .hp-completion-fill {
                    height: 100%;
                    background: var(--color-primary);
                    transition: width 0.3s ease;
                }
                .hp-header-btns {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }

                /* 2-Column Profile Grid */
                .hp-profile-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-5);
                    align-items: start;
                }
                .hp-profile-col {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }

                /* Checklist */
                .hp-checklist {
                    list-style: none;
                    margin: 0;
                    padding: 0;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }
                .hp-check-item {
                    width: 100%;
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    padding: var(--space-2) var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    text-align: left;
                    transition: border-color 0.15s ease;
                }
                .hp-check-item:hover { border-color: var(--color-primary); }
                .hp-check-circle {
                    width: 16px;
                    height: 16px;
                    border-radius: var(--radius-full);
                    border: 2px solid var(--color-primary);
                    flex-shrink: 0;
                }
                .hp-check-cta {
                    margin-left: auto;
                    font-size: var(--text-xs);
                    color: var(--color-primary);
                    font-weight: 600;
                }

                /* Inline Forms */
                .hp-inline-form {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-inline-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-3);
                }
                .hp-field {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                }
                .hp-field label {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    font-weight: 600;
                }
                .hp-field input,
                .hp-field textarea,
                .hp-skill-add-row input {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-2) var(--space-3);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    font-family: inherit;
                }
                .hp-field input:focus,
                .hp-field textarea:focus,
                .hp-skill-add-row input:focus {
                    border-color: var(--color-primary);
                }
                .hp-inline-actions {
                    display: flex;
                    justify-content: flex-end;
                    gap: var(--space-2);
                }
                .hp-skill-add-row {
                    display: flex;
                    gap: var(--space-2);
                }
                .hp-badges-wrap {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-chip-x {
                    color: var(--color-primary);
                    display: inline-flex;
                    margin-left: 2px;
                }

                .hp-bio-text {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                    white-space: pre-wrap;
                }
                .hp-muted {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-subtle);
                }

                .hp-sub-card {
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-remove-link {
                    align-self: flex-end;
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    color: var(--color-danger);
                    font-size: var(--text-xs);
                }

                .hp-timeline-cards {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-exp-row {
                    display: flex;
                    gap: var(--space-3);
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-exp-icon {
                    width: 34px;
                    height: 34px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .hp-exp-row h4 { margin: 0 0 2px; font-size: var(--text-sm); color: var(--color-text); }
                .hp-exp-meta { font-size: var(--text-xs); color: var(--color-primary); font-weight: 600; }
                .hp-exp-row p { margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--color-text-muted); line-height: 1.5; }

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
                    transition: border-color 0.15s ease;
                }
                .hp-link-item:hover { border-color: var(--color-primary); color: var(--color-primary); }

                /* CV Modal */
                .hp-modal-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.78);
                    backdrop-filter: blur(6px);
                    z-index: 120;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: var(--space-4);
                }
                .hp-modal-card {
                    width: 100%;
                    max-width: 560px;
                    max-height: 90vh;
                    background: var(--color-bg);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius);
                    overflow: hidden;
                    display: flex;
                    flex-direction: column;
                }
                .hp-modal-head {
                    padding: var(--space-5);
                    border-bottom: 1px solid var(--color-border);
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-modal-head h2 { margin: 0; font-size: var(--text-lg); }
                .hp-modal-sub { margin: 4px 0 0; font-size: var(--text-xs); color: var(--color-text-muted); }
                .hp-close-icon {
                    width: 32px;
                    height: 32px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .hp-modal-body {
                    padding: var(--space-5);
                    overflow-y: auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-cv-dropzone {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 6px;
                    padding: var(--space-6);
                    border-radius: var(--radius);
                    border: 1.5px dashed var(--color-primary-border);
                    background: var(--color-primary-soft);
                    color: var(--color-text);
                    cursor: pointer;
                    text-align: center;
                }
                .hp-cv-dropzone span { font-size: var(--text-xs); color: var(--color-text-muted); }
                .hp-cv-consent {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    margin: 0;
                }
                .hp-cv-error {
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-warning);
                    background: var(--color-warning-soft);
                    color: var(--color-warning);
                    font-size: var(--text-xs);
                }
                .hp-cv-error p { margin: 4px 0 0; color: var(--color-text); }
                .hp-cv-review {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                    padding-top: var(--space-3);
                    border-top: 1px solid var(--color-border);
                }
                .hp-cv-review h4 { margin: 0; font-size: var(--text-sm); }

                @media (max-width: 900px) {
                    .hp-profile-grid { grid-template-columns: 1fr; }
                    .hp-header-right { align-items: flex-start; width: 100%; }
                }
                @media (max-width: 640px) {
                    .hp-inline-grid { grid-template-columns: 1fr; }
                    .hp-profile-header-card {
                        padding: var(--space-4);
                        gap: var(--space-4);
                    }
                    .hp-avatar-box {
                        width: 64px;
                        height: 64px;
                    }
                    .hp-name-row h1 {
                        font-size: var(--text-xl);
                    }
                    .hp-header-right {
                        min-width: 0;
                    }
                    .hp-header-btns {
                        width: 100%;
                    }
                    .hp-header-btns > button {
                        flex: 1;
                    }
                    .hp-field input,
                    .hp-field textarea,
                    .hp-skill-add-row input {
                        font-size: 16px;
                    }
                }
            `}</style>
        </div>
    );
};

export default Profile;
