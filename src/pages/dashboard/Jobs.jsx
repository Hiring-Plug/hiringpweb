import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/useAuth';
import { useData } from '../../context/useData';
import { supabase } from '../../supabaseClient';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useToast } from '../../context/useToast';
import { useConfirm } from '../../components/useConfirm';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import Tabs from '../../components/Tabs';
import EmptyState from '../../components/EmptyState';
import Skeleton from '../../components/Skeleton';
import RichTextEditor from '../../components/RichTextEditor';
import { parseMarkdown } from '../../utils/markdown';
import { trackJobReferralClick, openExternalJobUrl } from '../../utils/jobTracking';
import { savePendingApply } from '../../utils/pendingApply';
import { sortJobsHotFirst } from '../../utils/jobSorting';
import { getJobLimitState } from '../../config/verificationConfig';
import {
    FaBriefcase,
    FaMoneyBillWave,
    FaMapMarkerAlt,
    FaPlus,
    FaBuilding,
    FaTimes,
    FaEdit,
    FaTrash,
    FaSearch,
    FaSlidersH,
    FaBookmark,
    FaRegBookmark,
    FaExternalLinkAlt,
    FaArrowRight,
    FaClock,
    FaChevronLeft,
    FaChevronRight,
    FaFire,
    FaCheckCircle,
    FaShieldAlt,
} from 'react-icons/fa';

const JOB_TITLE_SUGGESTIONS = [
    'Full Stack Developer', 'Frontend Engineer', 'Backend Developer',
    'Solidity Developer', 'Smart Contract Auditor', 'Product Manager',
    'UX/UI Designer', 'DevOps Engineer', 'Marketing Lead', 'Community Manager',
];

const TAG_SUGGESTIONS = [
    'React', 'Solidity', 'Rust', 'TypeScript', 'Node.js', 'Web3.js',
    'Ethers.js', 'Hardhat', 'Foundry', 'TailwindCSS', 'Next.js', 'Python',
];

const PAY_FILTERS = [
    { id: 'any', label: 'Any Pay' },
    { id: '50k', label: '$50k+', minAnnual: 50000 },
    { id: '100k', label: '$100k+', minAnnual: 100000 },
    { id: '150k', label: '$150k+', minAnnual: 150000 },
];

const PAGE_SIZE = 8;

function estimateAnnualMinPay(salaryStr) {
    if (!salaryStr || typeof salaryStr !== 'string') return 0;
    const lower = salaryStr.toLowerCase();
    const matches = [...lower.matchAll(/(\d+(?:[.,]\d+)?)\s*(k)?/g)];
    if (matches.length === 0) return 0;

    const values = matches
        .map((m) => {
            const num = parseFloat(m[1].replace(/,/g, ''));
            if (Number.isNaN(num)) return 0;
            if (m[2] === 'k') return num * 1000;
            if (lower.includes('/hr') || lower.includes('hour')) return num * 2000;
            if (lower.includes('/mo') || lower.includes('month')) return num * 12;
            return num;
        })
        .filter((v) => v > 0);

    return values.length > 0 ? Math.max(...values) : 0;
}

const Jobs = () => {
    const { user } = useAuth();
    const { projects, refreshData, loading, error } = useData();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const isProject = user?.user_metadata?.role === 'project';
    const savedStorageKey = user?.id ? `hp_saved_jobs_${user.id}` : 'hp_saved_jobs_guest';

    // Saved jobs state
    const [savedJobIds, setSavedJobIds] = useState(() => {
        try {
            const raw = localStorage.getItem(savedStorageKey);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    // Search & filter state
    const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');
    const [activeTab, setActiveTab] = useState('all'); // 'all' | 'saved'
    const [typeFilter, setTypeFilter] = useState('all');
    const [locationFilter, setLocationFilter] = useState('all'); // 'all' | 'remote' | 'onsite'
    const [payFilter, setPayFilter] = useState('any');
    const [skillFilter, setSkillFilter] = useState('');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);

    // Detail drawer state
    const [selectedJob, setSelectedJob] = useState(null);
    const [appliedJobIds, setAppliedJobIds] = useState([]);
    const [totalJobsPosted, setTotalJobsPosted] = useState(0);
    const [verification, setVerification] = useState(null);

    useEffect(() => {
        if (!user?.id || !supabase || !isProject) return;
        let cancelled = false;
        const fetchProjectLimitInfo = async () => {
            try {
                const [{ data: prof }, { count: jobCount }, { data: verif }] = await Promise.all([
                    supabase.from('profiles').select('total_jobs_posted').eq('id', user.id).maybeSingle(),
                    supabase.from('jobs').select('*', { count: 'exact', head: true }).eq('project_id', user.id),
                    supabase.from('project_verifications').select('status').eq('project_id', user.id).maybeSingle(),
                ]);
                if (cancelled) return;
                setTotalJobsPosted(Math.max(Number(prof?.total_jobs_posted) || 0, jobCount || 0));
                setVerification(verif || null);
            } catch {
                // Non-blocking
            }
        };
        fetchProjectLimitInfo();
        return () => {
            cancelled = true;
        };
    }, [user?.id, isProject]);

    const jobLimit = getJobLimitState(totalJobsPosted, verification);

    useEffect(() => {
        if (!user?.id || !supabase) {
            setAppliedJobIds([]);
            return;
        }
        supabase
            .from('applications')
            .select('job_id')
            .eq('applicant_id', user.id)
            .then(({ data }) => {
                if (data) setAppliedJobIds(data.map((r) => String(r.job_id)));
            });
    }, [user?.id]);

    // Post / Edit Job Modal state
    const [isPosting, setIsPosting] = useState(false);
    const [editingJob, setEditingJob] = useState(null);
    const [newJob, setNewJob] = useState({
        title: '',
        type: 'full-time',
        location: 'Remote',
        category: 'DeFi',
        salary_range: '',
        description: '',
        requirements: '',
        tags: '',
        logo_url: '',
        external_platform: '',
        external_apply_url: '',
        company: '',
        is_high_demand: false,
    });
    const [titleSuggestions, setTitleSuggestions] = useState([]);
    const [tagSuggestions, setTagSuggestions] = useState([]);

    // Sync ?q= param from topbar search
    useEffect(() => {
        const q = searchParams.get('q') || '';
        setSearchQuery(q);
    }, [searchParams]);

    // Persist saved jobs
    useEffect(() => {
        try {
            localStorage.setItem(savedStorageKey, JSON.stringify(savedJobIds));
        } catch {
            // Ignore storage errors
        }
    }, [savedJobIds, savedStorageKey]);

    useEffect(() => {
        if (location.state?.editJob) {
            handleEditClick(location.state.editJob);
            window.history.replaceState({}, document.title);
        }
    }, [location]);

    const liveJobs = useMemo(
        () =>
            projects
                .filter((p) => !String(p.id).startsWith('mock-'))
                .filter((p) => (!isProject ? true : p.project_id === user?.id))
                .sort(sortJobsHotFirst),
        [projects, isProject, user?.id],
    );

    const availableSkills = useMemo(() => {
        const counts = new Map();
        for (const job of liveJobs) {
            const tags = Array.isArray(job.tags) ? job.tags : [];
            for (const t of tags) {
                const clean = String(t).trim();
                if (!clean) continue;
                counts.set(clean, (counts.get(clean) || 0) + 1);
            }
        }
        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map(([tag]) => tag);
    }, [liveJobs]);

    const filteredJobs = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const selectedPay = PAY_FILTERS.find((p) => p.id === payFilter);

        return liveJobs.filter((job) => {
            if (activeTab === 'saved' && !savedJobIds.includes(job.id)) {
                return false;
            }

            if (q) {
                const tagsStr = Array.isArray(job.tags) ? job.tags.join(' ') : '';
                const haystack = `${job.role || ''} ${job.company || ''} ${job.location || ''} ${job.category || ''} ${tagsStr}`.toLowerCase();
                if (!haystack.includes(q)) return false;
            }

            if (typeFilter !== 'all' && (job.type || '').toLowerCase() !== typeFilter) {
                return false;
            }

            const locLower = (job.location || '').toLowerCase();
            if (locationFilter === 'remote' && !locLower.includes('remote')) {
                return false;
            }
            if (locationFilter === 'onsite' && locLower.includes('remote')) {
                return false;
            }

            if (skillFilter) {
                const tags = Array.isArray(job.tags) ? job.tags.map((t) => String(t).toLowerCase()) : [];
                if (!tags.some((t) => t.includes(skillFilter.toLowerCase()))) {
                    return false;
                }
            }

            if (selectedPay?.minAnnual) {
                if (estimateAnnualMinPay(job.salary) < selectedPay.minAnnual) {
                    return false;
                }
            }

            return true;
        });
    }, [liveJobs, activeTab, savedJobIds, searchQuery, typeFilter, locationFilter, skillFilter, payFilter]);

    // Reset page when filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, activeTab, typeFilter, locationFilter, skillFilter, payFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
    const safePage = Math.min(currentPage, totalPages);
    const paginatedJobs = filteredJobs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const activeFilterCount =
        (typeFilter !== 'all' ? 1 : 0) +
        (locationFilter !== 'all' ? 1 : 0) +
        (payFilter !== 'any' ? 1 : 0) +
        (skillFilter ? 1 : 0);

    const clearAllFilters = () => {
        setSearchQuery('');
        setSearchParams({});
        setTypeFilter('all');
        setLocationFilter('all');
        setPayFilter('any');
        setSkillFilter('');
        setActiveTab('all');
    };

    const toggleSaveJob = (jobId, e) => {
        if (e) e.stopPropagation();
        setSavedJobIds((prev) => {
            const exists = prev.includes(jobId);
            const next = exists ? prev.filter((id) => id !== jobId) : [...prev, jobId];
            showToast(exists ? 'Removed from saved jobs.' : 'Job saved for later.', 'info');
            return next;
        });
    };

    const handleApplyFromCardOrDrawer = (job, e) => {
        if (e) e.stopPropagation();
        if (!user) {
            savePendingApply({
                jobId: job.id,
                sourcePath: '/app/jobs',
                isExternal: !!job.external_apply_url,
                externalUrl: job.external_apply_url || null,
            });
            navigate(`/login?next=${encodeURIComponent(`/app/jobs/${job.id}?apply=1`)}`);
            return;
        }
        if (appliedJobIds.includes(String(job.id))) {
            showToast('You have already applied to this job.', 'info');
            return;
        }
        if (job.external_apply_url) {
            trackJobReferralClick(job.id);
            openExternalJobUrl(job.external_apply_url);
            return;
        }
        navigate(`/app/jobs/${job.id}`);
    };

    const handlePostJob = async (e) => {
        e.preventDefault();
        try {
            const jobData = {
                title: newJob.title,
                type: newJob.type,
                location: newJob.location,
                category: newJob.category,
                salary_range: newJob.salary_range,
                description: newJob.description,
                requirements: newJob.requirements,
                logo_url: newJob.logo_url,
                project_id: user.id,
                company: newJob.company || (newJob.external_apply_url ? newJob.external_platform : 'Hiring Partner'),
                status: 'open',
                external_platform: newJob.external_apply_url ? (newJob.external_platform || 'Partner') : null,
                external_apply_url: newJob.external_apply_url ? newJob.external_apply_url.trim() : null,
                is_high_demand: !!newJob.is_high_demand,
                clicks_count: editingJob?.clicks_count || 0,
                tags: typeof newJob.tags === 'string'
                    ? newJob.tags.split(',').map((tag) => tag.trim()).filter((tag) => tag !== '')
                    : newJob.tags,
            };

            if (editingJob) {
                const result = await supabase.from('jobs').update(jobData).eq('id', editingJob.id);
                if (result.error) throw result.error;
            } else {
                const { data: fnData, error: fnError } = await supabase.functions.invoke('create-job', {
                    body: jobData,
                });
                if (fnError) {
                    let serverMsg = '';
                    try {
                        if (fnError.context && typeof fnError.context.json === 'function') {
                            const parsed = await fnError.context.json();
                            serverMsg = parsed?.error || '';
                        }
                    } catch {
                        // Ignore JSON parse failure
                    }
                    throw new Error(serverMsg || fnError.message || 'Could not create job.');
                }
                if (fnData?.error) {
                    throw new Error(fnData.error);
                }
                if (typeof fnData?.used === 'number') {
                    setTotalJobsPosted(fnData.used);
                } else {
                    setTotalJobsPosted((prev) => prev + 1);
                }
            }

            setIsPosting(false);
            setEditingJob(null);
            if (refreshData) await refreshData();
            showToast(editingJob ? 'Job updated successfully!' : 'Job published successfully!', 'success');

            setNewJob({
                title: '',
                type: 'full-time',
                location: 'Remote',
                category: 'DeFi',
                salary_range: '',
                description: '',
                requirements: '',
                tags: '',
                logo_url: '',
                external_platform: '',
                external_apply_url: '',
                company: '',
                is_high_demand: false,
            });
        } catch (err) {
            showToast('Error saving job: ' + err.message, 'error');
        }
    };

    const handleEditClick = (job) => {
        setEditingJob(job);
        setNewJob({
            title: job.role || job.title || '',
            type: job.type || 'full-time',
            location: job.location || 'Remote',
            category: job.category || 'DeFi',
            salary_range: job.salary || job.salary_range || '',
            description: job.description || '',
            requirements: job.requirements || '',
            tags: Array.isArray(job.tags) ? job.tags.join(', ') : (job.tags || ''),
            logo_url: job.logoUrl || job.logo_url || '',
            external_platform: job.external_platform || '',
            external_apply_url: job.external_apply_url || '',
            company: job.company || job.external_platform || '',
            is_high_demand: !!job.is_high_demand,
        });
        setIsPosting(true);
    };

    const handleDeleteJob = async (jobId) => {
        const isConfirmed = await confirm('Are you sure you want to delete this job posting?', {
            variant: 'error',
            confirmText: 'Delete Job',
            title: 'Delete Posting',
        });
        if (!isConfirmed) return;

        try {
            const { error: delError } = await supabase.from('jobs').delete().eq('id', jobId);
            if (delError) throw delError;
            if (selectedJob?.id === jobId) setSelectedJob(null);
            if (refreshData) await refreshData();
            showToast('Job deleted successfully.', 'success');
        } catch (err) {
            showToast('Error deleting job: ' + err.message, 'error');
        }
    };

    const handleTitleChange = (val) => {
        setNewJob({ ...newJob, title: val });
        if (val.length > 1) {
            setTitleSuggestions(JOB_TITLE_SUGGESTIONS.filter((s) => s.toLowerCase().includes(val.toLowerCase())));
        } else {
            setTitleSuggestions([]);
        }
    };

    const handleTagChange = (val) => {
        setNewJob({ ...newJob, tags: val });
        const lastTag = val.split(',').pop().trim();
        if (lastTag.length > 0) {
            setTagSuggestions(TAG_SUGGESTIONS.filter((s) => s.toLowerCase().includes(lastTag.toLowerCase())));
        } else {
            setTagSuggestions([]);
        }
    };

    const selectTag = (tag) => {
        const parts = newJob.tags.split(',');
        parts.pop();
        const newVal = [...parts.map((p) => p.trim()), tag].join(', ') + ', ';
        setNewJob({ ...newJob, tags: newVal });
        setTagSuggestions([]);
    };

    const renderFilterControls = () => (
        <div className="hp-filters-content">
            <div className="hp-filter-group">
                <label>Job Type</label>
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                    <option value="all">All Types</option>
                    <option value="full-time">Full-time</option>
                    <option value="contract">Contract</option>
                    <option value="freelance">Freelance</option>
                    <option value="dao">DAO Contributor</option>
                </select>
            </div>

            <div className="hp-filter-group">
                <label>Location</label>
                <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
                    <option value="all">All Locations</option>
                    <option value="remote">Remote Only</option>
                    <option value="onsite">On-site / Hybrid</option>
                </select>
            </div>

            <div className="hp-filter-group">
                <label>Pay Range</label>
                <select value={payFilter} onChange={(e) => setPayFilter(e.target.value)}>
                    {PAY_FILTERS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                </select>
            </div>

            <div className="hp-filter-group">
                <label>Skill</label>
                <input
                    value={skillFilter}
                    onChange={(e) => setSkillFilter(e.target.value)}
                    placeholder="e.g. Solidity, React"
                />
            </div>

            {availableSkills.length > 0 && (
                <div className="hp-skill-pills">
                    {availableSkills.map((skill) => {
                        const active = skillFilter.toLowerCase() === skill.toLowerCase();
                        return (
                            <button
                                key={skill}
                                type="button"
                                className={`hp-skill-pill ${active ? 'active' : ''}`}
                                onClick={() => setSkillFilter(active ? '' : skill)}
                            >
                                {skill}
                            </button>
                        );
                    })}
                </div>
            )}

            {activeFilterCount > 0 && (
                <Button variant="ghost" size="sm" onClick={clearAllFilters}>
                    Clear Filters ({activeFilterCount})
                </Button>
            )}
        </div>
    );

    return (
        <div className="hp-jobs-page">
            {/* Page Header */}
            <header className="hp-jobs-header">
                <div>
                    <div className="hp-jobs-title-row">
                        <h1>{isProject ? 'Job Management Console' : 'Explore Opportunities'}</h1>
                        <Badge variant="orange">{filteredJobs.length} roles</Badge>
                        {isProject && !jobLimit.isVerified && (
                            <Badge variant={jobLimit.isLimitReached ? 'warning' : 'default'}>
                                {jobLimit.used} of {jobLimit.limit} free job posts used
                            </Badge>
                        )}
                    </div>
                    <p>{isProject ? 'Create, edit, and track your open project roles.' : 'Discover vetted Web3 roles and apply in seconds.'}</p>
                </div>

                <div className="hp-jobs-header-actions">
                    {!isProject && (
                        <Tabs
                            activeTab={activeTab}
                            onChange={setActiveTab}
                            tabs={[
                                { id: 'all', label: 'All Roles', count: liveJobs.length },
                                { id: 'saved', label: 'Saved', count: savedJobIds.length },
                            ]}
                        />
                    )}
                    {isProject && (
                        <Button
                            variant="primary"
                            disabled={jobLimit.isLimitReached}
                            onClick={() => setIsPosting(true)}
                        >
                            <FaPlus /> Post Role
                        </Button>
                    )}
                </div>
            </header>

            {isProject && jobLimit.isLimitReached && (
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 'var(--space-4)',
                        flexWrap: 'wrap',
                        padding: 'var(--space-4)',
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--color-primary-border)',
                        background: 'var(--color-primary-soft)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                        <FaShieldAlt style={{ color: 'var(--color-primary)', flexShrink: 0 }} size={18} />
                        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                            You've used your {jobLimit.limit} free job posts. Verify your project to post more.
                        </span>
                    </div>
                    <Button variant="primary" size="sm" onClick={() => navigate('/app/verification')}>
                        Get verified
                    </Button>
                </div>
            )}

            {/* Search + Mobile Filter Trigger */}
            <div className="hp-search-toolbar">
                <div className="hp-search-box">
                    <FaSearch className="hp-search-ic" />
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by job title, company, or skill..."
                    />
                </div>
                <Button
                    variant="secondary"
                    className="hp-mobile-filter-btn"
                    onClick={() => setMobileFiltersOpen(true)}
                >
                    <FaSlidersH /> Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
                </Button>
            </div>

            {/* Desktop Filters Bar */}
            <section className="hp-desktop-filters" aria-label="Job filters">
                {renderFilterControls()}
            </section>

            {/* Mobile Filter Drawer */}
            {mobileFiltersOpen && (
                <div className="hp-drawer-overlay" onClick={() => setMobileFiltersOpen(false)}>
                    <aside className="hp-filter-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-drawer-head">
                            <h3>Filter Roles</h3>
                            <button type="button" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters">
                                <FaTimes />
                            </button>
                        </div>
                        <div className="hp-drawer-body">{renderFilterControls()}</div>
                        <div className="hp-drawer-foot">
                            <Button variant="primary" style={{ width: '100%' }} onClick={() => setMobileFiltersOpen(false)}>
                                Show {filteredJobs.length} Roles
                            </Button>
                        </div>
                    </aside>
                </div>
            )}

            {/* Error Banner */}
            {error && (
                <div className="hp-error-banner">
                    <span>Error loading jobs: {error}</span>
                    <Button size="sm" variant="outline" onClick={() => refreshData && refreshData()}>
                        Retry
                    </Button>
                </div>
            )}

            {/* Job Cards Grid */}
            {loading ? (
                <div className="hp-jobs-grid">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="hp-job-card-skeleton">
                            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                <Skeleton width="44px" height="44px" />
                                <div style={{ flex: 1 }}>
                                    <Skeleton width="65%" height="1.1rem" style={{ marginBottom: '6px' }} />
                                    <Skeleton width="40%" height="0.85rem" />
                                </div>
                            </div>
                            <Skeleton width="85%" height="0.9rem" />
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <Skeleton width="60px" height="24px" />
                                <Skeleton width="70px" height="24px" />
                                <Skeleton width="55px" height="24px" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : paginatedJobs.length === 0 ? (
                <EmptyState
                    icon={<FaBriefcase />}
                    title={activeTab === 'saved' ? 'No saved jobs yet' : 'No matching roles found'}
                    description={
                        activeTab === 'saved'
                            ? 'Bookmark roles you like to review and apply later.'
                            : 'Try adjusting your search query or clearing active filters.'
                    }
                    actionLabel={
                        activeFilterCount > 0 || searchQuery || activeTab === 'saved'
                            ? 'Reset Filters'
                            : isProject
                                ? (jobLimit.isLimitReached ? 'Get verified' : 'Post First Role')
                                : undefined
                    }
                    onAction={
                        activeFilterCount > 0 || searchQuery || activeTab === 'saved'
                            ? clearAllFilters
                            : isProject
                                ? (jobLimit.isLimitReached ? () => navigate('/app/verification') : () => setIsPosting(true))
                                : undefined
                    }
                />
            ) : (
                <>
                    <div className="hp-jobs-grid">
                        {paginatedJobs.map((job) => {
                            const isSaved = savedJobIds.includes(job.id);
                            const tags = Array.isArray(job.tags) ? job.tags : [];
                            const isOwner = isProject && job.project_id === user?.id;

                            return (
                                <article
                                    key={job.id}
                                    className={`hp-job-card ${selectedJob?.id === job.id ? 'is-selected' : ''}`}
                                    onClick={() => setSelectedJob(job)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') setSelectedJob(job);
                                    }}
                                >
                                    <div className="hp-card-top">
                                        <div className="hp-company-logo">
                                            {(job.logoUrl || job.logo_url) ? (
                                                <img src={job.logoUrl || job.logo_url} alt={job.company} />
                                            ) : (
                                                <FaBuilding />
                                            )}
                                        </div>

                                        <div className="hp-card-title-wrap">
                                            <div className="hp-card-badges">
                                                {job.is_high_demand && (
                                                    <Badge variant="orange"><FaFire size={10} /> Hot</Badge>
                                                )}
                                                <Badge variant="outline">{job.type || 'Full-time'}</Badge>
                                            </div>
                                            <h3>{job.role}</h3>
                                            <span className="hp-company-name">{job.company || 'Hiring Partner'}</span>
                                        </div>

                                        <button
                                            type="button"
                                            className={`hp-save-btn ${isSaved ? 'saved' : ''}`}
                                            onClick={(e) => toggleSaveJob(job.id, e)}
                                            aria-label={isSaved ? 'Remove from saved' : 'Save job'}
                                            title={isSaved ? 'Saved' : 'Save job'}
                                        >
                                            {isSaved ? <FaBookmark /> : <FaRegBookmark />}
                                        </button>
                                    </div>

                                    <div className="hp-card-meta">
                                        {job.salary && (
                                            <span className="hp-pay-chip"><FaMoneyBillWave /> {job.salary}</span>
                                        )}
                                        {job.location && (
                                            <span><FaMapMarkerAlt /> {job.location}</span>
                                        )}
                                        {job.posted && (
                                            <span><FaClock /> {job.posted}</span>
                                        )}
                                    </div>

                                    {tags.length > 0 && (
                                        <div className="hp-card-skills">
                                            {tags.slice(0, 4).map((tag, idx) => (
                                                <Badge key={idx} variant="default">{tag}</Badge>
                                            ))}
                                            {tags.length > 4 && (
                                                <Badge variant="outline">+{tags.length - 4}</Badge>
                                            )}
                                        </div>
                                    )}

                                    <div className="hp-card-footer">
                                        {isOwner ? (
                                            <div className="hp-owner-btns">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleEditClick(job);
                                                    }}
                                                >
                                                    <FaEdit /> Edit
                                                </Button>
                                                <Button
                                                    variant="danger"
                                                    size="sm"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDeleteJob(job.id);
                                                    }}
                                                >
                                                    <FaTrash />
                                                </Button>
                                            </div>
                                        ) : (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedJob(job);
                                                }}
                                            >
                                                Details
                                            </Button>
                                        )}

                                        {appliedJobIds.includes(String(job.id)) ? (
                                            <Badge variant="success">
                                                <FaCheckCircle size={11} /> Applied
                                            </Badge>
                                        ) : (
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                onClick={(e) => handleApplyFromCardOrDrawer(job, e)}
                                            >
                                                {job.external_apply_url ? (
                                                    <>Apply <FaExternalLinkAlt size={10} /></>
                                                ) : (
                                                    <>Apply <FaArrowRight size={10} /></>
                                                )}
                                            </Button>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div className="hp-pagination">
                            <span className="hp-page-info">
                                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredJobs.length)} of {filteredJobs.length}
                            </span>
                            <div className="hp-page-controls">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={safePage <= 1}
                                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                >
                                    <FaChevronLeft size={10} /> Prev
                                </Button>
                                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                                    <button
                                        key={pageNum}
                                        type="button"
                                        className={`hp-page-num ${pageNum === safePage ? 'active' : ''}`}
                                        onClick={() => setCurrentPage(pageNum)}
                                    >
                                        {pageNum}
                                    </button>
                                ))}
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={safePage >= totalPages}
                                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                >
                                    Next <FaChevronRight size={10} />
                                </Button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Job Detail Slide-Over Panel */}
            {selectedJob && (
                <div className="hp-detail-overlay" onClick={() => setSelectedJob(null)}>
                    <aside className="hp-detail-panel" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-detail-head">
                            <div className="hp-detail-company">
                                <div className="hp-company-logo">
                                    {(selectedJob.logoUrl || selectedJob.logo_url) ? (
                                        <img src={selectedJob.logoUrl || selectedJob.logo_url} alt={selectedJob.company} />
                                    ) : (
                                        <FaBuilding />
                                    )}
                                </div>
                                <div>
                                    <span className="hp-company-name">{selectedJob.company || 'Hiring Partner'}</span>
                                    <h2>{selectedJob.role}</h2>
                                </div>
                            </div>
                            <button type="button" className="hp-close-icon" onClick={() => setSelectedJob(null)} aria-label="Close panel">
                                <FaTimes />
                            </button>
                        </div>

                        <div className="hp-detail-badges">
                            {selectedJob.is_high_demand && <Badge variant="orange"><FaFire size={10} /> High Demand</Badge>}
                            {selectedJob.type && <Badge variant="outline">{selectedJob.type}</Badge>}
                            {selectedJob.category && <Badge variant="default">{selectedJob.category}</Badge>}
                            {selectedJob.salary && <Badge variant="white">{selectedJob.salary}</Badge>}
                        </div>

                        <div className="hp-detail-meta">
                            {selectedJob.location && <span><FaMapMarkerAlt /> {selectedJob.location}</span>}
                            {selectedJob.posted && <span><FaClock /> Posted {selectedJob.posted}</span>}
                        </div>

                        {Array.isArray(selectedJob.tags) && selectedJob.tags.length > 0 && (
                            <div className="hp-detail-section">
                                <h4>Skills</h4>
                                <div className="hp-card-skills">
                                    {selectedJob.tags.map((tag, idx) => (
                                        <Badge key={idx} variant="orange">{tag}</Badge>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="hp-detail-section">
                            <h4>Role Description</h4>
                            <div className="rich-content-render">
                                {parseMarkdown(selectedJob.description || 'No description provided.')}
                            </div>
                        </div>

                        {selectedJob.requirements && (
                            <div className="hp-detail-section">
                                <h4>Requirements</h4>
                                <div className="rich-content-render">
                                    {parseMarkdown(selectedJob.requirements)}
                                </div>
                            </div>
                        )}

                        <div className="hp-detail-footer">
                            <Button
                                variant="secondary"
                                onClick={(e) => toggleSaveJob(selectedJob.id, e)}
                            >
                                {savedJobIds.includes(selectedJob.id) ? <><FaBookmark /> Saved</> : <><FaRegBookmark /> Save</>}
                            </Button>
                            {appliedJobIds.includes(String(selectedJob.id)) ? (
                                <Badge variant="success" style={{ flex: 1, justifyContent: 'center', padding: 'var(--space-3)' }}>
                                    <FaCheckCircle size={13} /> Applied
                                </Badge>
                            ) : (
                                <Button
                                    variant="primary"
                                    style={{ flex: 1 }}
                                    onClick={() => handleApplyFromCardOrDrawer(selectedJob)}
                                >
                                    {selectedJob.external_apply_url
                                        ? <>Apply via {selectedJob.external_platform || 'Partner'} <FaExternalLinkAlt size={12} /></>
                                        : <>Apply Now <FaArrowRight size={12} /></>}
                                </Button>
                            )}
                        </div>
                    </aside>
                </div>
            )}

            {/* Post / Edit Job Modal */}
            {isPosting && (
                <div className="hp-modal-overlay" onClick={() => setIsPosting(false)}>
                    <div className="hp-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-modal-head">
                            <h2>{editingJob ? 'Update Role' : 'Post a New Role'}</h2>
                            <button type="button" className="hp-close-icon" onClick={() => { setIsPosting(false); setEditingJob(null); }}>
                                <FaTimes />
                            </button>
                        </div>
                        <div className="hp-modal-body">
                            <form onSubmit={handlePostJob}>
                                <div className="hp-form-group">
                                    <label>Hiring Organization / Company Name *</label>
                                    <input
                                        required
                                        value={newJob.company}
                                        onChange={(e) => setNewJob({ ...newJob, company: e.target.value })}
                                        placeholder="e.g. Uniswap, Polygon Labs"
                                    />
                                </div>

                                <div className="hp-form-group hp-check-box">
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={newJob.is_high_demand}
                                            onChange={(e) => setNewJob({ ...newJob, is_high_demand: e.target.checked })}
                                        />
                                        <span>High Demand Role (show featured badge)</span>
                                    </label>
                                </div>

                                <div className="hp-form-group relative">
                                    <label>Job Title *</label>
                                    <input
                                        required
                                        value={newJob.title}
                                        onChange={(e) => handleTitleChange(e.target.value)}
                                        placeholder="e.g. Smart Contract Auditor"
                                        autoComplete="off"
                                    />
                                    {titleSuggestions.length > 0 && (
                                        <div className="hp-suggestions-dropdown">
                                            {titleSuggestions.map((s) => (
                                                <div
                                                    key={s}
                                                    className="hp-suggestion-item"
                                                    onClick={() => {
                                                        setNewJob({ ...newJob, title: s });
                                                        setTitleSuggestions([]);
                                                    }}
                                                >
                                                    {s}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="hp-form-row">
                                    <div className="hp-form-group">
                                        <label>Type</label>
                                        <select value={newJob.type} onChange={(e) => setNewJob({ ...newJob, type: e.target.value })}>
                                            <option value="full-time">Full-time</option>
                                            <option value="contract">Contract</option>
                                            <option value="freelance">Freelance</option>
                                            <option value="dao">DAO Contributor</option>
                                        </select>
                                    </div>
                                    <div className="hp-form-group">
                                        <label>Category</label>
                                        <select value={newJob.category} onChange={(e) => setNewJob({ ...newJob, category: e.target.value })}>
                                            <option value="DeFi">DeFi</option>
                                            <option value="NFT">NFT</option>
                                            <option value="DAO">DAO</option>
                                            <option value="Infrastructure">Infrastructure</option>
                                            <option value="GameFi">GameFi</option>
                                            <option value="Other">Other</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="hp-form-row">
                                    <div className="hp-form-group">
                                        <label>Location *</label>
                                        <input required value={newJob.location} onChange={(e) => setNewJob({ ...newJob, location: e.target.value })} placeholder="e.g. Remote / London" />
                                    </div>
                                    <div className="hp-form-group">
                                        <label>Salary / Compensation *</label>
                                        <input required value={newJob.salary_range} onChange={(e) => setNewJob({ ...newJob, salary_range: e.target.value })} placeholder="$100k - $150k or $100/hr" />
                                    </div>
                                </div>

                                <div className="hp-form-group">
                                    <label>Project Logo URL (Optional)</label>
                                    <input value={newJob.logo_url} onChange={(e) => setNewJob({ ...newJob, logo_url: e.target.value })} placeholder="https://..." />
                                </div>

                                <div className="hp-form-group">
                                    <RichTextEditor
                                        label="Role Description"
                                        required
                                        value={newJob.description}
                                        onChange={(val) => setNewJob({ ...newJob, description: val })}
                                        placeholder="What's the role about?"
                                    />
                                </div>

                                <div className="hp-form-group relative">
                                    <label>Skills / Tags (comma separated)</label>
                                    <input
                                        value={newJob.tags}
                                        onChange={(e) => handleTagChange(e.target.value)}
                                        placeholder="React, Solidity, Rust..."
                                        autoComplete="off"
                                    />
                                    {tagSuggestions.length > 0 && (
                                        <div className="hp-suggestions-dropdown">
                                            {tagSuggestions.map((s) => (
                                                <div key={s} className="hp-suggestion-item" onClick={() => selectTag(s)}>{s}</div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="hp-form-group">
                                    <RichTextEditor
                                        label="Requirements"
                                        required
                                        value={newJob.requirements}
                                        onChange={(val) => setNewJob({ ...newJob, requirements: val })}
                                        placeholder="Key skills needed..."
                                    />
                                </div>

                                <div className="hp-referral-box">
                                    <strong>Third-Party Referral Application (Optional)</strong>
                                    <p>Leave empty for direct Hiring Plug applications, or enter an external referral URL.</p>
                                    <div className="hp-form-row">
                                        <div className="hp-form-group">
                                            <label>Platform Name</label>
                                            <input value={newJob.external_platform} onChange={(e) => setNewJob({ ...newJob, external_platform: e.target.value })} placeholder="e.g. micro1" />
                                        </div>
                                        <div className="hp-form-group">
                                            <label>Referral / Apply URL</label>
                                            <input type="url" value={newJob.external_apply_url} onChange={(e) => setNewJob({ ...newJob, external_apply_url: e.target.value })} placeholder="https://..." />
                                        </div>
                                    </div>
                                </div>

                                <div className="hp-modal-actions">
                                    <Button type="button" variant="outline" onClick={() => { setIsPosting(false); setEditingJob(null); }}>Cancel</Button>
                                    <Button type="submit" variant="primary">{editingJob ? 'Update Role' : 'Publish Role'}</Button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .hp-jobs-page {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }

                .hp-jobs-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                }
                .hp-jobs-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-jobs-header h1 {
                    margin: 0;
                    font-size: var(--text-2xl);
                    color: var(--color-text);
                }
                .hp-jobs-header p {
                    margin: var(--space-1) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-jobs-header-actions {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }

                /* Search Toolbar */
                .hp-search-toolbar {
                    display: flex;
                    gap: var(--space-3);
                    align-items: center;
                }
                .hp-search-box {
                    position: relative;
                    flex: 1;
                    display: flex;
                    align-items: center;
                }
                .hp-search-ic {
                    position: absolute;
                    left: var(--space-4);
                    color: var(--color-text-subtle);
                    pointer-events: none;
                }
                .hp-search-box input {
                    width: 100%;
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4) var(--space-3) calc(var(--space-6) + var(--space-4));
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    transition: border-color 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-search-box input::placeholder { color: var(--color-text-subtle); }
                .hp-search-box input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }
                .hp-mobile-filter-btn { display: none !important; }

                /* Filters */
                .hp-desktop-filters {
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-4);
                }
                .hp-filters-content {
                    display: grid;
                    grid-template-columns: repeat(4, minmax(0, 1fr));
                    gap: var(--space-3);
                    align-items: end;
                }
                .hp-filter-group {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-1);
                }
                .hp-filter-group label {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-subtle);
                }
                .hp-filter-group select,
                .hp-filter-group input {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-2) var(--space-3);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    font-family: inherit;
                }
                .hp-filter-group select option {
                    background: var(--color-bg);
                    color: var(--color-text);
                }
                .hp-skill-pills {
                    grid-column: 1 / -1;
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                    padding-top: var(--space-1);
                }
                .hp-skill-pill {
                    padding: 4px var(--space-3);
                    border-radius: var(--radius-full);
                    border: 1px solid var(--color-border);
                    background: transparent;
                    color: var(--color-text-muted);
                    font-size: var(--text-xs);
                    font-weight: 600;
                    transition: all 0.15s ease;
                }
                .hp-skill-pill:hover {
                    border-color: var(--color-primary);
                    color: var(--color-text);
                }
                .hp-skill-pill.active {
                    background: var(--color-primary);
                    border-color: var(--color-primary);
                    color: var(--color-text);
                }

                /* Jobs Grid & Cards */
                .hp-jobs-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-job-card,
                .hp-job-card-skeleton {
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
                .hp-job-card {
                    cursor: pointer;
                }
                .hp-job-card:hover,
                .hp-job-card.is-selected {
                    border-color: var(--color-primary);
                    transform: translateY(-2px);
                    box-shadow: var(--shadow-md);
                }
                .hp-card-top {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-company-logo {
                    width: 44px;
                    height: 44px;
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: var(--color-primary);
                    font-size: 1.2rem;
                    flex-shrink: 0;
                    overflow: hidden;
                }
                .hp-company-logo img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-card-title-wrap {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                .hp-card-badges {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-card-title-wrap h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                    line-height: 1.25;
                }
                .hp-company-name {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    font-weight: 500;
                }
                .hp-save-btn {
                    width: 34px;
                    height: 34px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    transition: all 0.15s ease;
                }
                .hp-save-btn:hover,
                .hp-save-btn.saved {
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                    background: var(--color-primary-soft);
                }

                .hp-card-meta {
                    display: flex;
                    align-items: center;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-card-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }
                .hp-pay-chip {
                    color: var(--color-text) !important;
                    font-weight: 700;
                }
                .hp-card-skills {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-card-footer {
                    margin-top: auto;
                    padding-top: var(--space-3);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                }
                .hp-owner-btns {
                    display: flex;
                    gap: var(--space-1);
                }

                /* Pagination */
                .hp-pagination {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    padding-top: var(--space-2);
                }
                .hp-page-info {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
                .hp-page-controls {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                }
                .hp-page-num {
                    width: 32px;
                    height: 32px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text-muted);
                    font-size: var(--text-xs);
                    font-weight: 600;
                }
                .hp-page-num.active {
                    background: var(--color-primary);
                    border-color: var(--color-primary);
                    color: var(--color-text);
                }

                /* Detail Slide-Over Panel */
                .hp-detail-overlay,
                .hp-drawer-overlay,
                .hp-modal-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.78);
                    backdrop-filter: blur(6px);
                    z-index: 120;
                    display: flex;
                    justify-content: flex-end;
                }
                .hp-modal-overlay {
                    justify-content: center;
                    align-items: center;
                    padding: var(--space-4);
                }
                .hp-detail-panel,
                .hp-filter-drawer {
                    width: 100%;
                    max-width: 540px;
                    height: 100%;
                    background: var(--color-bg);
                    border-left: 1px solid var(--color-border-strong);
                    display: flex;
                    flex-direction: column;
                    padding: var(--space-6);
                    gap: var(--space-5);
                    overflow-y: auto;
                    box-shadow: var(--shadow-md);
                }
                .hp-detail-head,
                .hp-drawer-head,
                .hp-modal-head {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: var(--space-4);
                }
                .hp-detail-company {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-detail-company h2 {
                    margin: 2px 0 0;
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
                .hp-detail-badges {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-detail-meta {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-4);
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-detail-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .hp-detail-section {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    padding-top: var(--space-4);
                    border-top: 1px solid var(--color-border);
                }
                .hp-detail-section h4 {
                    margin: 0;
                    font-size: var(--text-sm);
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: var(--color-primary);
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

                /* Modal & Form */
                .hp-modal-card {
                    width: 100%;
                    max-width: 640px;
                    max-height: 90vh;
                    background: var(--color-bg);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius);
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    box-shadow: var(--shadow-md);
                }
                .hp-modal-head {
                    padding: var(--space-5) var(--space-6);
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-modal-head h2 { margin: 0; font-size: var(--text-xl); }
                .hp-modal-body {
                    padding: var(--space-6);
                    overflow-y: auto;
                }
                .hp-form-group {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    margin-bottom: var(--space-4);
                }
                .hp-form-group label {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-muted);
                }
                .hp-form-group input,
                .hp-form-group select {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    font-family: inherit;
                }
                .hp-form-group select option { background: var(--color-bg); color: var(--color-text); }
                .hp-form-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: var(--space-4);
                }
                .hp-check-box {
                    padding: var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                }
                .hp-check-box label {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    margin: 0;
                    cursor: pointer;
                    color: var(--color-text);
                }
                .hp-check-box input { width: 16px; height: 16px; accent-color: var(--color-primary); }
                .hp-referral-box {
                    padding: var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    margin-bottom: var(--space-4);
                }
                .hp-referral-box p {
                    margin: var(--space-1) 0 var(--space-3);
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-modal-actions {
                    display: flex;
                    justify-content: flex-end;
                    gap: var(--space-3);
                }
                .relative { position: relative; }
                .hp-suggestions-dropdown {
                    position: absolute;
                    top: 100%;
                    left: 0;
                    right: 0;
                    background: var(--color-bg);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius);
                    max-height: 160px;
                    overflow-y: auto;
                    z-index: 30;
                }
                .hp-suggestion-item {
                    padding: var(--space-2) var(--space-3);
                    font-size: var(--text-sm);
                    cursor: pointer;
                }
                .hp-suggestion-item:hover {
                    background: var(--color-primary-soft);
                    color: var(--color-primary);
                }
                .hp-error-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                    padding: var(--space-3) var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-danger);
                    background: var(--color-danger-soft);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                }
                .hp-drawer-foot { margin-top: auto; padding-top: var(--space-4); }

                @media (max-width: 900px) {
                    .hp-jobs-grid { grid-template-columns: 1fr; }
                }

                @media (max-width: 768px) {
                    .hp-desktop-filters { display: none; }
                    .hp-mobile-filter-btn { display: inline-flex !important; }
                    .hp-filters-content { grid-template-columns: 1fr; }
                    .hp-form-row { grid-template-columns: 1fr; }
                }
            `}</style>
        </div>
    );
};

export default Jobs;
