import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaMapMarkerAlt, FaClock, FaMoneyBillWave, FaExternalLinkAlt, FaFire, FaCheckCircle } from 'react-icons/fa';
import { parseMarkdown } from '../utils/markdown';
import { trackJobReferralClick, openExternalJobUrl } from '../utils/jobTracking';
import { savePendingApply } from '../utils/pendingApply';
import { supabase } from '../supabaseClient';
import Button from '../components/Button';
import Modal from '../components/Modal';
import SEO from '../components/SEO';
import { useData } from '../context/useData';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';

const Projects = () => {
    const { projects, getIconComponent, loading, error } = useData();
    const { user } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();
    const [filter, setFilter] = useState('All');
    const [selectedJob, setSelectedJob] = useState(null);
    const [appliedJobIds, setAppliedJobIds] = useState([]);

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

    const renderLogo = (job) => {
        if (job.logoUrl) {
            return <img src={job.logoUrl} alt={job.company} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' }} />;
        }
        return getIconComponent(job.logoIcon);
    };

    // Prioritize non-mock jobs, then sort by date if possible
    const sortedProjects = [...projects].sort((a, b) => {
        const aIsMock = String(a.id).startsWith('mock-');
        const bIsMock = String(b.id).startsWith('mock-');
        if (aIsMock && !bIsMock) return 1;
        if (!aIsMock && bIsMock) return -1;
        return 0;
    });

    const filteredProjects = filter === 'All' ? sortedProjects : sortedProjects.filter(p => p.category === filter);


    const redirectToAuthForApply = (job) => {
        savePendingApply({
            jobId: job.id,
            sourcePath: '/projects',
            isExternal: !!job.external_apply_url,
            externalUrl: job.external_apply_url || null,
        });
        navigate(`/login?next=${encodeURIComponent(`/app/jobs/${job.id}?apply=1`)}`);
    };

    const handleExternalApply = (job) => {
        if (!job?.external_apply_url) return;
        if (!user) {
            redirectToAuthForApply(job);
            return;
        }
        trackJobReferralClick(job.id, job.clicks_count);
        openExternalJobUrl(job.external_apply_url);
    };

    const handleOneClickApply = () => {
        if (!selectedJob) return;
        if (String(selectedJob.id).startsWith('mock-')) {
            showToast('This is a demo listing. Sign in to apply to live ecosystem roles!', 'info');
            return;
        }
        if (!user) {
            redirectToAuthForApply(selectedJob);
            return;
        }
        navigate(`/app/jobs/${selectedJob.id}?apply=1`);
    };

    return (
        <div className="projects-page">
            <SEO
                title="Explore Projects & Web3 Jobs | Hiring Plug"
                description="Browse active Web3 jobs, from DeFi to GameFi. Connect with top protocols and startups in the decentralized ecosystem."
                url="/projects"
            />

            <header className="projects-header">
                <h1>Find Your Next <span className="highlight">Web3 Role</span></h1>
                <p className="subtitle">Curated opportunities from verified ecosystem partners.</p>

                <div className="filter-bar">
                    {['All', 'DeFi', 'NFT', 'DAO', 'Infrastructure', 'GameFi'].map(category => (
                        <button
                            key={category}
                            className={`filter-btn ${filter === category ? 'active' : ''}`}
                            onClick={() => setFilter(category)}
                        >
                            {category}
                        </button>
                    ))}
                </div>
            </header>

            <div className="jobs-container">
                {error && <div className="error-msg" style={{ gridColumn: '1/-1', textAlign: 'center', color: '#e74c3c' }}>Error: {error}</div>}

                {loading ? (
                    <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem' }}>
                        <p>Loading the ecosystem...</p>
                    </div>
                ) : filteredProjects.length === 0 ? (
                    <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem' }}>
                        <p>No jobs found for this category.</p>
                    </div>
                ) : filteredProjects.map(job => (
                    <div key={job.id} className="job-card" onClick={() => setSelectedJob(job)}>
                        {job.is_high_demand && (
                            <span className="high-demand-badge">
                                <FaFire /> HOT
                            </span>
                        )}
                        <div className="job-header">
                            <div className="company-logo">{renderLogo(job)}</div>
                            <div className="job-info">
                                <h3>{job.role}</h3>
                                <p className="company-name">{job.company}</p>
                            </div>
                        </div>

                        <div className="job-meta">
                            <span><FaMapMarkerAlt /> {job.location}</span>
                            <span><FaClock /> {job.type}</span>
                            <span><FaMoneyBillWave /> {job.salary}</span>
                        </div>

                        <div className="job-tags">
                            {job.tags.slice(0, 3).map(tag => (
                                <span key={tag} className="tag">{tag}</span>
                            ))}
                        </div>

                        <div className="job-footer">
                            <span className="posted-at">Posted {job.posted}</span>
                            <span className="view-btn">View Role</span>
                        </div>
                    </div>
                ))}
            </div>

            {/* Detailed Job Modal */}
            {selectedJob && (
                <Modal
                    isOpen={!!selectedJob}
                    onClose={() => setSelectedJob(null)}
                    title={null}
                    maxWidth="800px"
                >
                    <div className="job-modal-content">
                        <div className="modal-header">
                            <div className="modal-logo">{renderLogo(selectedJob)}</div>
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                    <h2>{selectedJob.role}</h2>
                                    {selectedJob.is_high_demand && (
                                        <span className="high-demand-badge">
                                            <FaFire /> High Demand
                                        </span>
                                    )}
                                </div>
                                <p className="modal-company">
                                    {selectedJob.company || selectedJob.external_platform || 'Hiring Partner'} • {selectedJob.location}
                                    {selectedJob.external_apply_url && (
                                        <span className="partner-badge">
                                            Via {selectedJob.external_platform || 'Partner'}
                                        </span>
                                    )}
                                </p>
                            </div>
                        </div>

                        <div className="modal-body">
                            <div className="modal-section">
                                <h4>Description</h4>
                                <div className="rendered-markdown-section">
                                    {parseMarkdown(selectedJob.description)}
                                </div>
                            </div>

                            {selectedJob.requirements && (
                                <div className="modal-section">
                                    <h4>Requirements</h4>
                                    <div className="rendered-markdown-section">
                                        {parseMarkdown(selectedJob.requirements)}
                                    </div>
                                </div>
                            )}

                            {selectedJob.tags && selectedJob.tags.length > 0 && (
                                <div className="modal-section">
                                    <h4>Key Skills</h4>
                                    <div className="modal-tags">
                                        {selectedJob.tags.map(tag => (
                                            <span key={tag} className="tag">{tag}</span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="modal-application">
                            {appliedJobIds.includes(String(selectedJob.id)) ? (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '0.9rem', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.14)', border: '1px solid rgba(34, 197, 94, 0.35)', color: '#22c55e', fontWeight: 700 }}>
                                    <FaCheckCircle /> Applied
                                </div>
                            ) : selectedJob.external_apply_url ? (
                                <div className="external-apply-wrapper" style={{ textAlign: 'center', padding: '1rem 0' }}>
                                    <Button
                                        variant="primary"
                                        onClick={() => handleExternalApply(selectedJob)}
                                        className="full-width-btn external-apply-btn"
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '8px',
                                            fontSize: '1.05rem',
                                            padding: '0.9rem',
                                            width: '100%'
                                        }}
                                    >
                                        <span>{user ? `Apply via ${selectedJob.external_platform || 'Partner Platform'}` : 'Sign in to Apply'}</span>
                                        <FaExternalLinkAlt />
                                    </Button>
                                    <p style={{ marginTop: '0.8rem', color: '#888', fontSize: '0.85rem' }}>
                                        {user
                                            ? `You will be redirected to ${selectedJob.external_platform || 'the partner website'} to complete your application.`
                                            : 'Sign in to apply for this job and continue to the partner listing.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="quick-apply-actions">
                                    <Button variant="primary" onClick={handleOneClickApply} className="full-width-btn">
                                        {String(selectedJob.id).startsWith('mock-')
                                            ? 'Sample Listing (View Live Board)'
                                            : user
                                                ? 'Apply on Hiring Plug'
                                                : 'Sign in to Apply'}
                                    </Button>
                                    {!user && (
                                        <p style={{ marginTop: '0.75rem', color: '#888', fontSize: '0.85rem' }}>
                                            Sign in or create a talent profile to submit your CV and track applications.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </Modal>
            )}

            <style>{`

                /* Diagonal ribbon badge for high-demand cards */
                .job-card .high-demand-badge {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 4px;
                    position: absolute;
                    top: 18px;
                    right: -32px;
                    width: 130px;
                    padding: 5px 0;
                    background: linear-gradient(90deg, #c43a00 0%, #e85000 45%, #ff7a00 100%);
                    color: #fff;
                    font-size: 0.6rem;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 1px;
                    transform: rotate(45deg);
                    transform-origin: center center;
                    z-index: 3;
                    box-shadow:
                        0 2px 10px rgba(255, 80, 0, 0.5),
                        inset 0 1px 0 rgba(255,255,255,0.15);
                    pointer-events: none;
                }
                .job-card .high-demand-badge::after {
                    content: '';
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(
                        105deg,
                        transparent 30%,
                        rgba(255,255,255,0.22) 50%,
                        transparent 70%
                    );
                    background-size: 200% 100%;
                    animation: shimmerSlide 2.8s ease-in-out infinite;
                }
                .modal-header .high-demand-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    background: rgba(255, 87, 34, 0.18);
                    color: #ff6b2b;
                    border: 1px solid rgba(255, 87, 34, 0.4);
                    padding: 3px 10px;
                    border-radius: 99px;
                    font-size: 0.78rem;
                    font-weight: 700;
                }
                @keyframes shimmerSlide {
                    0%   { background-position: 200% center; }
                    100% { background-position: -200% center; }
                }

                .partner-badge {
                    margin-left: 10px;
                    background: rgba(237, 80, 0, 0.15);
                    color: var(--primary-orange);
                    border: 1px solid rgba(237, 80, 0, 0.3);
                    padding: 2px 8px;
                    border-radius: 4px;
                    font-size: 0.75rem;
                    font-weight: 600;
                }
                .rendered-markdown-section {
                    margin-top: 0.5rem;
                }

                .projects-page {
                    max-width: 1000px;
                    margin: 0 auto;
                    padding: 4rem 20px;
                    min-height: 100vh;
                }

                /* Header */
                .projects-header {
                    text-align: center;
                    margin-bottom: 4rem;
                }
                .projects-header h1 {
                    font-size: 2.5rem;
                    margin-bottom: 1rem;
                }
                .highlight {
                    color: var(--primary-orange);
                    background: -webkit-linear-gradient(45deg, var(--primary-orange), #ff8c00);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .subtitle {
                    color: #888;
                    margin-bottom: 2.5rem;
                    font-size: 1.1rem;
                }

                .filter-bar {
                    display: flex;
                    justify-content: center;
                    gap: 0.8rem;
                    flex-wrap: wrap;
                }
                .filter-btn {
                    padding: 0.6rem 1.2rem;
                    background: rgba(255,255,255,0.05);
                    border: 1px solid #333;
                    border-radius: 50px;
                    color: #aaa;
                    font-size: 0.9rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .filter-btn:hover, .filter-btn.active {
                    background: var(--primary-orange);
                    color: #fff;
                    border-color: var(--primary-orange);
                }

                /* Jobs Grid */
                .jobs-container {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
                    gap: 1.5rem;
                }

                .job-card {
                    background: #0a0a0a;
                    border: 1px solid #222;
                    border-radius: 12px;
                    padding: 1.5rem;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    flex-direction: column;
                    position: relative;
                    overflow: hidden;
                }
                .job-card:hover {
                    border-color: #444;
                    transform: translateY(-2px);
                    box-shadow: 0 8px 20px rgba(0,0,0,0.4);
                }
                
                .job-header {
                    display: flex;
                    align-items: flex-start;
                    gap: 1rem;
                    margin-bottom: 1rem;
                }
                .company-logo {
                    width: 48px;
                    height: 48px;
                    background: #1a1a1a;
                    border-radius: 8px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.5rem;
                    color: var(--primary-orange);
                    flex-shrink: 0;
                }
                .job-info h3 {
                    font-size: 1.1rem;
                    margin-bottom: 0.25rem;
                    color: #fff;
                }
                .company-name {
                    color: #888;
                    font-size: 0.9rem;
                }

                .job-meta {
                    display: flex;
                    gap: 1rem;
                    font-size: 0.85rem;
                    color: #777;
                    margin-bottom: 1rem;
                    flex-wrap: wrap;
                }
                .job-meta span {
                    display: flex;
                    align-items: center;
                    gap: 0.4rem;
                }

                .job-tags {
                    display: flex;
                    gap: 0.5rem;
                    margin-bottom: 1.5rem;
                    flex-wrap: wrap;
                }
                .tag {
                    background: rgba(255,255,255,0.05);
                    padding: 0.25rem 0.6rem;
                    border-radius: 4px;
                    font-size: 0.75rem;
                    color: #aaa;
                }

                .job-footer {
                    margin-top: auto;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    border-top: 1px solid #1a1a1a;
                    padding-top: 1rem;
                }
                .posted-at {
                    font-size: 0.8rem;
                    color: #555;
                }
                .view-btn {
                    color: var(--primary-orange);
                    font-weight: 500;
                    font-size: 0.9rem;
                }

                /* Modal Styles */
                .job-modal-content {
                    color: #fff;
                }
                .modal-header {
                    display: flex;
                    gap: 1.2rem;
                    align-items: center;
                    border-bottom: 1px solid #222;
                    padding-bottom: 1.5rem;
                    margin-bottom: 1.5rem;
                }
                .modal-logo {
                    width: 64px;
                    height: 64px;
                    background: #111;
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 2rem;
                    color: var(--primary-orange);
                }
                .modal-company {
                    color: #888;
                    font-size: 1rem;
                    margin-top: 0.25rem;
                }
                
                .modal-body {
                    margin-bottom: 2rem;
                }
                .modal-section {
                    margin-bottom: 1.5rem;
                }
                .modal-section h4 {
                    font-size: 0.9rem;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: #666;
                    margin-bottom: 0.8rem;
                }
                .modal-section p {
                    line-height: 1.6;
                    color: #ccc;
                }
                .modal-tags {
                    display: flex;
                    gap: 0.5rem;
                }

                /* Application Section */
                .modal-application {
                    background: #0a0a0a;
                    border: 1px solid #222;
                    border-radius: 8px;
                    padding: 1.5rem;
                }
                .quick-apply-actions {
                    text-align: center;
                }
                .full-width-btn {
                    width: 100%;
                    padding: 0.8rem !important;
                    font-size: 1rem !important;
                }
                .divider-text {
                    margin: 0.8rem 0;
                    color: #444;
                    font-size: 0.9rem;
                    position: relative;
                }
                .text-btn {
                    background: none;
                    border: none;
                    color: #888;
                    text-decoration: underline;
                    cursor: pointer;
                    font-size: 0.9rem;
                }
                .text-btn:hover {
                    color: #fff;
                }

                /* Success State */
                .success-message {
                    text-align: center;
                    padding: 1rem;
                }
                .success-icon {
                    font-size: 3rem;
                    color: #4cd137;
                    margin-bottom: 1rem;
                }

                /* Custom Form */
                .custom-apply-form {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }
                .form-group label {
                    display: block;
                    font-size: 0.9rem;
                    color: #aaa;
                    margin-bottom: 0.5rem;
                }
                .form-group textarea {
                    width: 100%;
                    background: #111;
                    border: 1px solid #333;
                    border-radius: 6px;
                    padding: 0.8rem;
                    color: #fff;
                    resize: vertical;
                }
                .file-input-wrapper {
                    border: 1px dashed #444;
                    padding: 1rem;
                    text-align: center;
                    border-radius: 6px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.5rem;
                    color: #888;
                    position: relative;
                }
                .file-input-wrapper input {
                    position: absolute;
                    opacity: 0;
                    width: 100%;
                    height: 100%;
                    top: 0; left: 0; cursor: pointer;
                }
                .form-actions {
                    display: flex;
                    justify-content: flex-end;
                    gap: 1rem;
                    margin-top: 0.5rem;
                }
                .cancel-btn {
                    background: none;
                    border: 1px solid #333;
                    color: #aaa;
                    padding: 0.6rem 1.2rem;
                    border-radius: 4px;
                }

                @media (max-width: 600px) {
                    .projects-header h1 {
                        font-size: 2rem;
                    }
                    .modal-header {
                        flex-direction: column;
                        text-align: center;
                    }
                }
            `}</style>
        </div>
    );
};

export default Projects;
