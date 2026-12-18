import { Link } from 'react-router-dom';
import { FaArrowLeft, FaDownload, FaExternalLinkAlt, FaFilePdf } from 'react-icons/fa';
import Button from '../components/Button';
import Card from '../components/Card';
import SEO from '../components/SEO';
import termsPdfUrl from '../../Documents/Hiring Plug Terms and Conditions.pdf?url';
import privacyPdfUrl from '../../Documents/Hiring Plug Privacy Policy.pdf?url';
import bdTermsPdfUrl from '../../Documents/Hiring Plug Business Developer Terms.pdf?url';

const DOCS = {
    terms: {
        title: 'Terms and Conditions',
        subtitle: 'Version 1.0 • Effective December 18, 2026',
        pdfUrl: termsPdfUrl,
        fileName: 'Hiring-Plug-Terms-and-Conditions.pdf',
        description: 'Read the Hiring Plug Terms and Conditions governing platform use, verification, escrow, and HPLUG.',
        otherLabel: 'Read Privacy Policy',
        otherTo: '/privacy',
    },
    privacy: {
        title: 'Privacy Policy',
        subtitle: 'Version 1.0 • Effective December 18, 2026',
        pdfUrl: privacyPdfUrl,
        fileName: 'Hiring-Plug-Privacy-Policy.pdf',
        description: 'Read the Hiring Plug Privacy Policy explaining how we collect, use, and protect your data.',
        otherLabel: 'Read Terms and Conditions',
        otherTo: '/terms',
    },
    bdTerms: {
        title: 'Business Developer Terms',
        subtitle: 'Version 1.0 • Effective December 18, 2026',
        pdfUrl: bdTermsPdfUrl,
        fileName: 'Hiring-Plug-Business-Developer-Terms.pdf',
        description: 'Read the Hiring Plug Business Developer Terms governing the BD referral and commission program.',
        otherLabel: 'Read Terms and Conditions',
        otherTo: '/terms',
    },
};

const LegalDocument = ({ type = 'terms' }) => {
    const doc = DOCS[type] || DOCS.terms;

    return (
        <div className="hp-legal-page">
            <SEO title={doc.title} description={doc.description} url={`/${type}`} />

            <div className="hp-legal-inner">
                <div className="hp-legal-topbar">
                    <Link to="/" className="hp-legal-back">
                        <FaArrowLeft size={12} /> Back to Home
                    </Link>
                    <Link to={doc.otherTo} className="hp-legal-switch">
                        {doc.otherLabel}
                    </Link>
                </div>

                <Card interactive={false}>
                    <div className="hp-legal-header">
                        <div className="hp-legal-title-wrap">
                            <span className="hp-legal-icon"><FaFilePdf /></span>
                            <div>
                                <h1>{doc.title}</h1>
                                <p>{doc.subtitle}</p>
                            </div>
                        </div>

                        <div className="hp-legal-actions">
                            <a href={doc.pdfUrl} target="_blank" rel="noopener noreferrer">
                                <Button variant="outline" size="sm">
                                    <FaExternalLinkAlt size={11} /> Open PDF
                                </Button>
                            </a>
                            <a href={doc.pdfUrl} download={doc.fileName}>
                                <Button variant="primary" size="sm">
                                    <FaDownload size={11} /> Download PDF
                                </Button>
                            </a>
                        </div>
                    </div>

                    <div className="hp-legal-viewer-wrap">
                        <iframe
                            src={`${doc.pdfUrl}#view=FitH`}
                            title={doc.title}
                            className="hp-legal-iframe"
                        />
                    </div>
                </Card>
            </div>

            <style>{`
                .hp-legal-page {
                    min-height: 80vh;
                    background: var(--color-bg);
                    padding: calc(var(--space-8) + 48px) var(--space-4) var(--space-8);
                }
                .hp-legal-inner {
                    max-width: 1020px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-legal-topbar {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-3);
                    flex-wrap: wrap;
                }
                .hp-legal-back,
                .hp-legal-switch {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    font-weight: 600;
                }
                .hp-legal-switch {
                    color: var(--color-primary);
                }
                .hp-legal-back:hover,
                .hp-legal-switch:hover {
                    text-decoration: underline;
                }
                .hp-legal-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: var(--space-4);
                    flex-wrap: wrap;
                    padding-bottom: var(--space-4);
                    border-bottom: 1px solid var(--color-border);
                    margin-bottom: var(--space-4);
                }
                .hp-legal-title-wrap {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-legal-icon {
                    width: 44px;
                    height: 44px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.2rem;
                    flex-shrink: 0;
                }
                .hp-legal-title-wrap h1 {
                    margin: 0;
                    font-size: var(--text-xl);
                }
                .hp-legal-title-wrap p {
                    margin: 4px 0 0;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                }
                .hp-legal-actions {
                    display: flex;
                    gap: var(--space-2);
                    flex-wrap: wrap;
                }
                .hp-legal-viewer-wrap {
                    border-radius: var(--radius);
                    overflow: hidden;
                    border: 1px solid var(--color-border);
                    background: #111;
                }
                .hp-legal-iframe {
                    width: 100%;
                    height: 75vh;
                    min-height: 480px;
                    border: none;
                    display: block;
                }
                @media (max-width: 640px) {
                    .hp-legal-actions {
                        width: 100%;
                    }
                    .hp-legal-actions a {
                        flex: 1;
                    }
                    .hp-legal-actions button {
                        width: 100%;
                    }
                    .hp-legal-iframe {
                        height: 62vh;
                        min-height: 360px;
                    }
                }
            `}</style>
        </div>
    );
};

export default LegalDocument;
