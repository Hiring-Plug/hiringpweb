import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FaMapMarkerAlt,
    FaClock,
    FaMoneyBillWave,
    FaExternalLinkAlt,
    FaFire,
    FaCheckCircle,
    FaSearch,
    FaBriefcase,
    FaTimes,
    FaArrowRight,
    FaBuilding,
} from 'react-icons/fa';
import { parseMarkdown } from '../utils/markdown';
import { trackJobReferralClick, openExternalJobUrl } from '../utils/jobTracking';
import { savePendingApply } from '../utils/pendingApply';
import { sortJobsHotFirst } from '../utils/jobSorting';
import { supabase } from '../supabaseClient';
import Button from '../components/Button';
import Badge from '../components/Badge';
import EmptyState from '../components/EmptyState';
import Skeleton from '../components/Skeleton';
import SEO from '../components/SEO';
import { useData } from '../context/useData';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';

const CATEGORIES = ['All', 'DeFi', 'NFT', 'DAO', 'Infrastructure', 'GameFi', 'Other'];

const Projects = () => {
    const { projects, getIconComponent, loading, error, refreshData } = useData();
    const { user } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const [categoryFilter, setCategoryFilter] = useState('All');
    const [typeFilter, setTypeFilter] = useState('all');
    const [remoteOnly, setRemoteOnly] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedJob, setSelectedJob] = useState(null);
    const [appliedJobIds, setAppliedJobIds] = useState([]);

    useEffect(() => {
        let cancelled = false;
        if (!user?.id || !supabase) {
            Promise.resolve().then(() => {
                if (!cancelled) setAppliedJobIds([]);
            });
            return () => {
                cancelled = true;
            };
        }
        supabase
            .from('applications')
            .select('job_id')
            .eq('applicant_id', user.id)
            .then(({ data }) => {
                if (!cancelled && data) setAppliedJobIds(data.map((r) => String(r.job_id)));
            });
        return () => {
            cancelled = true;
        };
    }, [user?.id]);

    // Only keep real jobs stored in Supabase and posted by a user, with Hot jobs first
    const supabaseJobs = useMemo(
        () =>
            projects
                .filter((job) => !String(job.id).startsWith('mock-') && Boolean(job.project_id))
                .sort(sortJobsHotFirst),
        [projects],
    );

    const filteredJobs = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return supabaseJobs.filter((job) => {
            if (categoryFilter !== 'All' && (job.category || 'Other') !== categoryFilter) {
                return false;
            }
            if (typeFilter !== 'all' && (job.type || '').toLowerCase() !== typeFilter) {
                return false;
            }
            if (remoteOnly && !(job.location || '').toLowerCase().includes('remote')) {
                return false;
            }
            if (q) {
                const tagsStr = Array.isArray(job.tags) ? job.tags.join(' ') : '';
                const haystack = `${job.role || ''} ${job.company || ''} ${job.location || ''} ${job.category || ''} ${tagsStr}`.toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [supabaseJobs, categoryFilter, typeFilter, remoteOnly, searchQuery]);

    const categoryCounts = useMemo(() => {
        const counts = { All: supabaseJobs.length };
        for (const cat of CATEGORIES.slice(1)) {
            counts[cat] = supabaseJobs.filter((j) => (j.category || 'Other') === cat).length;
        }
        return counts;
    }, [supabaseJobs]);

    const renderLogo = (job) => {
        if (job.logoUrl) {
            return <img src={job.logoUrl} alt={job.company} />;
        }
        const IconComp = getIconComponent ? getIconComponent(job.logoIcon) : null;
        return IconComp || <FaBuilding />;
    };

    const redirectToAuthForApply = (job) => {
        savePendingApply({
            jobId: job.id,
            sourcePath: '/projects',
            isExternal: !!job.external_apply_url,
            externalUrl: job.external_apply_url || null,
        });
        navigate(`/login?next=${encodeURIComponent(`/app/jobs/${job.id}?apply=1`)}`);
    };

    const handleApplyClick = (job, e) => {
        if (e) e.stopPropagation();
        if (!user) {
            redirectToAuthForApply(job);
            return;
        }
        if (appliedJobIds.includes(String(job.id))) {
            showToast('You have already applied to this role.', 'info');
            return;
        }
        if (job.external_apply_url) {
            trackJobReferralClick(job.id, job.clicks_count);
            openExternalJobUrl(job.external_apply_url);
            return;
        }
        navigate(`/app/jobs/${job.id}?apply=1`);
    };

    const clearFilters = () => {
        setCategoryFilter('All');
        setTypeFilter('all');
        setRemoteOnly(false);
        setSearchQuery('');
    };

    const hasActiveFilters =
        categoryFilter !== 'All' || typeFilter !== 'all' || remoteOnly || searchQuery.trim().length > 0;

    return (
        <div className="hp-proj-page">
            <SEO
                title="Open Roles & Projects | Hiring Plug"
                description="Browse live Web3 jobs posted by real teams across DeFi, Infrastructure, NFTs, and DAOs."
                url="/projects"
            />

            {/* Header */}
            <header className="hp-proj-header">
                <div className="hp-proj-header-inner">
                    <div className="hp-proj-title-block">
                        <div className="hp-proj-title-row">
                            <h1>
                                Open <span className="hp-proj-accent">Web3 Roles</span>
                            </h1>
                            <Badge variant="orange">{supabaseJobs.length} live</Badge>
                        </div>
                        <p>
                            Live opportunities posted directly by hiring teams on Hiring Plug.
                        </p>
                    </div>

                    {/* Search + Quick Filters */}
                    <div className="hp-proj-controls">
                        <div className="hp-proj-search">
                            <FaSearch className="hp-proj-search-ic" />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by role, company, or skill..."
                                aria-label="Search jobs"
                            />
                        </div>

                        <select
                            className="hp-proj-select"
                            value={typeFilter}
                            onChange={(e) => setTypeFilter(e.target.value)}
                            aria-label="Filter by job type"
                        >
                            <option value="all">All types</option>
                            <option value="full-time">Full-time</option>
                            <option value="contract">Contract</option>
                            <option value="freelance">Freelance</option>
                            <option value="dao">DAO Contributor</option>
                        </select>

                        <button
                            type="button"
                            className={`hp-remote-toggle ${remoteOnly ? 'active' : ''}`}
                            onClick={() => setRemoteOnly((prev) => !prev)}
                        >
                            Remote only
                        </button>
                    </div>

                    {/* Category Pills */}
                    <div className="hp-cat-bar" role="tablist" aria-label="Job categories">
                        {CATEGORIES.map((cat) => {
                            const count = categoryCounts[cat] || 0;
                            if (cat !== 'All' && count === 0) return null;
                            const isActive = categoryFilter === cat;
                            return (
                                <button
                                    key={cat}
                                    type="button"
                                    className={`hp-cat-pill ${isActive ? 'active' : ''}`}
                                    onClick={() => setCategoryFilter(cat)}
                                >
                                    <span>{cat}</span>
                                    <span className="hp-cat-count">{count}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </header>

            {/* Main Board */}
            <main className="hp-proj-main">
                {error && (
                    <div className="hp-proj-error">
                        <span>Could not load jobs: {error}</span>
                        <Button size="sm" variant="outline" onClick={() => refreshData && refreshData()}>
                            Retry
                        </Button>
                    </div>
                )}

                {loading ? (
                    <div className="hp-proj-grid">
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                            <div key={i} className="hp-proj-skel">
                                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                    <Skeleton width="46px" height="46px" />
                                    <div style={{ flex: 1 }}>
                                        <Skeleton width="65%" height="1.1rem" style={{ marginBottom: '6px' }} />
                                        <Skeleton width="40%" height="0.85rem" />
                                    </div>
                                </div>
                                <Skeleton width="85%" height="0.9rem" />
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <Skeleton width="60px" height="24px" />
                                    <Skeleton width="72px" height="24px" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : filteredJobs.length === 0 ? (
                    <EmptyState
                        icon={<FaBriefcase />}
                        title={supabaseJobs.length === 0 ? 'No open roles right now' : 'No matching roles found'}
                        description={
                            supabaseJobs.length === 0
                                ? 'Check back soon as new teams post openings.'
                                : 'Try clearing your search or switching filters.'
                        }
                        actionLabel={hasActiveFilters ? 'Clear Filters' : undefined}
                        onAction={hasActiveFilters ? clearFilters : undefined}
                    />
                ) : (
                    <div className="hp-proj-grid">
                        {filteredJobs.map((job) => {
                            const tags = Array.isArray(job.tags) ? job.tags : [];
                            const isApplied = appliedJobIds.includes(String(job.id));

                            return (
                                <article
                                    key={job.id}
                                    className={`hp-proj-card ${selectedJob?.id === job.id ? 'is-selected' : ''}`}
                                    onClick={() => setSelectedJob(job)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') setSelectedJob(job);
                                    }}
                                >
                                    <div className="hp-card-head">
                                        <div className="hp-card-logo">{renderLogo(job)}</div>
                                        <div className="hp-card-titles">
                                            <div className="hp-card-badges">
                                                {job.is_high_demand && (
                                                    <Badge variant="orange"><FaFire size={10} /> Hot</Badge>
                                                )}
                                                {job.category && <Badge variant="default">{job.category}</Badge>}
                                                {job.type && <Badge variant="outline">{job.type}</Badge>}
                                            </div>
                                            <h3>{job.role}</h3>
                                            <span className="hp-card-company">
                                                {job.company || job.external_platform || 'Hiring Partner'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="hp-card-meta">
                                        {job.salary && (
                                            <span className="hp-pay"><FaMoneyBillWave /> {job.salary}</span>
                                        )}
                                        {job.location && (
                                            <span><FaMapMarkerAlt /> {job.location}</span>
                                        )}
                                        {job.posted && (
                                            <span><FaClock /> {job.posted}</span>
                                        )}
                                    </div>

                                    {tags.length > 0 && (
                                        <div className="hp-card-tags">
                                            {tags.slice(0, 4).map((tag, idx) => (
                                                <Badge key={idx} variant="default">{tag}</Badge>
                                            ))}
                                            {tags.length > 4 && (
                                                <Badge variant="outline">+{tags.length - 4}</Badge>
                                            )}
                                        </div>
                                    )}

                                    <div className="hp-card-foot">
                                        <span className="hp-view-link">View details</span>
                                        {isApplied ? (
                                            <Badge variant="success"><FaCheckCircle size={11} /> Applied</Badge>
                                        ) : (
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                onClick={(e) => handleApplyClick(job, e)}
                                            >
                                                {!user ? 'Sign in to Apply' : job.external_apply_url ? (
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
                )}
            </main>

            {/* Slide-Over Detail Panel */}
            {selectedJob && (
                <div className="hp-drawer-overlay" onClick={() => setSelectedJob(null)}>
                    <aside className="hp-detail-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="hp-drawer-head">
                            <div className="hp-drawer-company">
                                <div className="hp-card-logo">{renderLogo(selectedJob)}</div>
                                <div>
                                    <span className="hp-card-company">
                                        {selectedJob.company || selectedJob.external_platform || 'Hiring Partner'}
                                    </span>
                                    <h2>{selectedJob.role}</h2>
                                </div>
                            </div>
                            <button
                                type="button"
                                className="hp-close-btn"
                                onClick={() => setSelectedJob(null)}
                                aria-label="Close job details"
                            >
                                <FaTimes />
                            </button>
                        </div>

                        <div className="hp-card-badges">
                            {selectedJob.is_high_demand && <Badge variant="orange"><FaFire size={10} /> High Demand</Badge>}
                            {selectedJob.type && <Badge variant="outline">{selectedJob.type}</Badge>}
                            {selectedJob.category && <Badge variant="default">{selectedJob.category}</Badge>}
                            {selectedJob.salary && <Badge variant="white">{selectedJob.salary}</Badge>}
                        </div>

                        <div className="hp-drawer-meta">
                            {selectedJob.location && <span><FaMapMarkerAlt /> {selectedJob.location}</span>}
                            {selectedJob.posted && <span><FaClock /> Posted {selectedJob.posted}</span>}
                        </div>

                        {Array.isArray(selectedJob.tags) && selectedJob.tags.length > 0 && (
                            <div className="hp-drawer-section">
                                <h4>Skills</h4>
                                <div className="hp-card-tags">
                                    {selectedJob.tags.map((tag, idx) => (
                                        <Badge key={idx} variant="orange">{tag}</Badge>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="hp-drawer-section">
                            <h4>About the Role</h4>
                            <div className="rich-content-render">
                                {parseMarkdown(selectedJob.description || 'No description provided.')}
                            </div>
                        </div>

                        {selectedJob.requirements && (
                            <div className="hp-drawer-section">
                                <h4>Requirements</h4>
                                <div className="rich-content-render">
                                    {parseMarkdown(selectedJob.requirements)}
                                </div>
                            </div>
                        )}

                        <div className="hp-drawer-foot">
                            {appliedJobIds.includes(String(selectedJob.id)) ? (
                                <Badge variant="success" style={{ width: '100%', justifyContent: 'center', padding: 'var(--space-3)' }}>
                                    <FaCheckCircle size={13} /> Applied
                                </Badge>
                            ) : (
                                <Button
                                    variant="primary"
                                    size="lg"
                                    style={{ width: '100%' }}
                                    onClick={() => handleApplyClick(selectedJob)}
                                >
                                    {!user ? (
                                        <>Sign in to Apply <FaArrowRight size={12} /></>
                                    ) : selectedJob.external_apply_url ? (
                                        <>Apply via {selectedJob.external_platform || 'Partner'} <FaExternalLinkAlt size={12} /></>
                                    ) : (
                                        <>Apply Now <FaArrowRight size={12} /></>
                                    )}
                                </Button>
                            )}
                        </div>
                    </aside>
                </div>
            )}

            <style>{`
                .hp-proj-page {
                    min-height: 100vh;
                    background: var(--color-bg);
                    color: var(--color-text);
                    padding-bottom: var(--space-8);
                }

                /* Header */
                .hp-proj-header {
                    padding: 140px var(--space-5) var(--space-6);
                    border-bottom: 1px solid var(--color-border);
                    background: radial-gradient(circle at 80% 0%, rgba(237, 80, 0, 0.12), transparent 45%);
                }
                .hp-proj-header-inner {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }
                .hp-proj-title-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-proj-header h1 {
                    margin: 0;
                    font-size: clamp(1.9rem, 4vw, 2.75rem);
                    letter-spacing: -0.02em;
                }
                .hp-proj-accent { color: var(--color-primary); }
                .hp-proj-title-block p {
                    margin: var(--space-1) 0 0;
                    color: var(--color-text-muted);
                    font-size: var(--text-base);
                }

                .hp-proj-controls {
                    display: flex;
                    gap: var(--space-3);
                    align-items: center;
                    flex-wrap: wrap;
                }
                .hp-proj-search {
                    position: relative;
                    flex: 1;
                    min-width: 220px;
                    display: flex;
                    align-items: center;
                }
                .hp-proj-search-ic {
                    position: absolute;
                    left: var(--space-4);
                    color: var(--color-text-subtle);
                    pointer-events: none;
                }
                .hp-proj-search input {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4) var(--space-3) calc(var(--space-6) + var(--space-4));
                    color: var(--color-text);
                    font-size: var(--text-sm);
                }
                .hp-proj-search input::placeholder { color: var(--color-text-subtle); }
                .hp-proj-search input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }
                .hp-proj-select {
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    font-family: inherit;
                }
                .hp-proj-select option {
                    background: var(--color-bg);
                    color: var(--color-text);
                }
                .hp-remote-toggle {
                    padding: var(--space-3) var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-text-muted);
                    font-size: var(--text-sm);
                    font-weight: 600;
                    transition: all 0.18s ease;
                }
                .hp-remote-toggle.active {
                    background: var(--color-primary-soft);
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                }

                .hp-cat-bar {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-cat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-2) var(--space-3);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: transparent;
                    color: var(--color-text-muted);
                    font-size: var(--text-xs);
                    font-weight: 600;
                    transition: all 0.15s ease;
                }
                .hp-cat-pill:hover {
                    border-color: var(--color-primary);
                    color: var(--color-text);
                }
                .hp-cat-pill.active {
                    background: var(--color-primary);
                    border-color: var(--color-primary);
                    color: var(--color-text);
                }
                .hp-cat-count {
                    font-size: 0.7rem;
                    opacity: 0.8;
                }

                /* Main Grid */
                .hp-proj-main {
                    max-width: 1200px;
                    margin: 0 auto;
                    padding: var(--space-6) var(--space-5);
                }
                .hp-proj-error {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                    padding: var(--space-3) var(--space-4);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-danger);
                    background: var(--color-danger-soft);
                    margin-bottom: var(--space-5);
                    font-size: var(--text-sm);
                }
                .hp-proj-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-proj-card,
                .hp-proj-skel {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                    transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-proj-card { cursor: pointer; }
                .hp-proj-card:hover,
                .hp-proj-card.is-selected {
                    border-color: var(--color-primary);
                    transform: translateY(-2px);
                    box-shadow: var(--shadow-md);
                }

                .hp-card-head {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-card-logo {
                    width: 46px;
                    height: 46px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    background: var(--color-surface-elevated);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.2rem;
                    flex-shrink: 0;
                    overflow: hidden;
                }
                .hp-card-logo img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .hp-card-titles {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                .hp-card-badges {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-card-titles h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                    line-height: 1.25;
                }
                .hp-card-company {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    font-weight: 500;
                }

                .hp-card-meta {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-4);
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-card-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }
                .hp-pay {
                    color: var(--color-text) !important;
                    font-weight: 700;
                }
                .hp-card-tags {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }
                .hp-card-foot {
                    margin-top: auto;
                    padding-top: var(--space-3);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                }
                .hp-view-link {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    font-weight: 600;
                }

                /* Centered Job Detail Popup */
                .hp-drawer-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.78);
                    backdrop-filter: blur(6px);
                    z-index: 1200;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: var(--space-4);
                }
                .hp-detail-drawer {
                    width: 100%;
                    max-width: 680px;
                    max-height: 88vh;
                    background: var(--color-bg);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                    overflow-y: auto;
                    box-shadow: var(--shadow-md);
                }
                .hp-drawer-head {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-drawer-company {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-drawer-company h2 {
                    margin: 2px 0 0;
                    font-size: var(--text-xl);
                }
                .hp-close-btn {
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
                .hp-close-btn:hover {
                    border-color: var(--color-primary);
                    color: var(--color-primary);
                }
                .hp-drawer-meta {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-4);
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
                .hp-drawer-meta span {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .hp-drawer-section {
                    padding-top: var(--space-4);
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }
                .hp-drawer-section h4 {
                    margin: 0;
                    font-size: var(--text-xs);
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    color: var(--color-primary);
                }
                .hp-drawer-foot {
                    margin-top: auto;
                    padding-top: var(--space-4);
                    border-top: 1px solid var(--color-border);
                    position: sticky;
                    bottom: 0;
                    background: var(--color-bg);
                }

                @media (max-width: 900px) {
                    .hp-proj-grid { grid-template-columns: 1fr; }
                }
                @media (max-width: 480px) {
                    .hp-proj-header { padding: 112px var(--space-4) var(--space-5); }
                    .hp-proj-main { padding: var(--space-5) var(--space-4); }
                }
            `}</style>
        </div>
    );
};

export default Projects;
