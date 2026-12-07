import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import Badge from '../components/Badge';
import SEO from '../components/SEO';
import {
    FaArrowRight,
    FaCheckCircle,
    FaGlobe,
    FaHandshake,
    FaUsers,
    FaAward,
    FaBriefcase,
    FaClipboardCheck,
    FaGraduationCap,
    FaMedal,
    FaChartPie,
    FaUserTie,
} from 'react-icons/fa';
import team1 from '../assets/5.jpg';
import team2 from '../assets/6.jpg';

const VALUES = [
    {
        num: '01',
        title: 'Opportunity first',
        body: 'Talent exists everywhere, even when access does not. Everyone deserves a fair shot to be seen.',
    },
    {
        num: '02',
        title: 'Clear expectations',
        body: 'Transparent pay, honest timelines, and direct feedback on both sides of the table.',
    },
    {
        num: '03',
        title: 'Quality over volume',
        body: 'The right fit matters more than flooding an inbox with hundreds of mismatched resumes.',
    },
    {
        num: '04',
        title: 'Growth through real work',
        body: 'Careers are built by shipping real projects and learning alongside strong teams.',
    },
];

const SERVICES = [
    { icon: <FaHandshake />, title: 'Hiring Connect', desc: 'Link skilled builders directly with active teams.' },
    { icon: <FaClipboardCheck />, title: 'Skill Assessments', desc: 'Verify practical ability with standardized tests.' },
    { icon: <FaGraduationCap />, title: 'Web3 Courses', desc: 'Upskill with focused, hands-on curriculum.' },
    { icon: <FaBriefcase />, title: 'Job Board', desc: 'Browse open roles or publish your team openings.' },
    { icon: <FaGlobe />, title: 'Talent Marketplace', desc: 'A global hub for remote Web3 professionals.' },
    { icon: <FaMedal />, title: 'On-Chain Badges', desc: 'Earn portable proof for completed work and skills.' },
    { icon: <FaChartPie />, title: 'Hiring Analytics', desc: 'Clear insights to help teams hire faster.' },
    { icon: <FaUserTie />, title: 'Direct Hire', desc: 'Talk directly and hire without middlemen.' },
];

const About = () => {
    const navigate = useNavigate();

    return (
        <div className="hp-about-page">
            <SEO
                title="About Us | Hiring Plug"
                description="Learn about Hiring Plug's mission to connect global talent with Web3 teams directly and transparently."
                url="/about"
            />

            {/* 1. Hero */}
            <section className="hp-about-hero">
                <div className="hp-about-hero-inner">
                    <h1>
                        Powering the future of work through{' '}
                        <span className="hp-about-accent">talent and opportunity.</span>
                    </h1>
                    <p className="hp-about-lead">
                        Hiring Plug connects skilled professionals with fast-moving teams. We help people grow real careers and help founders build strong teams without the usual hiring friction.
                    </p>
                </div>
            </section>

            {/* 2. Our Story, Mission & Vision */}
            <section className="hp-about-section">
                <div className="hp-story-grid">
                    <div className="hp-story-col">
                        <span className="hp-eyebrow-label">Our Story</span>
                        <h2>Why we built Hiring Plug</h2>
                        <p>
                            Hiring Plug started from a simple frustration: most hiring platforms are slow, complicated, and cut off from real conversation.
                        </p>
                        <p>
                            Too many talented applicants spend hours applying only to hear nothing back. At the same time, founders and project leads struggle to spot strong candidates quickly and talk to them directly.
                        </p>
                        <blockquote className="hp-pullquote">
                            &ldquo;Talent exists everywhere, but opportunity does not always reach it. We built Hiring Plug so skills are visible and teams can hire with confidence.&rdquo;
                        </blockquote>
                    </div>

                    <div className="hp-mv-col">
                        <div className="hp-mv-card is-black">
                            <Badge variant="orange">Our Mission</Badge>
                            <h3>Fast, open, and human</h3>
                            <p>
                                Connect talent with real work in a way that feels transparent and direct, while giving professionals clear paths to learn, grow, and get hired.
                            </p>
                        </div>

                        <div className="hp-mv-card is-white">
                            <Badge variant="solid">Our Vision</Badge>
                            <h3>A world where skills define opportunity</h3>
                            <ul>
                                <li><FaCheckCircle className="ic-orange" /> Talent is recognized across borders</li>
                                <li><FaCheckCircle className="ic-orange" /> Projects move faster with the right people</li>
                                <li><FaCheckCircle className="ic-orange" /> Careers grow from real work, not just paper titles</li>
                            </ul>
                        </div>
                    </div>
                </div>
            </section>

            {/* 3. Who We Serve */}
            <section className="hp-about-section">
                <div className="hp-section-head">
                    <span className="hp-eyebrow-label">Who We Serve</span>
                    <h2>Made for builders and the teams hiring them</h2>
                </div>

                <div className="hp-serve-grid">
                    <div className="hp-serve-card">
                        <div className="hp-serve-top">
                            <Badge variant="orange">For Professionals</Badge>
                            <h3>Grow your Web3 career</h3>
                            <p>Gain visibility, showcase real skills, and access meaningful remote work.</p>
                        </div>
                        <div className="hp-role-pills">
                            {['Developers', 'Designers', 'Product Specialists', 'Creatives', 'Marketers', 'Community Leads'].map((r) => (
                                <Badge key={r} variant="outline">{r}</Badge>
                            ))}
                        </div>
                    </div>

                    <div className="hp-serve-card">
                        <div className="hp-serve-top">
                            <Badge variant="white">For Organizations</Badge>
                            <h3>Hire the right fit faster</h3>
                            <p>Reach pre-structured talent profiles and talk directly with candidates.</p>
                        </div>
                        <div className="hp-role-pills">
                            {['Startups', 'Protocols & DAOs', 'Growing Teams', 'Agencies', 'Project Squads'].map((r) => (
                                <Badge key={r} variant="outline">{r}</Badge>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* 4. Life at Hiring Plug (Team Photos) */}
            <section className="hp-about-section">
                <div className="hp-section-head">
                    <span className="hp-eyebrow-label">Life at Hiring Plug</span>
                    <h2>How we work</h2>
                </div>

                <div className="hp-culture-rows">
                    <div className="hp-culture-row">
                        <div className="hp-culture-media">
                            <img src={team1} alt="Team collaboration at Hiring Plug" />
                        </div>
                        <div className="hp-culture-copy">
                            <h3>A culture of builders</h3>
                            <p>
                                We are a distributed group of developers, designers, and operators. We care about ownership, clear thinking, and shipping work that actually helps people get hired.
                            </p>
                        </div>
                    </div>

                    <div className="hp-culture-row is-reversed">
                        <div className="hp-culture-media">
                            <img src={team2} alt="Remote work lifestyle" />
                        </div>
                        <div className="hp-culture-copy">
                            <h3>Remote first, always</h3>
                            <p>
                                Work from anywhere. We care about results over hours at a desk, and thoughtful written updates over endless calendar meetings.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* 5. Values & Services */}
            <section className="hp-about-section">
                <div className="hp-section-head">
                    <span className="hp-eyebrow-label">Our Values</span>
                    <h2>What guides every decision</h2>
                </div>

                <div className="hp-values-grid">
                    {VALUES.map((v) => (
                        <div key={v.num} className="hp-value-card">
                            <span className="hp-val-num">{v.num}</span>
                            <h3>{v.title}</h3>
                            <p>{v.body}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="hp-about-section">
                <div className="hp-section-head">
                    <span className="hp-eyebrow-label">Ecosystem</span>
                    <h2>What you can do on Hiring Plug</h2>
                </div>

                <div className="hp-services-grid">
                    {SERVICES.map((s) => (
                        <div key={s.title} className="hp-service-card">
                            <div className="hp-service-icon">{s.icon}</div>
                            <h3>{s.title}</h3>
                            <p>{s.desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* 6. Community */}
            <section className="hp-about-section">
                <div className="hp-section-head">
                    <span className="hp-eyebrow-label">Community</span>
                    <h2>Powered by the people who use it</h2>
                </div>

                <div className="hp-community-grid">
                    <div className="hp-comm-card">
                        <div className="hp-service-icon"><FaUsers /></div>
                        <h3>Community governance</h3>
                        <p>Our roadmap is shaped with the people using the platform, from new features to ecosystem partnerships.</p>
                    </div>
                    <div className="hp-comm-card">
                        <div className="hp-service-icon"><FaAward /></div>
                        <h3>Fair referral rewards</h3>
                        <p>Recruiters and community members can earn bounty rewards for helping teams make great hires.</p>
                    </div>
                    <div className="hp-comm-card">
                        <div className="hp-service-icon"><FaGlobe /></div>
                        <h3>Global talent pool</h3>
                        <p>Connect with a diverse network of builders across more than 50 countries.</p>
                    </div>
                </div>
            </section>

            {/* 7. Closing CTA */}
            <section className="hp-about-cta-wrap">
                <div className="hp-about-cta-card">
                    <div className="hp-about-cta-copy">
                        <Badge variant="orange">Looking Ahead</Badge>
                        <h2>Ready to be part of the future of work?</h2>
                        <p>
                            We are building tools and partnerships that make working together across borders simple. Join as talent or start hiring today.
                        </p>
                    </div>
                    <div className="hp-about-cta-btns">
                        <Button variant="primary" size="lg" onClick={() => navigate('/signup')}>
                            Join Hiring Plug <FaArrowRight size={13} />
                        </Button>
                        <Button variant="outline" size="lg" onClick={() => navigate('/projects')} style={{ borderColor: '#000', color: '#000' }}>
                            Explore Projects
                        </Button>
                    </div>
                </div>
            </section>

            <style>{`
                .hp-about-page {
                    min-height: 100vh;
                    background: var(--color-bg);
                    color: var(--color-text);
                    overflow-x: hidden;
                    padding-bottom: var(--space-8);
                }

                /* Hero */
                .hp-about-hero {
                    padding: 148px var(--space-5) 72px;
                    background: radial-gradient(circle at 50% 0%, rgba(237, 80, 0, 0.16), transparent 55%);
                    border-bottom: 1px solid var(--color-border);
                }
                .hp-about-hero-inner {
                    max-width: 920px;
                    margin: 0 auto;
                    text-align: center;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: var(--space-5);
                }
                .hp-about-hero h1 {
                    margin: 0;
                    font-size: clamp(2.1rem, 4.8vw, 3.4rem);
                    line-height: 1.1;
                    letter-spacing: -0.03em;
                    color: var(--color-text);
                }
                .hp-about-accent { color: var(--color-primary); }
                .hp-about-lead {
                    margin: 0;
                    max-width: 680px;
                    font-size: var(--text-lg);
                    color: var(--color-text-muted);
                    line-height: 1.6;
                }

                /* Sections */
                .hp-about-section {
                    max-width: 1140px;
                    margin: 0 auto;
                    padding: 72px var(--space-5) 0;
                }
                .hp-section-head {
                    max-width: 680px;
                    margin: 0 auto var(--space-8);
                    text-align: center;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: var(--space-2);
                }
                .hp-eyebrow-label {
                    font-size: var(--text-xs);
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.1em;
                    color: var(--color-primary);
                }
                .hp-section-head h2,
                .hp-story-col h2 {
                    margin: 0;
                    font-size: clamp(1.6rem, 3vw, 2.3rem);
                    color: var(--color-text);
                    letter-spacing: -0.02em;
                }

                /* Story & Mission/Vision */
                .hp-story-grid {
                    display: grid;
                    grid-template-columns: 1.1fr 0.9fr;
                    gap: var(--space-8);
                    align-items: start;
                }
                .hp-story-col {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-story-col p {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text-muted);
                    line-height: 1.7;
                }
                .hp-pullquote {
                    margin: var(--space-2) 0 0;
                    padding: var(--space-4) var(--space-5);
                    border-left: 3px solid var(--color-primary);
                    background: var(--color-surface-elevated);
                    border-radius: 0 var(--radius) var(--radius) 0;
                    font-size: var(--text-base);
                    color: var(--color-text);
                    line-height: 1.6;
                }
                .hp-mv-col {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-mv-card {
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-mv-card.is-black {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                }
                .hp-mv-card.is-white {
                    background: var(--color-surface-white);
                    color: var(--color-text-on-white);
                    box-shadow: var(--shadow-md);
                }
                .hp-mv-card h3 { margin: 0; font-size: var(--text-xl); }
                .hp-mv-card.is-black p { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); line-height: 1.6; }
                .hp-mv-card.is-white ul {
                    list-style: none;
                    margin: 0;
                    padding: 0;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                }
                .hp-mv-card.is-white li {
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    font-size: var(--text-sm);
                    font-weight: 500;
                    color: rgba(0, 0, 0, 0.85);
                }
                .ic-orange { color: var(--color-primary); flex-shrink: 0; }

                /* Who We Serve */
                .hp-serve-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: var(--space-5);
                }
                .hp-serve-card {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-6);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-serve-top {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: var(--space-2);
                }
                .hp-serve-top h3 { margin: 0; font-size: var(--text-xl); }
                .hp-serve-top p { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); line-height: 1.6; }
                .hp-role-pills {
                    display: flex;
                    flex-wrap: wrap;
                    gap: var(--space-2);
                }

                /* Culture Photos */
                .hp-culture-rows {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-8);
                }
                .hp-culture-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: var(--space-8);
                    align-items: center;
                }
                .hp-culture-row.is-reversed .hp-culture-media { order: 2; }
                .hp-culture-media {
                    border-radius: var(--radius);
                    overflow: hidden;
                    border: 1px solid var(--color-border);
                }
                .hp-culture-media img {
                    width: 100%;
                    height: 300px;
                    object-fit: cover;
                    display: block;
                }
                .hp-culture-copy h3 {
                    margin: 0 0 var(--space-3);
                    font-size: var(--text-xl);
                    color: var(--color-text);
                }
                .hp-culture-copy p {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text-muted);
                    line-height: 1.7;
                }

                /* Values, Services & Community */
                .hp-values-grid,
                .hp-services-grid {
                    display: grid;
                    grid-template-columns: repeat(4, minmax(0, 1fr));
                    gap: var(--space-4);
                }
                .hp-community-grid {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: var(--space-5);
                }
                .hp-value-card,
                .hp-service-card,
                .hp-comm-card {
                    background: var(--color-bg);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                    transition: border-color 0.2s ease, transform 0.2s ease;
                }
                .hp-value-card:hover,
                .hp-service-card:hover,
                .hp-comm-card:hover {
                    border-color: var(--color-primary);
                    transform: translateY(-2px);
                }
                .hp-val-num {
                    font-size: var(--text-xl);
                    font-weight: 800;
                    color: var(--color-primary);
                }
                .hp-service-icon {
                    width: 40px;
                    height: 40px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: var(--text-lg);
                }
                .hp-value-card h3,
                .hp-service-card h3,
                .hp-comm-card h3 {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text);
                }
                .hp-value-card p,
                .hp-service-card p,
                .hp-comm-card p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.55;
                }

                /* Closing CTA */
                .hp-about-cta-wrap {
                    max-width: 1140px;
                    margin: 72px auto 0;
                    padding: 0 var(--space-5);
                }
                .hp-about-cta-card {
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
                .hp-about-cta-copy {
                    max-width: 560px;
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: var(--space-3);
                }
                .hp-about-cta-copy h2 {
                    margin: 0;
                    font-size: clamp(1.5rem, 3vw, 2.1rem);
                    color: var(--color-text-on-white);
                }
                .hp-about-cta-copy p {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: rgba(0, 0, 0, 0.78);
                    line-height: 1.6;
                }
                .hp-about-cta-btns {
                    display: flex;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }

                @media (max-width: 1024px) {
                    .hp-values-grid,
                    .hp-services-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }

                @media (max-width: 840px) {
                    .hp-story-grid,
                    .hp-serve-grid,
                    .hp-culture-row,
                    .hp-community-grid {
                        grid-template-columns: 1fr;
                    }
                    .hp-culture-row.is-reversed .hp-culture-media { order: 0; }
                }

                @media (max-width: 480px) {
                    .hp-about-hero { padding: 116px var(--space-4) 48px; }
                    .hp-about-section { padding: 52px var(--space-4) 0; }
                    .hp-values-grid,
                    .hp-services-grid { grid-template-columns: 1fr; }
                    .hp-about-cta-card { padding: var(--space-6); }
                    .hp-about-cta-btns { width: 100%; }
                    .hp-about-cta-btns button { width: 100%; }
                }
            `}</style>
        </div>
    );
};

export default About;
