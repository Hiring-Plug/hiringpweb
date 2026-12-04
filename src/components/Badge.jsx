const Badge = ({ children, variant = 'default', className = '', style = {} }) => {
    const variants = {
        default: {
            background: 'var(--color-surface-elevated)',
            color: 'var(--color-text-muted)',
            borderColor: 'var(--color-border)',
        },
        orange: {
            background: 'var(--color-primary-soft)',
            color: 'var(--color-primary)',
            borderColor: 'var(--color-primary-border)',
        },
        solid: {
            background: 'var(--color-primary)',
            color: 'var(--color-text)',
            borderColor: 'var(--color-primary)',
        },
        white: {
            background: 'var(--color-surface-white)',
            color: 'var(--color-text-on-white)',
            borderColor: 'var(--color-surface-white)',
        },
        outline: {
            background: 'transparent',
            color: 'var(--color-text)',
            borderColor: 'var(--color-border-strong)',
        },
        success: {
            background: 'var(--color-success-soft)',
            color: 'var(--color-success)',
            borderColor: 'rgba(34, 197, 94, 0.35)',
        },
        warning: {
            background: 'var(--color-warning-soft)',
            color: 'var(--color-warning)',
            borderColor: 'rgba(245, 158, 11, 0.35)',
        },
        danger: {
            background: 'var(--color-danger-soft)',
            color: 'var(--color-danger)',
            borderColor: 'rgba(239, 68, 68, 0.35)',
        },
    };

    const current = variants[variant] || variants.default;

    return (
        <span
            className={`hp-badge ${className}`}
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 'var(--space-1)',
                padding: '2px var(--space-2)',
                borderRadius: 'var(--radius)',
                border: `1px solid ${current.borderColor}`,
                background: current.background,
                color: current.color,
                fontSize: 'var(--text-xs)',
                fontWeight: 600,
                lineHeight: 1.4,
                whiteSpace: 'nowrap',
                ...style,
            }}
        >
            {children}
        </span>
    );
};

export default Badge;
