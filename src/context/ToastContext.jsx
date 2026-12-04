import { useState, useRef, useCallback, useEffect } from 'react';
import { FaCheckCircle, FaExclamationCircle, FaInfoCircle, FaTimes } from 'react-icons/fa';
import { ToastContext } from './useToast';

export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);
    const nextIdRef = useRef(0);
    const timersRef = useRef(new Map());

    const removeToast = useCallback((id) => {
        const timer = timersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
        }
        setToasts(prev => prev.filter(toast => toast.id !== id));
    }, []);

    const showToast = useCallback((message, type = 'info') => {
        nextIdRef.current += 1;
        const id = nextIdRef.current;
        setToasts(prev => [...prev, { id, message, type }]);
        const timer = setTimeout(() => {
            timersRef.current.delete(id);
            setToasts(prev => prev.filter(toast => toast.id !== id));
        }, 5000);
        timersRef.current.set(id, timer);
    }, []);

    useEffect(() => {
        const timers = timersRef.current;
        return () => {
            timers.forEach(clearTimeout);
            timers.clear();
        };
    }, []);

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            <div className="toast-container">
                {toasts.map(toast => (
                    <div key={toast.id} className={`toast ${toast.type}`}>
                        <div className="toast-icon">
                            {toast.type === 'success' && <FaCheckCircle style={{ color: 'var(--color-success)' }} />}
                            {toast.type === 'error' && <FaExclamationCircle style={{ color: 'var(--color-danger)' }} />}
                            {toast.type === 'info' && <FaInfoCircle style={{ color: 'var(--color-primary)' }} />}
                        </div>
                        <div className="toast-message">{toast.message}</div>
                        <button className="toast-close" onClick={() => removeToast(toast.id)}>
                            <FaTimes />
                        </button>
                    </div>
                ))}
            </div>

            <style>{`
                .toast-container {
                    position: fixed;
                    top: 24px;
                    right: 24px;
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    z-index: 9999;
                    pointer-events: none;
                }

                .toast {
                    pointer-events: auto;
                    min-width: 240px;
                    max-width: 360px;
                    background: var(--color-surface);
                    backdrop-filter: blur(16px);
                    -webkit-backdrop-filter: blur(16px);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    color: var(--color-text);
                    box-shadow: var(--shadow-md);
                    animation: slideIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                    transition: all 0.25s ease;
                    position: relative;
                    overflow: hidden;
                }

                .toast.success { border-left: 3px solid var(--color-success); }
                .toast.error { border-left: 3px solid var(--color-danger); }
                .toast.info { border-left: 3px solid var(--color-primary); }

                .toast-icon { 
                    font-size: 1.1rem; 
                    display: flex; 
                    align-items: center;
                    padding: 6px;
                    border-radius: 8px;
                    background: rgba(255, 255, 255, 0.03);
                }

                .toast-message { 
                    flex: 1; 
                    font-size: 0.9rem; 
                    font-weight: 500; 
                    letter-spacing: -0.01em;
                    line-height: 1.4;
                    opacity: 0.95;
                }

                .toast-close {
                    background: transparent;
                    border: none;
                    color: rgba(255, 255, 255, 0.4);
                    cursor: pointer;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    transition: all 0.2s;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0;
                }

                .toast-close:hover {
                    background: rgba(255, 255, 255, 0.1);
                    color: white;
                }

                @keyframes slideIn {
                    from {
                        transform: translateX(100%) scale(0.9);
                        opacity: 0;
                    }
                    to {
                        transform: translateX(0) scale(1);
                        opacity: 1;
                    }
                }
            `}</style>
        </ToastContext.Provider>
    );
};
