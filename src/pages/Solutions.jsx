import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FaFingerprint,
    FaGlobe,
    FaFileContract,
    FaUsers,
    FaGithub,
    FaArrowRight,
    FaBolt,
    FaComments,
    FaCheckCircle,
    FaTimesCircle,
    FaLayerGroup,
    FaWallet,
    FaFileAlt,
    FaChartLine,
} from 'react-icons/fa';
import Button from '../components/Button';
import Badge from '../components/Badge';
import Tabs from '../components/Tabs';
import SEO from '../components/SEO';

const TALENT_PILLARS = [
    {
        icon: <FaFileAlt />,
        tag: 'Fast setup',
        title: 'Turn your CV into a profile',
        description: 'Upload a PDF or Word resume and we pull out your skills, work history, and education. Review and edit everything before it goes live.',
    },
    {
        icon: <FaComments />,
        tag: 'Direct chat',
        title: 'Talk straight to the team',
        description: 'No more sending applications into a void. When you apply, you can message the hiring team directly inside the app.',
    },
    {
        icon: <FaChartLine />,
        tag: 'Clear status',
        title: 'See where you stand',
        description: 'Follow every application from Pending to Shortlisted to Hired instead of wondering if anyone read it.',
    },
    {
        icon: <FaWallet />,
        tag: 'Flexible sign-in',
        title: 'Email code or wallet login',
        description: 'Sign in with a 6-digit email code or your EVM wallet. No passwords to forget, and your profile stays with you.',
    },
];

const PROJECT_PILLARS = [
    {
        icon: <FaBolt />,
        tag: 'Quick posting',
        title: 'Publish a role in minutes',
        description: 'Post full-time, contract, or DAO roles with clear pay, skill tags, and optional featured placement.',
    },
    {
        icon: <FaUsers />,
        tag: 'Easy screening',
        title: 'Compare candidates side by side',
        description: 'Every applicant has skills, experience, and attached CVs in the same clean layout instead of scattered DMs.',
    },
    {
        icon: <FaLayerGroup />,
        tag: 'Built-in pipeline',
        title: 'Shortlist and message in one place',
        description: 'Move candidates across stages, reject or hire with one click, and start a chat right from their application.',
    },
    {
        icon: <FaGlobe />,
        tag: 'Wider reach',
        title: 'Public and member job boards',
        description: 'Every open role shows up on the public board and inside the talent dashboard at the same time.',
    },
];

const JOURNEY_STEPS = [
    {
        num: '01',
        title: 'Build your profile',
        body: 'Verify your email or wallet and set up your profile in under two minutes with your skills, experience, and links.',
    },
    {
        num: '02',
        title: 'Find the right match',
        body: 'Teams post roles with clear pay and requirements. Candidates filter by job type, remote status, pay range, and skills.',
    },
    {
        num: '03',
        title: 'Talk and hire directly',
        body: 'Shortlist strong applicants, open a chat thread, and go from first message to hire without agency fees.',
    },
];

const Solutions = () => {
    const navigate = useNavigate();
    const [audienceTab, setAudienceTab] = useState('talent');

    const activePillars = audienceTab === 'talent' ? TALENT_PILLARS : PROJECT_PILLARS;

    return (
        <div className="hp-sol-page">
            <SEO
                title="Solutions | Hiring Plug"
                description="How Hiring Plug helps Web3 teams and builders find each other without messy DMs or slow agencies."
                url="/solutions"
            />

            {/* 1. Hero Pitch Section */}
            <section className="hp-sol-hero">
                <div className="hp-sol-hero-inner">
                    <h1 className="hp-sol-h1">
                        Web3 moves fast.{' '}
                        <span className="hp-sol-accent">Hiring should too.</span>
                    </h1>

                    <p className="hp-sol-lead">
                        Teams lose weeks digging through Telegram DMs and unverified resumes, while skilled builders get buried in crowded inboxes. Hiring Plug puts verified profiles, open roles, and direct messaging in one place.
                    </p>

                    <div className="hp-sol-hero-actions">
                        <Button variant="primary" size="lg" onClick={() => navigate('/signup')}>
                            Get Started <FaArrowRight size={13} />
                        </Button>
                        <Button variant="secondary" size="lg" onClick={() => navigate('/projects')}>
                            Explore Open Roles
                        </Button>
                    </div>

                    <div className="hp-sol-proof-strip">
                        <div className="hp-proof-item">
                            <strong>Under 2 min</strong>
                            <span>To set up your profile</span>
                        </div>
                        <div className="hp-proof-divider" />
                        <div className="hp-proof-item">
                            <strong>0%</strong>
                            <span>Recruiter fees</span>
                        </div>
                        <div className="hp-proof-divider" />
                        <div className="hp-proof-item">
                            <strong>Global</strong>
                            <span>Wallet and email sign-in</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* 2. The Contrast */}
            <section className="hp-sol-section">
                <div className="hp-sol-section-head">
                    <span className="hp-chapter-label">The Shift</span>
                    <h2>Why old job boards fall short in Web3</h2>
                    <p>
                        Crypto teams work across time zones and move quickly. Traditional hiring tools were built for slow HR queues and local offices.
                    </p>
                </div>

                <div className="hp-contrast-grid">
                    <div className="hp-contrast-card is-old">
                        <div className="hp-contrast-head">
                            <Badge variant="outline">Before Hiring Plug</Badge>
                            <h3>Scattered and slow</h3>
                        </div>
                        <ul>
                            <li><FaTimesCircle className="ic-bad" /> Talent spread across Discord, X, and Telegram threads</li>
                            <li><FaTimesCircle className="ic-bad" /> Plain PDFs with no clear Web3 skills or context</li>
                            <li><FaTimesCircle className="ic-bad" /> Applicants left waiting with no status updates</li>
                            <li><FaTimesCircle className="ic-bad" /> High agency fees that slow down small teams</li>
                        </ul>
                    </div>

                    <div className="hp-contrast-card is-new">
                        <div className="hp-contrast-head">
                            <Badge variant="solid">With Hiring Plug</Badge>
                            <h3>Clear and direct</h3>
                        </div>
                        <ul>
                            <li><FaCheckCircle className="ic-good" /> Clean profiles built in-app or filled from your CV</li>
                            <li><FaCheckCircle className="ic-good" /> Filterable skills, clear pay ranges, and quick apply</li>
                            <li><FaCheckCircle className="ic-good" /> Live application status and built-in chat</li>
                            <li><FaCheckCircle className="ic-good" /> Direct hiring between teams and builders</li>
                        </ul>
                    </div>
                </div>
            </section>

            {/* 3. Audience Solutions */}
            <section className="hp-sol-section">
                <div className="hp-sol-section-head">
                    <span className="hp-chapter-label">Solutions</span>
                    <h2>Built for both sides of hiring</h2>
                    <p>Switch tabs to see what Hiring Plug gives builders and the teams hiring them.</p>
                    <div className="hp-tabs-center">
                        <Tabs
                            activeTab={audienceTab}
                            onChange={setAudienceTab}
                            tabs={[
                                { id: 'talent', label: 'For Talent' },
                                { id: 'project', label: 'For Teams & Founders' },
                            ]}
                        />
                    </div>
                </div>

                <div className="hp-pillars-grid">
                    {activePillars.map((item, idx) => (
                        <article key={idx} className="hp-pillar-card">
                            <div className="hp-pillar-top">
                                <div className="hp-pillar-icon">{item.icon}</div>
                                <Badge variant="orange">{item.tag}</Badge>
                            </div>
                            <h3>{item.title}</h3>
                            <p>{item.description}</p>
                        </article>
                    ))}
                </div>
            </section>

            {/* 4. How It Works */}
            <section className="hp-sol-section">
                <div className="hp-sol-section-head">
                    <span className="hp-chapter-label">How It Works</span>
                    <h2>From open role to hire in three steps</h2>
                </div>

                <div className="hp-journey-grid">
                    {JOURNEY_STEPS.map((step) => (
                        <div key={step.num} className="hp-journey-card">
                            <span className="hp-journey-num">{step.num}</span>
                            <h3>{step.title}</h3>
                            <p>{step.body}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* 5. Open Standards */}
            <section className="hp-sol-section">
                <div className="hp-sol-section-head">
                    <span className="hp-chapter-label">Foundation</span>
                    <h2>Open standards, built for Web3</h2>
                </div>

                <div className="hp-bento-grid">
                    <div className="hp-bento-card is-wide">
                        <div className="hp-pillar-icon"><FaFingerprint /></div>
                        <h3>Portable skills and work history</h3>
                        <p>
                            We are building toward verifiable proof of skills and past work, so engineers, designers, and operators can carry their track record anywhere.
                        </p>
                        <button type="button" className="hp-text-link" onClick={() => navigate('/about')}>
                            Read our story <FaArrowRight size={11} />
                        </button>
                    </div>

                    <div className="hp-bento-card">
                        <div className="hp-pillar-icon"><FaFileContract /></div>
                        <h3>Wallet-ready identity</h3>
                        <p>
                            Pair borderless talent matching with wallet sign-in and milestone-friendly Web3 workflows.
                        </p>
                    </div>

                    <div className="hp-bento-card">
                        <div className="hp-pillar-icon"><FaGithub /></div>
                        <h3>Public documentation</h3>
                        <p>
                            Read our whitepaper and follow what we are building next.
                        </p>
                        <div className="hp-bento-links">
                            <a href="/hiring-plug-whitepaper.pdf" target="_blank" rel="noopener noreferrer" className="hp-text-link">
                                Read Whitepaper <FaArrowRight size={11} />
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            {/* 6. Closing CTA Banner */}
            <section className="hp-sol-cta-wrap">
                <div className="hp-sol-cta-card">
                    <div className="hp-sol-cta-copy">
                        <Badge variant="orange">Join the Network</Badge>
                        <h2>Ready to hire or find your next role?</h2>
                        <p>
                            Create your profile in minutes or browse open roles across DeFi, Infrastructure, NFTs, and DAOs.
                        </p>
                    </div>
                    <div className="hp-sol-cta-btns">
                        <Button variant="primary" size="lg" onClick={() => navigate('/signup')}>
                            Get Started Free <FaArrowRight size={13} />
                        </Button>
                        <Button variant="outline" size="lg" onClick={() => navigate('/projects')} style={{ borderColor: '#000', color: '#000' }}>
                            Browse Open Jobs
                        </Button>
                    </div>
                </div>
            </section>

            <style>{`
                .hp-sol-page {
                    min-height: 100vh;
                    background: var(--color-bg);
                    color: var(--color-text);
                    overflow-x: hidden;
                    padding-bottom: var(--space-8);
                }

                /* Hero */
                .hp-sol-hero {
                    padding: 148px var(--space-5) 72px;
                    background: radial-gradient(circle at 50% 0%, rgba(237, 80, 0, 0.18), transparent 55%);
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-sol-hero-inner {
                    max-width: 960px;
                    margin: 0 auto;
                    text-align: center;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: var(--space-5);
                }
                .hp-sol-h1 {
                    margin: 0;
                    font-size: clamp(2.1rem, 5vw, 3.6rem);
                    line-height: 1.08;
                    letter-spacing: -0.03em;
                    color: var(--color-text);
                }
                .hp-sol-accent {
                    color: var(--color-primary);
                }
                .hp-sol-lead {
                    margin: 0;
                    max-width: 680px;
                    font-size: var(--text-lg);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                }
                .hp-sol-hero-actions {
                    display: flex;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    justify-content: center;
                }
                .hp-sol-proof-strip {
                    margin-top: var(--space-4);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: var(--space-6);
                    flex-wrap: wrap;
                    padding: var(--space-4) var(--space-6);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    background: var(--color-surface-elevated);
                }
                .hp-proof-item {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 2px;
                }
                .hp-proof-item strong {
                    font-size: var(--text-xl);
                    color: var(--color-text);
                }
                .hp-proof-item span {
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-proof-divider {
                    width: 1px;
                    height: 32px;
                    background: var(--color-border);
                }

                /* Sections */
                .hp-sol-section {
                    max-width: 1140px;
                    margin: 0 auto;
                    padding: 72px var(--space-5) 0;
                }
                .hp-sol-section-head {
                    max-width: 700px;
                    margin: 0 auto var(--space-8);
                    text-align: center;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-chapter-label {
                    font-size: var(--text-xs);
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.1em;
                    color: var(--color-primary);
                }
                .hp-sol-section-head h2 {
                    margin: 0;
                    font-size: clamp(1.6rem, 3.2vw, 2.35rem);
                    color: var(--color-text);
                    letter-spacing: -0.02em;
                }
                .hp-sol-section-head p {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text-muted);
                }
                .hp-tabs-center {
                    margin-top: var(--space-2);
                }

                /* Contrast Cards */
                .hp-contrast-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-6);
                }
                .hp-contrast-card {
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-5);
                }
                .hp-contrast-card.is-old {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    color: var(--color-text);
                }
                .hp-contrast-card.is-new {
                    background: var(--color-surface-white);
                    border: 1px solid var(--color-surface-white);
                    color: var(--color-text-on-white);
                    box-shadow: var(--shadow-md);
                }
                .hp-contrast-head {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: var(--space-2);
                }
                .hp-contrast-head h3 {
                    margin: 0;
                    font-size: var(--text-xl);
                }
                .hp-contrast-card ul {
                    list-style: none;
                    margin: 0;
                    padding: 0;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-contrast-card li {
                    display: flex;
                    align-items: flex-start;
                    gap: var(--space-3);
                    font-size: var(--text-sm);
                    line-height: 1.5;
                }
                .hp-contrast-card.is-old li { color: var(--color-text-muted); }
                .hp-contrast-card.is-new li { color: rgba(0, 0, 0, 0.85); font-weight: 500; }
                .ic-bad { color: var(--color-danger); margin-top: 3px; flex-shrink: 0; }
                .ic-good { color: var(--color-primary); margin-top: 3px; flex-shrink: 0; }

                /* Pillars Grid */
                .hp-pillars-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-5);
                }
                .hp-pillar-card {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                    transition: border-color 0.2s ease, transform 0.2s ease;
                }
                .hp-pillar-card:hover {
                    border-color: var(--color-primary);
                    transform: translateY(-2px);
                }
                .hp-pillar-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                }
                .hp-pillar-icon {
                    width: 42px;
                    height: 42px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: var(--text-lg);
                }
                .hp-pillar-card h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-pillar-card p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                }

                /* 3-Step Journey */
                .hp-journey-grid {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: var(--space-5);
                }
                .hp-journey-card {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-journey-num {
                    font-size: var(--text-2xl);
                    font-weight: 800;
                    color: var(--color-primary);
                    letter-spacing: -0.03em;
                }
                .hp-journey-card h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-journey-card p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                }

                /* Bento Grid */
                .hp-bento-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-5);
                }
                .hp-bento-card {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-bento-card.is-wide {
                    grid-column: 1 / -1;
                    background-image: radial-gradient(circle at 95% 15%, rgba(237, 80, 0, 0.14), transparent 45%);
                }
                .hp-bento-card h3 {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-bento-card p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                    max-width: 720px;
                }
                .hp-text-link {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    color: var(--color-primary);
                    font-size: var(--text-sm);
                    font-weight: 700;
                    margin-top: var(--space-1);
                }

                /* Closing Pitch Banner */
                .hp-sol-cta-wrap {
                    max-width: 1140px;
                    margin: 72px auto 0;
                    padding: 0 var(--space-5);
                }
                .hp-sol-cta-card {
                    background: var(--color-surface-white);
                    color: var(--color-text-on-white);
                    border-radius: var(--radius);
                    padding: var(--space-8);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-6);
                    flex-wrap: wrap;
                }
                .hp-sol-cta-copy {
                    max-width: 560px;
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-sol-cta-copy h2 {
                    margin: 0;
                    font-size: clamp(1.5rem, 3vw, 2.1rem);
                    color: var(--color-text-on-white);
                }
                .hp-sol-cta-copy p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: rgba(0, 0, 0, 0.78);
                    line-height: 1.6;
                }
                .hp-sol-cta-btns {
                    display: flex;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }

                @media (max-width: 840px) {
                    .hp-contrast-grid,
                    .hp-pillars-grid,
                    .hp-journey-grid,
                    .hp-bento-grid {
                        grid-template-columns: 1fr;
                    }
                    .hp-proof-divider { display: none; }
                }

                @media (max-width: 480px) {
                    .hp-sol-hero { padding: 116px var(--space-4) 48px; }
                    .hp-sol-section { padding: 52px var(--space-4) 0; }
                    .hp-sol-cta-card { padding: var(--space-6); }
                    .hp-sol-hero-actions,
                    .hp-sol-cta-btns { width: 100%; }
                    .hp-sol-hero-actions button,
                    .hp-sol-cta-btns button { width: 100%; }
                }
            `}</style>
        </div>
    );
};

export default Solutions;
