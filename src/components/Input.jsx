import React from 'react';

const Input = ({
    label,
    icon,
    error,
    hint,
    className = '',
    containerStyle = {},
    id,
    ...rest
}) => {
    return (
        <div className={`hp-input-group ${className}`} style={containerStyle}>
            {label && (
                <label htmlFor={id} className="hp-input-label">
                    {label}
                </label>
            )}
            <div className={`hp-input-wrap ${error ? 'has-error' : ''}`}>
                {icon && <span className="hp-input-icon">{icon}</span>}
                <input
                    id={id}
                    className={`hp-input ${icon ? 'with-icon' : ''}`}
                    {...rest}
                />
            </div>
            {error && <span className="hp-input-error">{error}</span>}
            {!error && hint && <span className="hp-input-hint">{hint}</span>}

            <style>{`
                .hp-input-group {
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-2);
                    width: 100%;
                }
                .hp-input-label {
                    font-size: var(--text-xs);
                    font-weight: 600;
                    color: var(--color-text-muted);
                    letter-spacing: 0.02em;
                }
                .hp-input-wrap {
                    position: relative;
                    display: flex;
                    align-items: center;
                }
                .hp-input-icon {
                    position: absolute;
                    left: var(--space-3);
                    color: var(--color-text-subtle);
                    display: inline-flex;
                    pointer-events: none;
                }
                .hp-input {
                    width: 100%;
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    color: var(--color-text);
                    font-size: var(--text-sm);
                    font-family: inherit;
                    transition: border-color 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-input.with-icon {
                    padding-left: calc(var(--space-6) + var(--space-3));
                }
                .hp-input::placeholder {
                    color: var(--color-text-subtle);
                }
                .hp-input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }
                .hp-input-wrap.has-error .hp-input {
                    border-color: var(--color-danger);
                }
                .hp-input-error {
                    font-size: var(--text-xs);
                    color: var(--color-danger);
                }
                .hp-input-hint {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }
            `}</style>
        </div>
    );
};

export default Input;
