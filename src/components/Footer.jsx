import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaTwitter, FaDiscord, FaGithub, FaLinkedin, FaTelegram, FaMedium } from 'react-icons/fa';
import WhitepaperModal from './WhitepaperModal';

const Footer = () => {
    const [isWpModalOpen, setIsWpModalOpen] = useState(false);
    const [newsletterEmail, setNewsletterEmail] = useState('');
    const [subscribed, setSubscribed] = useState(false);

    const handleSubscribe = (e) => {
        e.preventDefault();
        if (!newsletterEmail.trim()) return;
        setSubscribed(true);
        setNewsletterEmail('');
    };

    return (
        <footer className="footer">
            <WhitepaperModal isOpen={isWpModalOpen} onClose={() => setIsWpModalOpen(false)} />
            <div className="footer-top">
                <div className="footer-container">
                    <div className="stay-connected">
                        <h3>Stay connected</h3>
                        <p>Get the latest Web3 career insights and opportunities.</p>
                    </div>
                    <form className="newsletter-form" onSubmit={handleSubscribe}>
                        <input
                            type="email"
                            required
                            value={newsletterEmail}
                            onChange={(e) => setNewsletterEmail(e.target.value)}
                            placeholder={subscribed ? "Thanks for subscribing!" : "Email address"}
                            className="newsletter-input"
                        />
                        <button type="submit" className="newsletter-btn">
                            {subscribed ? 'Subscribed' : 'Subscribe'}
                        </button>
                    </form>
                </div>
            </div>

            <div className="footer-content">
                <div className="footer-brand">
                    <h3 className="brand-logo">H<span style={{ color: 'var(--primary-orange)' }}>P</span></h3>
                </div>

                <div className="footer-links-grid">
                    <div className="footer-col">
                        <h4>Company</h4>
                        <ul>
                            <li><Link to="/about">About us</Link></li>
                            <li><Link to="/projects">Careers</Link></li>
                            <li><Link to="/solutions">Solutions</Link></li>
                            <li><a href="mailto:support@hiringplug.xyz">Contact</a></li>
                            <li><a href="https://medium.com/@hiring_plug" target="_blank" rel="noopener noreferrer">Blog</a></li>
                        </ul>
                    </div>
                    <div className="footer-col">
                        <h4>Resources</h4>
                        <ul>
                            <li><Link to="/resources">Guides</Link></li>
                            <li><Link to="/litepaper">Litepaper</Link></li>
                            <li><a href="https://github.com/Hiring-Plug/hiringpweb/blob/main/Documents/Hiring%20Plug%20Whitepaper%201.0.0.2.pdf" target="_blank" rel="noopener noreferrer">Whitepaper</a></li>
                            <li><Link to="/communities">Community</Link></li>
                            <li><Link to="/resources">Events</Link></li>
                        </ul>
                    </div>
                    <div className="footer-col">
                        <h4>Legal</h4>
                        <ul>
                            <li><Link to="/terms">Terms</Link></li>
                            <li><Link to="/privacy">Privacy</Link></li>
                            <li><Link to="/privacy">Cookies</Link></li>
                            <li><Link to="/terms">Disclaimer</Link></li>
                            <li><Link to="/terms">Compliance</Link></li>
                        </ul>
                    </div>
                    <div className="footer-col">
                        <h4>Social</h4>
                        <ul>
                            <li><a href="https://x.com/hiring_plug" target="_blank" rel="noopener noreferrer">Twitter</a></li>
                            <li><a href="https://www.linkedin.com/company/hiring-plug" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
                            <li><a href="https://discord.gg/Vr4W8zwbsn" target="_blank" rel="noopener noreferrer">Discord</a></li>
                            <li><a href="https://t.me/hiring_plug" target="_blank" rel="noopener noreferrer">Telegram</a></li>
                            <li><a href="https://medium.com/@hiring_plug" target="_blank" rel="noopener noreferrer">Medium</a></li>
                        </ul>
                    </div>
                    <div className="footer-col">
                        <h4>Connect</h4>
                        <ul>
                            <li><Link to="/bd/signup">Become a BD</Link></li>
                            <li><Link to="/verify-bd">Verify a BD</Link></li>
                            <li><a href="/">Partner programme</a></li>
                            <li><a href="mailto:support@hiringplug.xyz">Become a contributor</a></li>
                            <li><a href="/">Refer a friend</a></li>
                            <li><a href="mailto:support@hiringplug.xyz">Support</a></li>
                            <li><a href="/">Help centre</a></li>
                        </ul>
                    </div>
                </div>
            </div>

            <div className="footer-bottom">
                <div className="footer-container bottom-flex">
                    <p>&copy; {new Date().getFullYear()} Hiring Plug. All rights reserved.</p>
                    <div className="legal-links">
                        <Link to="/privacy">Privacy policy</Link>
                        <Link to="/terms">Terms of service</Link>
                        <Link to="/privacy">Cookie settings</Link>
                    </div>
                    <div className="social-icons">
                        <a href="https://x.com/hiring_plug" target="_blank" rel="noreferrer" title="Twitter"><FaTwitter /></a>
                        <a href="https://t.me/hiring_plug" target="_blank" rel="noreferrer" title="Telegram"><FaTelegram /></a>
                        <a href="https://discord.gg/Vr4W8zwbsn" target="_blank" rel="noreferrer" title="Discord"><FaDiscord /></a>
                        <a href="https://medium.com/@hiring_plug" target="_blank" rel="noreferrer" title="Medium"><FaMedium /></a>
                        <a href="https://www.linkedin.com/company/hiring-plug" target="_blank" rel="noreferrer" title="LinkedIn"><FaLinkedin /></a>
                        <a href="https://github.com/Hiring-Plug" target="_blank" rel="noreferrer" title="GitHub"><FaGithub /></a>
                    </div>
                </div>
            </div>

            <style>{`
                .footer {
                    background-color: #000000;
                    color: #ffffff;
                    margin-top: auto;
                    border-top: 1px solid #222;
                }

                .footer-container {
                    max-width: 1200px;
                    margin: 0 auto;
                    padding: 0 20px;
                }

                .footer-top {
                    padding: 4rem 0;
                    background-color: #000000;
                    border-bottom: 1px solid #1a1a1a;
                }
                
                .footer-top .footer-container {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 2rem;
                }

                .stay-connected h3 {
                    font-size: 1.5rem;
                    margin-bottom: 0.5rem;
                    color: white;
                }

                .stay-connected p {
                    color: #a0a0a0;
                }

                .newsletter-form {
                    display: flex;
                    gap: 1rem;
                }

                .newsletter-input {
                    padding: 0.8rem 1rem;
                    border: 1px solid #333;
                    background: #111;
                    color: white;
                    min-width: 300px;
                    font-size: 1rem;
                }
                
                .newsletter-input:focus {
                    outline: none;
                    border-color: var(--primary-orange);
                }

                .newsletter-btn {
                    background-color: var(--primary-orange);
                    color: white;
                    padding: 0 1.5rem;
                    border: none;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s ease;
                }
                
                .newsletter-btn:hover {
                     filter: brightness(1.1);
                     transform: translateY(-1px);
                }

                .footer-content {
                    max-width: 1200px;
                    margin: 0 auto;
                    padding: 4rem 20px;
                    display: flex;
                    gap: 4rem;
                }

                .brand-logo {
                    font-size: 1.5rem;
                    font-weight: 800;
                    color: white;
                }

                .footer-links-grid {
                    display: flex;
                    justify-content: space-between;
                    flex-grow: 1;
                    flex-wrap: wrap;
                    gap: 2rem;
                }

                .footer-col h4 {
                    color: var(--primary-orange);
                    margin-bottom: 1.5rem;
                    font-size: 1rem;
                }

                .footer-col ul {
                    list-style: none;
                }

                .footer-col li {
                    margin-bottom: 0.8rem;
                }

                .footer-col a {
                    color: #a0a0a0;
                    font-size: 0.9rem;
                    transition: color 0.2s;
                }

                .footer-col a:hover {
                    color: var(--primary-orange);
                }

                .footer-bottom {
                    border-top: 1px solid #1a1a1a;
                    padding: 2rem 0;
                    font-size: 0.85rem;
                    color: #666;
                }

                .bottom-flex {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 1rem;
                }

                .legal-links {
                    display: flex;
                    gap: 2rem;
                }

                .legal-links a {
                    text-decoration: underline;
                    color: #666;
                    transition: color 0.2s;
                }
                
                .legal-links a:hover {
                    color: white;
                }

                .social-icons {
                    display: flex;
                    gap: 1.5rem;
                    font-size: 1.2rem;
                    color: #fff;
                }
                
                .social-icons a {
                    color: white;
                    transition: all 0.3s;
                }
                
                .social-icons a:hover {
                    color: var(--primary-orange);
                    transform: translateY(-2px);
                }

                @media (max-width: 768px) {
                    .footer-content {
                        flex-direction: column;
                        gap: 2rem;
                    }
                    .footer-links-grid {
                        display: grid;
                        grid-template-columns: repeat(2, 1fr);
                    }
                    .newsletter-input {
                        min-width: auto;
                        width: 100%;
                    }
                    .footer-top .footer-container {
                        flex-direction: column;
                        align-items: flex-start;
                    }
                    .newsletter-form {
                        width: 100%;
                        flex-direction: column;
                    }
                    .bottom-flex {
                        flex-direction: column;
                        text-align: center;
                    }
                }
            `}</style>
        </footer>
    );
};

export default Footer;
