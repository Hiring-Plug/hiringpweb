import Button from './Button';

const EmptyState = ({ icon, title, description, actionLabel, onAction, className = '' }) => {
    return (
        <div className={`hp-empty-state ${className}`}>
            {icon && <div className="hp-empty-icon">{icon}</div>}
            <h3 className="hp-empty-title">{title}</h3>
            {description && <p className="hp-empty-desc">{description}</p>}
            {actionLabel && onAction && (
                <Button variant="primary" size="sm" onClick={onAction}>
                    {actionLabel}
                </Button>
            )}
            <style>{`
                .hp-empty-state {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    text-align: center;
                    padding: var(--space-8) var(--space-6);
                    background: var(--color-surface);
                    border: 1px dashed var(--color-border-strong);
                    border-radius: var(--radius);
                    gap: var(--space-3);
                }
                .hp-empty-icon {
                    width: 48px;
                    height: 48px;
                    border-radius: var(--radius);
                    background: var(--color-primary-soft);
                    border: 1px solid var(--color-primary-border);
                    color: var(--color-primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: var(--text-xl);
                }
                .hp-empty-title {
                    margin: 0;
                    font-size: var(--text-lg);
                    color: var(--color-text);
                }
                .hp-empty-desc {
                    margin: 0;
                    max-width: 380px;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }
            `}</style>
        </div>
    );
};

export default EmptyState;
