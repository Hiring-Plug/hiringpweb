import { useState } from 'react';
import { supabase } from '../supabaseClient';
import Button from '../components/Button';
import SEO from '../components/SEO';
import { FaCheckCircle, FaExclamationTriangle, FaShieldAlt, FaSpinner } from 'react-icons/fa';

const CHANNELS = [
    { value: 'telegram', label: 'Telegram' },
    { value: 'x', label: 'X' },
    { value: 'discord', label: 'Discord' },
    { value: 'email', label: 'Email' },
];

const VerifyBd = () => {
    const [channel, setChannel] = useState('telegram');
    const [value, setValue] = useState('');
    const [humanCheck, setHumanCheck] = useState(false);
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
        if (!humanCheck) {
            setError('Please confirm you are not a bot.');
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
                    humanCheck,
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
        <div className="hp-verify-bd-page">
            <SEO
                title="Verify a Hiring Plug BD"
                description="Check whether a Telegram, X, Discord, or Email contact is an official approved Hiring Plug Business Developer."
            />

            <div className="hp-verify-bd-container">
                <div className="hp-verify-bd-card">
                    <div className="hp-verify-bd-badge">
                        <FaShieldAlt /> Official BD Verification
                    </div>

                    <h1>Verify a Hiring Plug BD</h1>
                    <p className="hp-verify-bd-subtitle">
                        Confirm whether someone who contacted you is an approved Hiring Plug Business Developer.
                    </p>

                    <form onSubmit={handleSubmit} className="hp-verify-bd-form">
                        <div className="hp-verify-bd-row">
                            <div className="hp-verify-bd-field hp-verify-bd-channel">
                                <label htmlFor="verify-bd-channel">Channel</label>
                                <select
                                    id="verify-bd-channel"
                                    value={channel}
                                    onChange={(e) => {
                                        setChannel(e.target.value);
                                        setResult(null);
                                        setError('');
                                    }}
                                    disabled={loading}
                                >
                                    {CHANNELS.map((c) => (
                                        <option key={c.value} value={c.value}>
                                            {c.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="hp-verify-bd-field hp-verify-bd-input">
                                <label htmlFor="verify-bd-value">Contact</label>
                                <input
                                    id="verify-bd-value"
                                    type="text"
                                    value={value}
                                    onChange={(e) => {
                                        setValue(e.target.value);
                                        setResult(null);
                                        setError('');
                                    }}
                                    placeholder="Enter the username, link or email they contacted you with"
                                    disabled={loading}
                                />
                            </div>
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
                            className="hp-verify-bd-honeypot"
                        />

                        <label className="hp-verify-bd-botcheck">
                            <input
                                type="checkbox"
                                checked={humanCheck}
                                onChange={(e) => {
                                    setHumanCheck(e.target.checked);
                                    setError('');
                                }}
                                disabled={loading}
                            />
                            <span>I am not a bot</span>
                        </label>

                        <Button type="submit" variant="primary" disabled={loading} className="hp-verify-bd-submit">
                            {loading ? <><FaSpinner className="spin" /> Verifying...</> : 'Verify'}
                        </Button>
                    </form>

                    {error && (
                        <div className="hp-verify-bd-result hp-verify-bd-error" role="alert">
                            <FaExclamationTriangle />
                            <span>{error}</span>
                        </div>
                    )}

                    {result?.verified === true && (
                        <div className="hp-verify-bd-result hp-verify-bd-success" role="status">
                            <FaCheckCircle className="hp-verify-bd-icon" />
                            <div>
                                <strong>Verified: this is an official Hiring Plug BD</strong>
                                <div className="hp-verify-bd-name">BD Name: {result.bd_name}</div>
                            </div>
                        </div>
                    )}

                    {result?.verified === false && (
                        <div className="hp-verify-bd-result hp-verify-bd-danger" role="status">
                            <FaExclamationTriangle className="hp-verify-bd-icon" />
                            <div>
                                <strong>
                                    Not listed. This is not a verified Hiring Plug BD. Do not share information or send money to this contact.
                                </strong>
                            </div>
                        </div>
                    )}

                    <div className="hp-verify-bd-safety">
                        <strong>Safety notice:</strong> Hiring Plug BDs never ask for private keys or seed phrases, and never collect payments. Pay only inside the Hiring Plug app to the wallet address shown there.
                    </div>
                </div>
            </div>

            <style>{`
                .hp-verify-bd-page {
                    background: #000;
                    color: #fff;
                    min-height: 75vh;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 48px 16px;
                }
                .hp-verify-bd-container {
                    width: 100%;
                    max-width: 640px;
                }
                .hp-verify-bd-card {
                    background: #0d0d0d;
                    border: 1px solid #262626;
                    border-radius: 14px;
                    padding: 32px 28px;
                    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
                }
                .hp-verify-bd-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    padding: 6px 12px;
                    border-radius: 999px;
                    background: rgba(237, 80, 0, 0.14);
                    border: 1px solid rgba(237, 80, 0, 0.45);
                    color: #ED5000;
                    font-size: 0.78rem;
                    font-weight: 700;
                    margin-bottom: 14px;
                }
                .hp-verify-bd-card h1 {
                    margin: 0 0 8px;
                    font-size: 1.9rem;
                    line-height: 1.2;
                    color: #fff;
                }
                .hp-verify-bd-subtitle {
                    margin: 0 0 24px;
                    color: #a3a3a3;
                    font-size: 0.95rem;
                    line-height: 1.5;
                }
                .hp-verify-bd-form {
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                }
                .hp-verify-bd-row {
                    display: grid;
                    grid-template-columns: 150px 1fr;
                    gap: 12px;
                }
                .hp-verify-bd-field {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .hp-verify-bd-field label {
                    font-size: 0.78rem;
                    font-weight: 600;
                    color: #ccc;
                }
                .hp-verify-bd-field select,
                .hp-verify-bd-field input {
                    width: 100%;
                    min-width: 0;
                    padding: 12px 14px;
                    border-radius: 8px;
                    border: 1px solid #333;
                    background: #000;
                    color: #fff;
                    font-size: 16px;
                    font-family: inherit;
                }
                .hp-verify-bd-field select:focus,
                .hp-verify-bd-field input:focus {
                    outline: none;
                    border-color: #ED5000;
                }
                .hp-verify-bd-honeypot {
                    position: absolute;
                    left: -9999px;
                    width: 1px;
                    height: 1px;
                    opacity: 0;
                    pointer-events: none;
                }
                .hp-verify-bd-botcheck {
                    display: inline-flex;
                    align-items: center;
                    gap: 10px;
                    font-size: 0.88rem;
                    color: #d4d4d4;
                    cursor: pointer;
                    user-select: none;
                }
                .hp-verify-bd-botcheck input {
                    width: 16px;
                    height: 16px;
                    accent-color: #ED5000;
                }
                .hp-verify-bd-submit {
                    width: 100%;
                    justify-content: center;
                }
                .hp-verify-bd-result {
                    margin-top: 20px;
                    padding: 16px;
                    border-radius: 10px;
                    display: flex;
                    align-items: flex-start;
                    gap: 12px;
                    font-size: 0.92rem;
                    line-height: 1.5;
                }
                .hp-verify-bd-icon {
                    flex-shrink: 0;
                    margin-top: 3px;
                    font-size: 1.15rem;
                }
                .hp-verify-bd-success {
                    background: rgba(34, 197, 94, 0.12);
                    border: 1px solid rgba(34, 197, 94, 0.45);
                    color: #dcfce7;
                }
                .hp-verify-bd-success .hp-verify-bd-icon {
                    color: #22c55e;
                }
                .hp-verify-bd-name {
                    margin-top: 4px;
                    color: #fff;
                    font-weight: 600;
                }
                .hp-verify-bd-danger {
                    background: rgba(239, 68, 68, 0.12);
                    border: 1px solid rgba(239, 68, 68, 0.45);
                    color: #fee2e2;
                }
                .hp-verify-bd-danger .hp-verify-bd-icon {
                    color: #ef4444;
                }
                .hp-verify-bd-error {
                    background: rgba(237, 80, 0, 0.12);
                    border: 1px solid rgba(237, 80, 0, 0.45);
                    color: #fed7aa;
                }
                .hp-verify-bd-safety {
                    margin-top: 22px;
                    padding: 14px 16px;
                    border-radius: 10px;
                    background: #141414;
                    border: 1px solid #262626;
                    color: #b3b3b3;
                    font-size: 0.84rem;
                    line-height: 1.55;
                }
                .hp-verify-bd-safety strong {
                    color: #ED5000;
                }
                @media (max-width: 600px) {
                    .hp-verify-bd-card {
                        padding: 24px 18px;
                    }
                    .hp-verify-bd-card h1 {
                        font-size: 1.5rem;
                    }
                    .hp-verify-bd-row {
                        grid-template-columns: 1fr;
                    }
                }
            `}</style>
        </div>
    );
};

export default VerifyBd;
