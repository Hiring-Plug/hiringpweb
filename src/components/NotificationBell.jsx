import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/useAuth';
import { FaBell, FaUserCheck } from 'react-icons/fa';

const NotificationBell = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);
    const audioRef = useRef(null);

    useEffect(() => {
        // Pre-initialize audio with local asset
        audioRef.current = new Audio('/notify.mp3');
        audioRef.current.load(); // Explicitly start loading
    }, []);

    const playNotificationSound = () => {
        if (audioRef.current) {
            audioRef.current.currentTime = 0; // Reset to start
            audioRef.current.volume = 1.0;
            audioRef.current.play().catch(err => {
                console.warn('Notification sound play blocked or failed:', err);
            });
        }
    };

    const fetchNotifications = useCallback(async () => {
        if (!user) return;
        const { data } = await supabase
            .from('notifications')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(10);

        if (data) {
            setNotifications(data);
            setUnreadCount(data.filter(n => !n.is_read).length);
        }
    }, [user]);

    useEffect(() => {
        if (!user) return;

        fetchNotifications();

        // Realtime Subscription
        const subscription = supabase
            .channel('public:notifications')
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'notifications',
                filter: `user_id=eq.${user.id}`
            }, (payload) => {
                setNotifications(prev => [payload.new, ...prev]);
                setUnreadCount(prev => prev + 1);
                // Play Sound
                playNotificationSound();
            })
            .subscribe();

        // Close dropdown on click outside
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);

        return () => {
            supabase.removeChannel(subscription);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [user, fetchNotifications]);

    const handleBellClick = () => {
        setIsOpen(!isOpen);
    };

    const handleNotificationClick = async (notif) => {
        if (!notif.is_read) {
            await supabase.from('notifications').update({ is_read: true }).eq('id', notif.id);
            setUnreadCount(prev => Math.max(0, prev - 1));
            setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, is_read: true } : n));
        }
        setIsOpen(false);
        if (notif.link) navigate(notif.link);
    };

    const markAllRead = async () => {
        const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id);
        if (unreadIds.length > 0) {
            await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
            setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
            setUnreadCount(0);
        }
    };

    const handleApprove = async (e, notif) => {
        e.stopPropagation(); // Don't trigger notification click
        const followId = notif.metadata?.follow_id;
        const followerId = notif.metadata?.follower_id;
        if (!followId) return;

        try {
            const { error: followError } = await supabase
                .from('follows')
                .update({ status: 'connected' })
                .eq('id', followId);

            if (followError) throw followError;

            // Mark notification as read
            await supabase.from('notifications').update({ is_read: true }).eq('id', notif.id);

            // Notify back
            let senderUsername = user.user_metadata?.username;
            if (!senderUsername) {
                const { data: prof } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle();
                senderUsername = prof?.username;
            }
            await supabase.from('notifications').insert([{
                user_id: followerId,
                type: 'system',
                content: `${senderUsername || 'A member'} approved your connection request!`,
                link: senderUsername ? `/u/${senderUsername}` : '/app/profile'
            }]);

            // Update local state
            setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, is_read: true, approved: true } : n));
            setUnreadCount(prev => Math.max(0, prev - 1));
            alert('Connection approved!');
        } catch (err) {
            console.error('Error approving from notification:', err);
            alert('Could not approve connection.');
        }
    };

    return (
        <div className="notification-bell-container" ref={dropdownRef}>
            <div className="bell-icon-wrapper" onClick={handleBellClick}>
                <FaBell className="bell-icon" />
                {unreadCount > 0 && <span className="notification-badge news-flash">{unreadCount}</span>}
            </div>

            {isOpen && (
                <div className="notifications-dropdown">
                    <div className="dropdown-header">
                        <h4>Notifications</h4>
                        {unreadCount > 0 && <button onClick={markAllRead}>Mark all read</button>}
                    </div>
                    <div className="notifications-list">
                        {notifications.length === 0 ? (
                            <div className="empty-state">No notifications</div>
                        ) : (
                            notifications.map(notif => (
                                <div
                                    key={notif.id}
                                    className={`notification-item ${!notif.is_read ? 'unread' : ''}`}
                                    onClick={() => handleNotificationClick(notif)}
                                >
                                    <div className="notif-content">
                                        <p>{notif.content}</p>
                                        <div className="notif-meta">
                                            <span className="time">{new Date(notif.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                            {notif.metadata?.follow_id && !notif.approved && !notif.is_read && (
                                                <button
                                                    className="approve-btn-professional"
                                                    onClick={(e) => handleApprove(e, notif)}
                                                >
                                                    <FaUserCheck /> Approve
                                                </button>
                                            )}
                                            {notif.approved && <span className="status-tag">Connected</span>}
                                        </div>
                                    </div>
                                    {!notif.is_read && <div className="unread-dot"></div>}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            <style>{`
                .notification-bell-container {
                    position: relative;
                }
                .bell-icon-wrapper {
                    position: relative;
                    cursor: pointer;
                    width: 40px;
                    height: 40px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 50%;
                    transition: background 0.2s;
                }
                .bell-icon-wrapper:hover {
                    background: rgba(255, 255, 255, 0.1);
                }
                .bell-icon {
                    font-size: 1.2rem;
                    color: #fff;
                }
                .notification-badge {
                    position: absolute;
                    top: 2px;
                    right: 2px;
                    background: #e74c3c;
                    color: white;
                    border-radius: 50%;
                    width: 18px;
                    height: 18px;
                    font-size: 0.7rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: bold;
                    border: 2px solid #000;
                }

                .news-flash {
                    animation: pulse 2s infinite;
                }
                @keyframes pulse {
                    0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(231, 76, 60, 0.7); }
                    70% { transform: scale(1.1); box-shadow: 0 0 0 6px rgba(231, 76, 60, 0); }
                    100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(231, 76, 60, 0); }
                }

                .notifications-dropdown {
                    position: absolute;
                    top: 50px;
                    right: 0;
                    width: min(360px, calc(100vw - 24px));
                    max-height: min(440px, calc(100vh - 90px));
                    display: flex;
                    flex-direction: column;
                    background: #111;
                    border: 1px solid #333;
                    border-radius: 12px;
                    box-shadow: 0 10px 40px rgba(0,0,0,0.65);
                    z-index: 1000;
                    overflow: hidden;
                }

                .notifications-list {
                    flex: 1;
                    max-height: 360px;
                    overflow-y: auto;
                }

                @media (max-width: 640px) {
                    .notifications-dropdown {
                        position: fixed;
                        top: 68px;
                        left: 12px;
                        right: 12px;
                        width: auto;
                        max-width: calc(100vw - 24px);
                        max-height: calc(100vh - 96px);
                    }
                    .notifications-list {
                        max-height: calc(100vh - 160px);
                    }
                }

                .dropdown-header {
                    padding: 12px 16px;
                    border-bottom: 1px solid #222;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    background: #1a1a1a;
                }
                .dropdown-header h4 { margin: 0; font-size: 0.95rem; color: #fff; }
                .dropdown-header button {
                    background: none;
                    border: none;
                    color: var(--primary-orange);
                    font-size: 0.75rem;
                    cursor: pointer;
                }

                .notification-item {
                    padding: 12px 16px;
                    border-bottom: 1px solid #222;
                    cursor: pointer;
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    transition: background 0.2s;
                }
                .notification-item:hover { background: #161616; }
                .notification-item.unread { background: rgba(237, 80, 0, 0.05); }

                .notif-content p { margin: 0 0 4px 0; font-size: 0.9rem; color: #ddd; line-height: 1.4; }
                .notif-meta { display: flex; flex-direction: column; align-items: flex-start; }
                .notif-content .time { font-size: 0.75rem; color: #666; }
                
                .approve-btn-professional {
                    margin-top: 8px;
                    background: white;
                    color: black;
                    border: none;
                    padding: 4px 12px;
                    border-radius: 4px;
                    font-size: 0.75rem;
                    font-weight: 600;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .approve-btn-professional:hover {
                    background: #eee;
                    transform: translateY(-1px);
                }
                .approve-btn-professional svg { font-size: 0.7rem; }

                .status-tag { 
                    font-size: 0.7rem; color: var(--primary-orange); background: rgba(237, 80, 0, 0.1); 
                    padding: 2px 8px; border-radius: 4px; margin-top: 4px;
                }

                .unread-dot {
                    width: 8px;
                    height: 8px;
                    background: var(--primary-orange);
                    border-radius: 50%;
                    margin-top: 6px;
                }
                .empty-state {
                    padding: 2rem;
                    text-align: center;
                    color: #666;
                    font-size: 0.9rem;
                }
            `}</style>
        </div>
    );
};

export default NotificationBell;
