import React from 'react';

const Button = ({
    children,
    onClick,
    variant = 'primary',
    className = '',
    type = 'button',
    disabled = false,
    size = 'md',
    style = {},
    ...rest
}) => {
    const sizes = {
        sm: { padding: 'var(--space-2) var(--space-4)', fontSize: 'var(--text-xs)' },
        md: { padding: 'var(--space-3) var(--space-5)', fontSize: 'var(--text-sm)' },
        lg: { padding: 'var(--space-4) var(--space-6)', fontSize: 'var(--text-base)' },
    };

    const variants = {
        primary: {
            background: 'var(--color-primary)',
            color: 'var(--color-text)',
            boxShadow: 'var(--shadow-glow)',
            border: '1px solid var(--color-primary)',
        },
        secondary: {
            background: 'var(--color-surface-white)',
            color: 'var(--color-text-on-white)',
            border: '1px solid var(--color-surface-white)',
            boxShadow: 'var(--shadow-sm)',
        },
        ghost: {
            background: 'transparent',
            color: 'var(--color-text-muted)',
            border: '1px solid transparent',
            padding: 'var(--space-2) var(--space-3)',
        },
        outline: {
            background: 'transparent',
            color: 'var(--color-text)',
            border: '1px solid var(--color-border-strong)',
        },
        danger: {
            background: 'var(--color-danger-soft)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger)',
        },
        glow: {
            background: 'var(--color-primary)',
            color: 'var(--color-text)',
            boxShadow: 'var(--shadow-glow)',
            border: '1px solid var(--color-primary)',
        },
    };

    const activeVariant = variants[variant] || variants.primary;
    const activeSize = sizes[size] || sizes.md;

    const combinedStyle = {
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 600,
        fontFamily: 'inherit',
        borderRadius: 'var(--radius)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease, color 0.18s ease',
        opacity: disabled ? 0.5 : 1,
        gap: 'var(--space-2)',
        textDecoration: 'none',
        ...activeSize,
        ...activeVariant,
        ...style,
    };

    return (
        <button
            type={type}
            onClick={onClick}
            className={`hp-btn hp-btn-${variant} ${className}`}
            style={combinedStyle}
            disabled={disabled}
            onMouseEnter={(e) => {
                if (disabled) return;
                e.currentTarget.style.transform = 'translateY(-1px)';
                if (variant === 'primary' || variant === 'glow') {
                    e.currentTarget.style.background = 'var(--color-primary-hover)';
                } else if (variant === 'secondary') {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.9)';
                    e.currentTarget.style.borderColor = 'var(--color-surface-white)';
                } else if (variant === 'outline') {
                    e.currentTarget.style.borderColor = 'var(--color-primary)';
                    e.currentTarget.style.color = 'var(--color-primary)';
                } else if (variant === 'ghost') {
                    e.currentTarget.style.background = 'var(--color-surface-elevated)';
                    e.currentTarget.style.color = 'var(--color-text)';
                }
            }}
            onMouseLeave={(e) => {
                if (disabled) return;
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.background = activeVariant.background;
                e.currentTarget.style.borderColor = '';
                e.currentTarget.style.color = activeVariant.color;
            }}
            {...rest}
        >
            {children}
        </button>
    );
};

export default Button;
