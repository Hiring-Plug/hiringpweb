import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/useToast';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import EmptyState from '../../components/EmptyState';
import Skeleton from '../../components/Skeleton';
import {
    FaPaperPlane,
    FaSearch,
    FaUser,
    FaChevronLeft,
    FaComments,
} from 'react-icons/fa';
import { sendEmailNotification, EMAIL_TEMPLATES } from '../../services/email';

function formatMessageTime(isoDate) {
    if (!isoDate) return '';
    const d = new Date(isoDate);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    return isToday
        ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const Messages = () => {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const { showToast } = useToast();

    const [conversations, setConversations] = useState([]);
    const [activeChat, setActiveChat] = useState(null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);

    const messagesEndRef = useRef(null);
    const messagesAreaRef = useRef(null);
    const activeChatRef = useRef(null);
    const onlineUserIdsRef = useRef(new Set());

    useEffect(() => {
        activeChatRef.current = activeChat;
    }, [activeChat]);

    useEffect(() => {
        if (!user?.id || !supabase) return;
        const channel = supabase.channel('hp-online-users');
        channel
            .on('presence', { event: 'sync' }, () => {
                const state = channel.presenceState();
                onlineUserIdsRef.current = new Set(Object.keys(state || {}));
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [user?.id]);

    const scrollToBottom = useCallback((force = false, smooth = true) => {
        if (!messagesAreaRef.current) return;
        const scrollArea = messagesAreaRef.current;
        const isNearBottom = scrollArea.scrollHeight - scrollArea.scrollTop - scrollArea.clientHeight < 150;
        if (force || isNearBottom) {
            messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
        }
    }, []);

    const fetchConversations = useCallback(async () => {
        if (!user?.id || !supabase) {
            setLoading(false);
            return;
        }
        try {
            const [{ data, error }, { data: unreadRows }] = await Promise.all([
                supabase
                    .from('conversations')
                    .select(`
                        *,
                        p1:participant1_id(username, avatar_url),
                        p2:participant2_id(username, avatar_url)
                    `)
                    .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
                    .order('updated_at', { ascending: false }),
                supabase
                    .from('messages')
                    .select('conversation_id')
                    .eq('receiver_id', user.id)
                    .eq('is_read', false),
            ]);

            if (error) throw error;

            const unreadMap = {};
            for (const row of unreadRows || []) {
                unreadMap[row.conversation_id] = (unreadMap[row.conversation_id] || 0) + 1;
            }

            const formatted = (data || []).map((conv) => {
                const other = conv.participant1_id === user.id ? conv.p2 : conv.p1;
                return {
                    ...conv,
                    otherUser: other,
                    unreadCount: unreadMap[conv.id] || 0,
                };
            });

            setConversations(formatted);
        } catch (error) {
            console.error('Error loading chats:', error);
        } finally {
            setLoading(false);
        }
    }, [user?.id]);

    const markAsRead = useCallback(async (convId) => {
        if (!user?.id || !supabase) return;
        try {
            await supabase
                .from('messages')
                .update({ is_read: true })
                .eq('conversation_id', convId)
                .eq('receiver_id', user.id)
                .eq('is_read', false);

            setConversations((prev) =>
                prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
            );
        } catch (error) {
            console.error('Error marking as read:', error);
        }
    }, [user?.id]);

    const fetchMessages = useCallback(async (convId) => {
        if (!supabase || !convId) return;
        const { data, error } = await supabase
            .from('messages')
            .select('*')
            .eq('conversation_id', convId)
            .order('created_at', { ascending: true });

        if (error) {
            console.error('Error fetching messages:', error);
            return;
        }
        setMessages(data || []);
        await markAsRead(convId);
        setTimeout(() => scrollToBottom(true, false), 50);
    }, [markAsRead, scrollToBottom]);

    // 1. Fetch Conversations & Global Realtime Subscriptions
    useEffect(() => {
        if (!user?.id || !supabase) return;
        fetchConversations();

        const convSubscription = supabase
            .channel('global-conversations')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'conversations',
            }, (payload) => {
                const row = payload.new || payload.old;
                if (row && (row.participant1_id === user.id || row.participant2_id === user.id)) {
                    fetchConversations();
                }
            })
            .subscribe();

        const globalMsgSubscription = supabase
            .channel('global-messages')
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'messages',
                filter: `receiver_id=eq.${user.id}`,
            }, async (payload) => {
                if (activeChatRef.current && payload.new.conversation_id === activeChatRef.current.id) {
                    await markAsRead(activeChatRef.current.id);
                    setMessages((prev) => {
                        if (prev.some((m) => m.id === payload.new.id)) return prev;
                        return [...prev, payload.new];
                    });
                    setTimeout(() => scrollToBottom(true), 100);
                }
                fetchConversations();
            })
            .subscribe();

        const handleFocus = () => {
            const activeId = activeChatRef.current?.id;
            if (activeId) markAsRead(activeId);
            fetchConversations();
        };
        window.addEventListener('focus', handleFocus);

        return () => {
            supabase.removeChannel(convSubscription);
            supabase.removeChannel(globalMsgSubscription);
            window.removeEventListener('focus', handleFocus);
        };
    }, [user?.id, fetchConversations, markAsRead, scrollToBottom]);

    // 2. Fetch Messages when Active Chat changes
    useEffect(() => {
        if (!activeChat || !user?.id || !supabase) return;
        setMessages([]);
        fetchMessages(activeChat.id);

        const subscription = supabase
            .channel(`chat:${activeChat.id}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'messages',
                filter: `conversation_id=eq.${activeChat.id}`,
            }, (payload) => {
                if (payload.new.sender_id !== user.id) {
                    setMessages((prev) => {
                        if (prev.some((m) => m.id === payload.new.id)) return prev;
                        return [...prev, payload.new];
                    });
                    scrollToBottom();
                }
            })
            .subscribe();

        return () => {
            supabase.removeChannel(subscription);
        };
    }, [activeChat, user?.id, fetchMessages, scrollToBottom]);

    // 3. Handle direct navigation to a chat
    useEffect(() => {
        if (location.state?.conversationId && conversations.length > 0) {
            const selected = conversations.find((c) => c.id === location.state.conversationId);
            if (selected) setActiveChat(selected);
        }
    }, [location.state, conversations]);

    const handleSendMessage = async (e) => {
        e.preventDefault();
        if (!supabase || !user?.id || !activeChat) return;

        const text = newMessage.trim();
        if (!text) return;
        setNewMessage('');

        const otherUserId =
            activeChat.participant1_id === user.id
                ? activeChat.participant2_id
                : activeChat.participant1_id;

        if (!otherUserId) {
            showToast('Recipient not found for this conversation.', 'error');
            return;
        }

        const tempId = `temp-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const optimisticMsg = {
            id: tempId,
            conversation_id: activeChat.id,
            sender_id: user.id,
            receiver_id: otherUserId,
            content: text,
            created_at: nowIso,
        };

        setMessages((prev) => [...prev, optimisticMsg]);
        setTimeout(() => scrollToBottom(true), 50);

        try {
            const { data: insertedMsg, error: msgError } = await supabase
                .from('messages')
                .insert([{
                    conversation_id: activeChat.id,
                    sender_id: user.id,
                    receiver_id: otherUserId,
                    content: text,
                }])
                .select('*')
                .single();

            if (msgError) throw msgError;

            if (insertedMsg) {
                setMessages((prev) => prev.map((m) => (m.id === tempId ? insertedMsg : m)));
            }

            await supabase
                .from('conversations')
                .update({ last_message: text, updated_at: nowIso })
                .eq('id', activeChat.id);

            await supabase.from('notifications').insert([{
                user_id: otherUserId,
                type: 'message',
                content: `New message from ${user.user_metadata?.username || 'User'}`,
                link: '/app/messages',
                is_read: false,
            }]);

            // Only email if recipient is NOT currently online
            const recipientOnline = onlineUserIdsRef.current.has(otherUserId);
            if (!recipientOnline) {
                const template = EMAIL_TEMPLATES.NEW_MESSAGE(user.user_metadata?.username || 'Someone', text);
                sendEmailNotification({
                    recipientUserId: otherUserId,
                    template: template.template,
                    data: { ...template.data, recipientOnline: false },
                });
            }
        } catch (error) {
            console.error('Send error:', error);
            setMessages((prev) => prev.filter((m) => m.id !== tempId));
            setNewMessage(text);
            showToast('Failed to send message. Please try again.', 'error');
        }
    };

    const filteredConversations = conversations.filter((chat) => {
        if (!searchQuery.trim()) return true;
        const name = (chat.otherUser?.username || '').toLowerCase();
        const lastMsg = (chat.last_message || '').toLowerCase();
        const query = searchQuery.toLowerCase();
        return name.includes(query) || lastMsg.includes(query);
    });

    const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

    return (
        <div className={`hp-messages-shell ${activeChat ? 'has-active-chat' : ''}`}>
            {/* Left Pane: Conversation List */}
            <aside className="hp-chat-sidebar">
                <div className="hp-chat-sidebar-head">
                    <div className="hp-chat-title-row">
                        <h2>Messages</h2>
                        {totalUnread > 0 && <Badge variant="orange">{totalUnread} unread</Badge>}
                    </div>
                    <div className="hp-chat-search">
                        <FaSearch className="hp-chat-search-ic" />
                        <input
                            type="search"
                            placeholder="Search conversations..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>

                <div className="hp-convo-list">
                    {loading ? (
                        <div className="hp-convo-skeletons">
                            {[1, 2, 3, 4].map((i) => (
                                <div key={i} className="hp-convo-skel-row">
                                    <Skeleton width="42px" height="42px" circle />
                                    <div style={{ flex: 1 }}>
                                        <Skeleton width="55%" height="0.95rem" style={{ marginBottom: '6px' }} />
                                        <Skeleton width="80%" height="0.8rem" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : conversations.length === 0 ? (
                        <div className="hp-convo-empty">
                            <EmptyState
                                icon={<FaComments />}
                                title="No conversations yet"
                                description="Apply to roles or message candidates from your Applications pipeline to start a thread."
                                actionLabel="Go to Applications"
                                onAction={() => navigate('/app/applications')}
                            />
                        </div>
                    ) : filteredConversations.length === 0 ? (
                        <p className="hp-no-results">No conversations match &ldquo;{searchQuery}&rdquo;.</p>
                    ) : (
                        filteredConversations.map((chat) => {
                            const isActive = activeChat?.id === chat.id;
                            const otherName = chat.otherUser?.username || 'Member';
                            return (
                                <button
                                    key={chat.id}
                                    type="button"
                                    className={`hp-convo-item ${isActive ? 'active' : ''}`}
                                    onClick={() => setActiveChat(chat)}
                                >
                                    <div className="hp-convo-avatar">
                                        {chat.otherUser?.avatar_url ? (
                                            <img src={chat.otherUser.avatar_url} alt={otherName} />
                                        ) : (
                                            otherName.charAt(0).toUpperCase() || <FaUser />
                                        )}
                                    </div>

                                    <div className="hp-convo-body">
                                        <div className="hp-convo-top">
                                            <h4>{otherName}</h4>
                                            <span className="hp-convo-time">{formatMessageTime(chat.updated_at)}</span>
                                        </div>
                                        <div className="hp-convo-bottom">
                                            <p>{chat.last_message || 'Start chatting...'}</p>
                                            {chat.unreadCount > 0 && (
                                                <Badge variant="solid">{chat.unreadCount}</Badge>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </aside>

            {/* Right Pane: Active Thread */}
            <section className="hp-chat-thread">
                {activeChat ? (
                    <>
                        <header className="hp-thread-header">
                            <button
                                type="button"
                                className="hp-thread-back"
                                onClick={() => setActiveChat(null)}
                                aria-label="Back to conversations"
                            >
                                <FaChevronLeft />
                            </button>

                            <div className="hp-thread-user">
                                <div className="hp-convo-avatar sm">
                                    {activeChat.otherUser?.avatar_url ? (
                                        <img src={activeChat.otherUser.avatar_url} alt={activeChat.otherUser?.username} />
                                    ) : (
                                        (activeChat.otherUser?.username || 'U').charAt(0).toUpperCase()
                                    )}
                                </div>
                                <div>
                                    <h3>{activeChat.otherUser?.username || 'Member'}</h3>
                                    <span className="hp-thread-status">Direct Message</span>
                                </div>
                            </div>

                            {activeChat.otherUser?.username && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => navigate(`/u/${activeChat.otherUser.username}`)}
                                >
                                    View Profile
                                </Button>
                            )}
                        </header>

                        <div className="hp-messages-scroll" ref={messagesAreaRef}>
                            {messages.length === 0 ? (
                                <div className="hp-thread-empty">
                                    <p>No messages yet. Say hello to start the conversation!</p>
                                </div>
                            ) : (
                                messages.map((msg, i) => {
                                    const isSent = msg.sender_id === user.id;
                                    return (
                                        <div key={msg.id || i} className={`hp-bubble-row ${isSent ? 'sent' : 'received'}`}>
                                            <div className={`hp-bubble ${isSent ? 'sent' : 'received'}`}>
                                                <p>{msg.content}</p>
                                                <span className="hp-msg-time">
                                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        <form className="hp-thread-input-bar" onSubmit={handleSendMessage}>
                            <input
                                value={newMessage}
                                onChange={(e) => setNewMessage(e.target.value)}
                                placeholder="Write a message..."
                            />
                            <Button
                                type="submit"
                                variant="primary"
                                size="md"
                                disabled={!newMessage.trim()}
                                aria-label="Send message"
                            >
                                <FaPaperPlane /> Send
                            </Button>
                        </form>
                    </>
                ) : (
                    <div className="hp-no-thread">
                        <EmptyState
                            icon={<FaComments />}
                            title={conversations.length === 0 ? 'Your inbox is empty' : 'Select a conversation'}
                            description={
                                conversations.length === 0
                                    ? 'Start a conversation from an application or browse open roles.'
                                    : 'Choose a thread from the left to read and reply.'
                            }
                            actionLabel={conversations.length === 0 ? 'Browse Jobs' : undefined}
                            onAction={conversations.length === 0 ? () => navigate('/app/jobs') : undefined}
                        />
                    </div>
                )}
            </section>

            <style>{`
                .hp-messages-shell {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: grid;
                    grid-template-columns: 340px minmax(0, 1fr);
                    height: calc(100vh - 116px);
                    background: var(--color-surface);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    overflow: hidden;
                    box-shadow: var(--shadow-md);
                }

                /* Left Conversation List */
                .hp-chat-sidebar {
                    border-right: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    min-height: 0;
                    background: var(--color-bg);
                }
                .hp-chat-sidebar-head {
                    padding: var(--space-4);
                    border-bottom: 1px solid var(--color-border);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-chat-title-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                }
                .hp-chat-title-row h2 {
                    margin: 0;
                    font-size: var(--text-xl);
                    color: var(--color-text);
                }
                .hp-chat-search {
                    position: relative;
                    display: flex;
                    align-items: center;
                }
                .hp-chat-search-ic {
                    position: absolute;
                    left: var(--space-3);
                    color: var(--color-text-subtle);
                    font-size: var(--text-xs);
                    pointer-events: none;
                }
                .hp-chat-search input {
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border);
                    border-radius: var(--radius);
                    padding: var(--space-2) var(--space-3) var(--space-2) calc(var(--space-6) + var(--space-2));
                    color: var(--color-text);
                    font-size: var(--text-sm);
                }
                .hp-chat-search input::placeholder { color: var(--color-text-subtle); }
                .hp-chat-search input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }

                .hp-convo-list {
                    flex: 1;
                    overflow-y: auto;
                }
                .hp-convo-skeletons {
                    padding: var(--space-4);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-4);
                }
                .hp-convo-skel-row {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                }
                .hp-convo-empty {
                    padding: var(--space-4);
                }
                .hp-no-results {
                    padding: var(--space-6);
                    text-align: center;
                    font-size: var(--text-sm);
                    color: var(--color-text-muted);
                }

                .hp-convo-item {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    width: 100%;
                    padding: var(--space-3) var(--space-4);
                    border-bottom: 1px solid var(--color-border);
                    text-align: left;
                    transition: background 0.15s ease;
                    position: relative;
                }
                .hp-convo-item:hover {
                    background: var(--color-surface-elevated);
                }
                .hp-convo-item.active {
                    background: var(--color-primary-soft);
                }
                .hp-convo-item.active::before {
                    content: '';
                    position: absolute;
                    left: 0;
                    top: 0;
                    bottom: 0;
                    width: 3px;
                    background: var(--color-primary);
                }

                .hp-convo-avatar {
                    width: 42px;
                    height: 42px;
                    border-radius: var(--radius-full);
                    background: var(--color-primary);
                    color: var(--color-text);
                    font-weight: 700;
                    font-size: var(--text-sm);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    overflow: hidden;
                }
                .hp-convo-avatar.sm {
                    width: 36px;
                    height: 36px;
                    font-size: var(--text-xs);
                }
                .hp-convo-avatar img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .hp-convo-body {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 3px;
                }
                .hp-convo-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                }
                .hp-convo-top h4 {
                    margin: 0;
                    font-size: var(--text-sm);
                    color: var(--color-text);
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .hp-convo-time {
                    font-size: 0.72rem;
                    color: var(--color-text-subtle);
                    flex-shrink: 0;
                }
                .hp-convo-bottom {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-2);
                }
                .hp-convo-bottom p {
                    margin: 0;
                    font-size: var(--text-xs);
                    color: var(--color-text-muted);
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                /* Right Thread Pane */
                .hp-chat-thread {
                    display: flex;
                    flex-direction: column;
                    min-height: 0;
                    min-width: 0;
                    background: var(--color-bg);
                }
                .hp-thread-header {
                    flex-shrink: 0;
                    padding: var(--space-3) var(--space-5);
                    border-bottom: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                    background: rgba(10, 10, 10, 0.96);
                    backdrop-filter: blur(8px);
                }
                .hp-thread-back {
                    display: none;
                    width: 34px;
                    height: 34px;
                    border-radius: var(--radius);
                    border: 1px solid var(--color-border);
                    color: var(--color-text);
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .hp-thread-user {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex: 1;
                    min-width: 0;
                }
                .hp-thread-user h3 {
                    margin: 0;
                    font-size: var(--text-base);
                    color: var(--color-text);
                }
                .hp-thread-status {
                    font-size: var(--text-xs);
                    color: var(--color-text-subtle);
                }

                .hp-messages-scroll {
                    flex: 1;
                    min-height: 0;
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    padding: var(--space-5);
                    display: flex;
                    flex-direction: column;
                    gap: var(--space-3);
                }
                .hp-thread-empty {
                    margin: auto;
                    text-align: center;
                    color: var(--color-text-subtle);
                    font-size: var(--text-sm);
                }
                .hp-bubble-row {
                    display: flex;
                    width: 100%;
                }
                .hp-bubble-row.sent { justify-content: flex-end; }
                .hp-bubble-row.received { justify-content: flex-start; }

                .hp-bubble {
                    max-width: 72%;
                    padding: 10px 14px;
                    border-radius: 16px;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    box-shadow: var(--shadow-sm);
                }
                .hp-bubble.sent {
                    background: var(--color-primary);
                    color: var(--color-text);
                    border-bottom-right-radius: 4px;
                }
                .hp-bubble.received {
                    background: var(--color-surface-elevated);
                    color: var(--color-text);
                    border: 1px solid var(--color-border);
                    border-bottom-left-radius: 4px;
                }
                .hp-bubble p {
                    margin: 0;
                    font-size: var(--text-sm);
                    line-height: 1.45;
                    word-break: break-word;
                }
                .hp-msg-time {
                    font-size: 0.68rem;
                    opacity: 0.72;
                    align-self: flex-end;
                }

                .hp-thread-input-bar {
                    flex-shrink: 0;
                    padding: var(--space-3) var(--space-4);
                    padding-bottom: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
                    border-top: 1px solid var(--color-border);
                    display: flex;
                    align-items: center;
                    gap: var(--space-2);
                    background: rgba(10, 10, 10, 0.98);
                }
                .hp-thread-input-bar input {
                    flex: 1;
                    min-width: 0;
                    width: 100%;
                    background: var(--color-surface-elevated);
                    border: 1px solid var(--color-border-strong);
                    border-radius: var(--radius-full);
                    padding: 10px 16px;
                    color: var(--color-text);
                    font-size: 16px; /* Prevents iOS auto-zoom on focus */
                }
                .hp-thread-input-bar input::placeholder { color: var(--color-text-subtle); }
                .hp-thread-input-bar input:focus {
                    border-color: var(--color-primary);
                    box-shadow: 0 0 0 3px var(--color-primary-soft);
                }

                .hp-no-thread {
                    margin: auto;
                    padding: var(--space-6);
                    width: 100%;
                    max-width: 420px;
                }

                @media (max-width: 768px) {
                    .hp-messages-shell {
                        grid-template-columns: 1fr;
                        height: calc(100dvh - 140px);
                        max-height: calc(100dvh - 140px);
                    }
                    .hp-messages-shell.has-active-chat .hp-chat-sidebar {
                        display: none;
                    }
                    .hp-messages-shell:not(.has-active-chat) .hp-chat-thread {
                        display: none;
                    }
                    .hp-messages-shell.has-active-chat .hp-chat-thread {
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        z-index: 1200;
                        height: 100vh;
                        height: 100dvh;
                        max-height: 100dvh;
                        width: 100vw;
                        max-width: 100vw;
                    }
                    .hp-thread-header {
                        padding: var(--space-3);
                    }
                    .hp-messages-scroll {
                        padding: var(--space-4) var(--space-3);
                    }
                    .hp-thread-input-bar {
                        padding: var(--space-2) var(--space-3);
                        padding-bottom: calc(var(--space-2) + env(safe-area-inset-bottom, 0px));
                    }
                    .hp-thread-back {
                        display: inline-flex;
                    }
                    .hp-bubble {
                        max-width: 85%;
                    }
                }
            `}</style>
        </div>
    );
};

export default Messages;
