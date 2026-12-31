import { useState } from 'react';
import { supabase } from '../supabaseClient';
import SEO from '../components/SEO';
import { FaCheckCircle, FaExclamationTriangle, FaSpinner } from 'react-icons/fa';

const CHANNELS = [
    { value: 'telegram', label: 'Telegram' },
    { value: 'x', label: 'X' },
    { value: 'discord', label: 'Discord' },
    { value: 'email', label: 'Email' },
];

const VerifyBd = () => {
    const [channel, setChannel] = useState('telegram');
    const [value, setValue] = useState('');
    const [hp, setHp] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null); // null | { verified: true, bd_name } | { verified: false }

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setResult(null);

        if (!value.trim()) {
            setError('Enter the username, link or email they contacted you with.');
            return;
        }
        if (!supabase) {
            setError('Verification service is unavailable right now.');
            return;
        }

        setLoading(true);
        try {
            const { data, error: fnErr } = await supabase.functions.invoke('verify-bd', {
                body: {
                    channel,
                    value: value.trim(),
                    hp,
                },
            });

            if (fnErr) {
                let serverMsg = '';
                try {
                    if (fnErr.context && typeof fnErr.context.json === 'function') {
                        const parsed = await fnErr.context.json();
                        serverMsg = parsed?.error || '';
                    }
                } catch {
                    // Ignore JSON parse failure
                }
                throw new Error(serverMsg || fnErr.message || 'Verification failed.');
            }

            if (data?.error) {
                throw new Error(data.error);
            }

            setResult(data);
        } catch (err) {
            setError(err.message || 'Could not verify contact. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="hp-verify-page">
            <SEO
                title="Verify a Hiring Plug BD"
                description="Check whether a Telegram, X, Discord, or Email contact is an official approved Hiring Plug Business Developer."
            />

            <div className="hp-verify-wrap">
                <h1>Verify a Hiring Plug BD</h1>
                <p className="hp-verify-sub">
                    Enter the contact details used to reach out to you to confirm they belong to an official Hiring Plug BD.
                </p>

                <form onSubmit={handleSubmit} className="hp-verify-form">
                    <div className="hp-verify-bar">
                        <select
                            id="verify-bd-channel"
                            aria-label="Channel"
                            value={channel}
                            onChange={(e) => {
                                setChannel(e.target.value);
                                setResult(null);
                                setError('');
                            }}
                            disabled={loading}
                            className="hp-verify-select"
                        >
                            {CHANNELS.map((c) => (
                                <option key={c.value} value={c.value}>
                                    {c.label}
                                </option>
                            ))}
                        </select>

                        <input
                            id="verify-bd-value"
                            type="text"
                            aria-label="Contact"
                            value={value}
                            onChange={(e) => {
                                setValue(e.target.value);
                                setResult(null);
                                setError('');
                            }}
                            placeholder="Enter the username, link or email they contacted you with"
                            disabled={loading}
                            className="hp-verify-input"
                        />

                        <button type="submit" disabled={loading} className="hp-verify-btn">
                            {loading ? <FaSpinner className="spin" /> : 'Verify'}
                        </button>
                    </div>

                    {/* Honeypot trap */}
                    <input
                        type="text"
                        name="website"
                        value={hp}
                        onChange={(e) => setHp(e.target.value)}
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        className="hp-verify-hp"
                    />
                </form>

                {error && (
                    <div className="hp-verify-card hp-verify-card-warn" role="alert">
                        <div className="hp-verify-card-icon hp-verify-card-icon-warn">
                            <FaExclamationTriangle />
                        </div>
                        <div className="hp-verify-card-body">
                            <span className="hp-verify-pill hp-verify-pill-warn">Notice</span>
                            <p className="hp-verify-card-msg">{error}</p>
                        </div>
                    </div>
                )}

                {result?.verified === true && (
                    <div className="hp-verify-card hp-verify-card-ok" role="status">
                        <div className="hp-verify-card-top">
                            <div className="hp-verify-card-icon hp-verify-card-icon-ok">
                                <FaCheckCircle />
                            </div>
                            <div className="hp-verify-card-body">
                                <span className="hp-verify-pill hp-verify-pill-ok">
                                    <span className="hp-verify-dot hp-verify-dot-ok" /> Official Channel
                                </span>
                                <h2 className="hp-verify-card-title">
                                    Verified: this is an official Hiring Plug BD
                                </h2>
                            </div>
                        </div>
                        <div className="hp-verify-meta">
                            <div className="hp-verify-meta-item">
                                <span className="hp-verify-meta-label">BD Name</span>
                                <span className="hp-verify-meta-val">{result.bd_name}</span>
                            </div>
                            <div className="hp-verify-meta-item">
                                <span className="hp-verify-meta-label">Channel</span>
                                <span className="hp-verify-meta-val">
                                    {CHANNELS.find((c) => c.value === channel)?.label || channel}
                                </span>
                            </div>
                        </div>
                    </div>
                )}

                {result?.verified === false && (
                    <div className="hp-verify-card hp-verify-card-bad" role="status">
                        <div className="hp-verify-card-top">
                            <div className="hp-verify-card-icon hp-verify-card-icon-bad">
                                <FaExclamationTriangle />
                            </div>
                            <div className="hp-verify-card-body">
                                <span className="hp-verify-pill hp-verify-pill-bad">
                                    <span className="hp-verify-dot hp-verify-dot-bad" /> Unverified Contact
                                </span>
                                <h2 className="hp-verify-card-title">Not listed</h2>
                                <p className="hp-verify-card-msg">
                                    This is not a verified Hiring Plug BD. Do not share information or send money to this contact.
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                <p className="hp-verify-notice">
                    Hiring Plug BDs never ask for private keys or seed phrases, and never collect payments. Pay only inside the Hiring Plug app to the wallet address shown there.
                </p>
            </div>

            <style>{`
                .hp-verify-page {
                    background: var(--color-bg);
                    color: var(--color-text);
                    min-height: 76vh;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 64px 20px;
                }
                .hp-verify-wrap {
                    width: 100%;
                    max-width: 680px;
                    text-align: center;
                }
                .hp-verify-wrap h1 {
                    margin: 0 0 10px;
                    font-size: clamp(1.75rem, 4vw, 2.5rem);
                    font-weight: 700;
                    letter-spacing: -0.02em;
                    color: var(--color-text);
                }
                .hp-verify-sub {
                    margin: 0 auto 32px;
                    max-width: 540px;
                    color: var(--color-text-muted);
                    font-size: var(--text-base);
                    line-height: 1.5;
                }
                .hp-verify-form {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 14px;
                }
                .hp-verify-bar {
                    width: 100%;
                    display: flex;
                    align-items: stretch;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius-full);
                    padding: 6px;
                    gap: 6px;
                    transition: border-color 0.15s ease;
                }
                .hp-verify-bar:focus-within {
                    border-color: var(--color-primary);
                }
                .hp-verify-select {
                    background: transparent;
                    color: var(--color-text);
                    border: none;
                    border-right: 1px solid var(--color-border);
                    padding: 12px 14px 12px 16px;
                    font-size: var(--text-sm);
                    font-weight: 600;
                    font-family: inherit;
                    cursor: pointer;
                    flex-shrink: 0;
                }
                .hp-verify-select option {
                    background: #111;
                    color: #fff;
                }
                .hp-verify-input {
                    flex: 1;
                    min-width: 0;
                    background: transparent;
                    color: var(--color-text);
                    border: none;
                    padding: 12px 12px;
                    font-size: 16px;
                    font-family: inherit;
                }
                .hp-verify-input::placeholder {
                    color: var(--color-text-subtle);
                }
                .hp-verify-btn {
                    background: var(--color-primary);
                    color: #fff;
                    border: none;
                    border-radius: var(--radius-full);
                    padding: 12px 28px;
                    font-size: var(--text-sm);
                    font-weight: 600;
                    font-family: inherit;
                    cursor: pointer;
                    flex-shrink: 0;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 104px;
                    transition: background 0.15s ease, box-shadow 0.15s ease;
                }
                .hp-verify-btn:hover:not(:disabled) {
                    background: var(--color-primary-hover);
                    box-shadow: var(--shadow-glow);
                }
                .hp-verify-btn:disabled {
                    opacity: 0.65;
                    cursor: not-allowed;
                }
                .hp-verify-hp {
                    position: absolute;
                    left: -9999px;
                    width: 1px;
                    height: 1px;
                    opacity: 0;
                    pointer-events: none;
                }
                .hp-verify-bot {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    cursor: pointer;
                    user-select: none;
                }
                .hp-verify-bot input {
                    width: 15px;
                    height: 15px;
                    accent-color: var(--color-primary);
                }
                @keyframes hpVerifyFadeIn {
                    from {
                        opacity: 0;
                        transform: translateY(6px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }
                .hp-verify-card {
                    margin-top: 24px;
                    padding: 20px 22px;
                    border-radius: 14px;
                    text-align: left;
                    background: #0a0a0a;
                    border: 1px solid var(--color-border);
                    animation: hpVerifyFadeIn 0.2s ease-out;
                }
                .hp-verify-card-ok {
                    border-color: rgba(34, 197, 94, 0.38);
                    background: linear-gradient(180deg, rgba(34, 197, 94, 0.09) 0%, rgba(10, 10, 10, 0.98) 100%);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(34, 197, 94, 0.08) inset;
                }
                .hp-verify-card-bad {
                    border-color: rgba(239, 68, 68, 0.38);
                    background: linear-gradient(180deg, rgba(239, 68, 68, 0.09) 0%, rgba(10, 10, 10, 0.98) 100%);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(239, 68, 68, 0.08) inset;
                }
                .hp-verify-card-warn {
                    display: flex;
                    align-items: center;
                    gap: 14px;
                    border-color: var(--color-primary-border);
                    background: linear-gradient(180deg, rgba(237, 80, 0, 0.09) 0%, rgba(10, 10, 10, 0.98) 100%);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
                }
                .hp-verify-card-top {
                    display: flex;
                    align-items: flex-start;
                    gap: 14px;
                }
                .hp-verify-card-icon {
                    width: 40px;
                    height: 40px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    font-size: 1.15rem;
                }
                .hp-verify-card-icon-ok {
                    background: rgba(34, 197, 94, 0.14);
                    border: 1px solid rgba(34, 197, 94, 0.35);
                    color: var(--color-success);
                }
                .hp-verify-card-icon-bad {
                    background: rgba(239, 68, 68, 0.14);
                    border: 1px solid rgba(239, 68, 68, 0.35);
                    color: var(--color-danger);
                }
                .hp-verify-card-icon-warn {
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                }
                .hp-verify-card-body {
                    flex: 1;
                    min-width: 0;
                }
                .hp-verify-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.7rem;
                    font-weight: 700;
                    letter-spacing: 0.06em;
                    text-transform: uppercase;
                    padding: 3px 9px;
                    border-radius: var(--radius-full);
                    margin-bottom: 8px;
                }
                .hp-verify-pill-ok {
                    background: rgba(34, 197, 94, 0.14);
                    color: #86efac;
                }
                .hp-verify-pill-bad {
                    background: rgba(239, 68, 68, 0.14);
                    color: #fca5a5;
                }
                .hp-verify-pill-warn {
                    background: var(--color-primary-soft);
                    color: #fdba74;
                }
                .hp-verify-dot {
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                }
                .hp-verify-dot-ok {
                    background: var(--color-success);
                    box-shadow: 0 0 8px var(--color-success);
                }
                .hp-verify-dot-bad {
                    background: var(--color-danger);
                    box-shadow: 0 0 8px var(--color-danger);
                }
                .hp-verify-card-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                    color: #fff;
                    line-height: 1.35;
                }
                .hp-verify-card-msg {
                    margin: 6px 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                    line-height: 1.5;
                }
                .hp-verify-meta {
                    margin-top: 16px;
                    padding: 12px 14px;
                    border-radius: 10px;
                    background: rgba(255, 255, 255, 0.03);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    display: grid;
                    grid-template-columns: 1fr auto;
                    gap: 12px 20px;
                    align-items: center;
                }
                .hp-verify-meta-item {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }
                .hp-verify-meta-label {
                    font-size: 0.7rem;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: var(--color-text-subtle);
                    font-weight: 600;
                }
                .hp-verify-meta-val {
                    font-size: var(--text-base);
                    font-weight: 700;
                    color: #fff;
                }
                .hp-verify-notice {
                    margin: 28px auto 0;
                    max-width: 580px;
                    font-size: var(--text-xs);
                    line-height: 1.6;
                    color: var(--color-text-subtle);
                }
                @media (max-width: 640px) {
                    .hp-verify-page {
                        padding: 40px 16px;
                    }
                    .hp-verify-bar {
                        flex-direction: column;
                        border-radius: var(--radius);
                        padding: 8px;
                        gap: 8px;
                    }
                    .hp-verify-select {
                        border-right: none;
                        border-bottom: 1px solid var(--color-border);
                        padding: 10px 12px;
                    }
                    .hp-verify-input {
                        padding: 10px 12px;
                    }
                    .hp-verify-btn {
                        width: 100%;
                        border-radius: var(--radius-sm);
                    }
                }
            `}</style>
        </div>
    );
};

export default VerifyBd;
