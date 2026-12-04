const Card = ({ title, subtitle, action, children, className = '', interactive = true, style = {}, ...rest }) => {
    return (
        <div
            className={`hp-card ${interactive ? 'hp-card-interactive' : ''} ${className}`}
            style={style}
            {...rest}
        >
            {(title || action) && (
                <div className="hp-card-header">
                    <div>
                        {title && <h3 className="hp-card-title">{title}</h3>}
                        {subtitle && <p className="hp-card-subtitle">{subtitle}</p>}
                    </div>
                    {action && <div className="hp-card-action">{action}</div>}
                </div>
            )}
            <div className="hp-card-content">{children}</div>
            <style>{`
                .hp-card {
                    background: var(--color-surface);
                    padding: var(--space-6);
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    box-shadow: var(--shadow-sm);
                    transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
                }
                .hp-card-interactive:hover {
                    transform: translateY(-2px);
                    border-color: var(--color-primary-border);
                    box-shadow: var(--shadow-md);
                }
                .hp-card-header {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: var(--space-4);
                    margin-bottom: var(--space-4);
                }
                .hp-card-title {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-card-subtitle {
                    margin: var(--space-1) 0 0;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
            `}</style>
        </div>
    );
};

export default Card;
