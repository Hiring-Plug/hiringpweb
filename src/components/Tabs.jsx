const Tabs = ({ tabs = [], activeTab, onChange, className = '' }) => {
    return (
        <div className={`hp-tabs ${className}`} role="tablist">
            {tabs.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`hp-tab ${isActive ? 'active' : ''}`}
                        onClick={() => onChange(tab.id)}
                    >
                        {tab.icon && <span className="hp-tab-icon">{tab.icon}</span>}
                        <span>{tab.label}</span>
                        {typeof tab.count === 'number' && (
                            <span className="hp-tab-count">{tab.count}</span>
                        )}
                    </button>
                );
            })}
            <style>{`
                .hp-tabs {
                    display: inline-flex;
                    align-items: center;
                    gap: var(--space-1);
                    padding: var(--space-1);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    overflow-x: auto;
                    max-width: 100%;
                }
                .hp-tab {
                    display: inline-flex;
                    align-items: center;
                    gap: var(--space-2);
                    padding: var(--space-2) var(--space-4);
                    border-radius: var(--radius-sm);
                    font-size: var(--text-sm);
                    font-weight: 600;
                    color: var(--color-text-muted);
                    background: transparent;
                    transition: all 0.18s ease;
                    white-space: nowrap;
                }
                .hp-tab:hover {
                    color: var(--color-text);
                    background: var(--color-surface-elevated);
                }
                .hp-tab.active {
                    background: var(--color-primary);
                    color: var(--color-text);
                    box-shadow: var(--shadow-glow);
                }
                .hp-tab-count {
                    font-size: var(--text-xs);
                    padding: 1px 6px;
                    border-radius: var(--radius-full);
                    background: rgba(0, 0, 0, 0.35);
                }
            `}</style>
        </div>
    );
};

export default Tabs;
