import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiJson } from '../lib/api';
import type { UserSearchResult } from '../types/api';

interface HeaderConversation {
  chat_id: number;
  interlocutor_uid: string | null;
  interlocutor_name?: string;
  interlocutor_avatar?: string;
  unread_count?: number;
  last_message?: {
    text?: string;
    msg_type?: string;
    created_at?: string;
  } | null;
}

interface HeaderUserProfile {
  name?: string;
  avatar_url?: string | null;
}

const Header: React.FC = () => {
  const { profile, logout, isModerator, getIdToken } = useAuth();
  const { hasUnreadChats, unreadCount, setUnreadCount } = useNotification();
  const toast = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationItems, setNotificationItems] = useState<HeaderConversation[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobileMenuOpen]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'relative px-2 py-4 text-sm font-semibold transition-colors sm:px-3',
      isActive
        ? 'text-[#191919] after:absolute after:bottom-0 after:left-2 after:right-2 after:h-0.5 after:rounded-full after:bg-[#191919] sm:after:left-3 sm:after:right-3'
        : 'text-[#666666] hover:text-[#191919]',
    ].join(' ');

  const avatarSrc =
    profile?.avatar_url ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.name ?? '?')}&background=e9e5df&color=191919`;

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void (async () => {
        const token = await getIdToken();
        if (!token) {
          setIsSearching(false);
          return;
        }
        try {
          const results = await apiJson<UserSearchResult[]>(
            `/users/search?q=${encodeURIComponent(query)}&limit=8`,
            { token },
          );
          setSearchResults(results);
        } catch (err) {
          setSearchResults([]);
          setSearchError(err instanceof ApiError ? err.body : 'Could not search users.');
        } finally {
          setIsSearching(false);
        }
      })();
    }, 300);

    return () => window.clearTimeout(timer);
  }, [getIdToken, searchQuery]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
      if (!notificationsRef.current?.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
    setIsSearchOpen(false);
  };

  const loadNotifications = async (markAsRead = false) => {
    const token = await getIdToken();
    if (!token) return;

    setNotificationsLoading(true);
    setNotificationsError(null);
    try {
      let conversations = await apiJson<HeaderConversation[]>('/chat/conversations', { token });
      const unreadConversations = conversations.filter((conversation) => (conversation.unread_count || 0) > 0);

      if (markAsRead && unreadConversations.length > 0) {
        const readResults = await Promise.allSettled(
          unreadConversations.map((conversation) =>
            apiJson(`/chat/conversations/${conversation.chat_id}/read-all`, {
              method: 'POST',
              token,
            }),
          ),
        );
        const readChatIds = new Set(
          unreadConversations
            .filter((_, index) => readResults[index].status === 'fulfilled')
            .map((conversation) => conversation.chat_id),
        );

        if (readChatIds.size > 0) {
          conversations = conversations.map((conversation) =>
            readChatIds.has(conversation.chat_id) ? { ...conversation, unread_count: 0 } : conversation,
          );
          const remainingUnreadCount = conversations.reduce(
            (sum, conversation) => sum + (conversation.unread_count || 0),
            0,
          );
          setUnreadCount(remainingUnreadCount);
        }

        if (readResults.some((result) => result.status === 'rejected')) {
          setNotificationsError('Could not mark all notifications as read.');
          toast.error('Could not mark all notifications as read.');
        }
      }

      const recentConversations = conversations
        .filter((conversation) => conversation.last_message || (conversation.unread_count || 0) > 0)
        .sort((a, b) => {
          const aTime = a.last_message?.created_at ? new Date(a.last_message.created_at).getTime() : 0;
          const bTime = b.last_message?.created_at ? new Date(b.last_message.created_at).getTime() : 0;
          return bTime - aTime;
        })
        .slice(0, 8);

      const enrichedConversations = await Promise.all(
        recentConversations.map(async (conversation) => {
          if (conversation.interlocutor_name || !conversation.interlocutor_uid) {
            return conversation;
          }

          try {
            const user = await apiJson<HeaderUserProfile>(`/users/${conversation.interlocutor_uid}`, {
              token,
            });
            return {
              ...conversation,
              interlocutor_name: user.name || conversation.interlocutor_uid,
              interlocutor_avatar: user.avatar_url ?? conversation.interlocutor_avatar,
            };
          } catch {
            return conversation;
          }
        }),
      );
      setNotificationItems(enrichedConversations);
    } catch (err) {
      const message = err instanceof ApiError ? err.body : 'Could not load notifications.';
      setNotificationItems([]);
      setNotificationsError(message);
      toast.error({ title: 'Could not load notifications.', message });
    } finally {
      setNotificationsLoading(false);
    }
  };

  const toggleNotifications = () => {
    setIsNotificationsOpen((open) => {
      const nextOpen = !open;
      if (nextOpen) void loadNotifications(true);
      return nextOpen;
    });
  };

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-black/10 bg-white">
      <div className="mx-auto flex h-[52px] max-w-[1128px] items-center gap-2 px-2 sm:gap-4 sm:px-4 lg:px-6">
        {/* Hamburger: visible only below md. */}
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#191919] hover:bg-black/[0.05] md:hidden"
          aria-label="Open menu"
          aria-expanded={isMobileMenuOpen}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <NavLink
          to="/feed"
          className="shrink-0 text-lg font-semibold tracking-tight text-[#0a66c2] sm:text-xl"
        >
          LPNU Connect
        </NavLink>

        <div className="mx-2 hidden min-w-0 flex-1 md:block">
          <div className="relative max-w-md" ref={searchRef}>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#666666]">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="search"
              placeholder="Search people"
              aria-label="Search people"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              onFocus={() => setIsSearchOpen(true)}
              className="w-full rounded border border-black/15 bg-[#eef3f8] py-1.5 pl-9 pr-9 text-sm text-[#191919] placeholder:text-[#666666] focus:border-[#0a66c2] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0a66c2]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#666666] hover:bg-black/[0.06] hover:text-[#191919]"
                aria-label="Clear search"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            ) : null}

            {isSearchOpen && searchQuery.trim() ? (
              <div className="absolute left-0 right-0 top-[calc(100%+0.35rem)] z-50 overflow-hidden rounded-lg border border-black/10 bg-white shadow-xl">
                {isSearching ? (
                  <div className="space-y-2 p-3">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <div key={index} className="flex animate-pulse items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-gray-200" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="h-3 w-32 rounded bg-gray-200" />
                          <div className="h-3 w-44 rounded bg-gray-200" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {!isSearching && searchError ? (
                  <div className="p-3 text-sm text-red-700">{searchError}</div>
                ) : null}

                {!isSearching && !searchError && searchResults.length === 0 ? (
                  <div className="p-3 text-sm text-[#666666]">No people found.</div>
                ) : null}

                {!isSearching && !searchError && searchResults.length > 0 ? (
                  <div className="max-h-80 overflow-y-auto py-1">
                    {searchResults.map((user) => (
                      <Link
                        key={user.uid}
                        to={`/profile/${user.uid}`}
                        onClick={clearSearch}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-[#eef3f8]"
                      >
                        <img
                          src={
                            user.avatar_url ??
                            `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&size=64`
                          }
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-full object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#191919]">{user.name}</p>
                          <p className="truncate text-xs text-[#666666]">
                            {user.faculty} - {user.group}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <nav className="hidden min-w-0 flex-1 items-center justify-end gap-0.5 overflow-x-auto md:flex md:justify-center md:flex-none md:gap-1">
          <NavLink to="/feed" end className={linkClass}>
            Home
          </NavLink>

          <NavLink
            to="/inbox"
            className={({ isActive }) => `
              relative px-2 py-4 text-sm font-semibold transition-all sm:px-3
              ${
                isActive
                  ? 'text-[#191919] after:absolute after:bottom-0 after:left-2 after:right-2 after:h-0.5 after:rounded-full after:bg-[#191919] sm:after:left-3 sm:after:right-3'
                  : 'text-[#666666] hover:text-[#191919]'
              }
              ${hasUnreadChats && !isActive ? 'text-[#0a66c2] drop-shadow-[0_0_6px_rgba(10,102,194,0.6)]' : ''}
            `}
          >
            Messaging
            {hasUnreadChats ? (
              <span className="absolute right-1 top-3 h-2 w-2 rounded-full bg-red-500 shadow-[0_0_4px_rgba(239,68,68,0.8)] sm:right-2" />
            ) : null}
          </NavLink>

          <NavLink to="/people" className={linkClass}>
            People
          </NavLink>
          <NavLink to="/community" className={linkClass}>
            Groups
          </NavLink>
          <NavLink to="/labs" className={linkClass}>
            Labs
          </NavLink>
          <NavLink to="/schedule" className={linkClass}>
            Calendar
          </NavLink>
          {isModerator ? (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          ) : null}
        </nav>

        {/* Spacer on mobile so the icon cluster sits at the right edge. */}
        <div className="flex-1 md:hidden" />

        <div className="flex shrink-0 items-center gap-2 pl-1 sm:gap-3 sm:pl-2">
          <div className="relative" ref={notificationsRef}>
            <button
              type="button"
              onClick={toggleNotifications}
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              aria-expanded={isNotificationsOpen}
              aria-haspopup="menu"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M15 17h5l-1.4-1.4A2 2 0 0118 14.17V11a6 6 0 10-12 0v3.17a2 2 0 01-.6 1.43L4 17h5m6 0a3 3 0 11-6 0m6 0H9"
                />
              </svg>
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </button>

            {isNotificationsOpen ? (
              <div className="absolute right-0 top-[calc(100%+0.45rem)] z-50 w-[min(22rem,calc(100vw-1rem))] overflow-hidden rounded-lg border border-black/10 bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-black/10 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#191919]">Notifications</p>
                    <p className="text-xs text-[#666666]">
                      {unreadCount > 0 ? `${unreadCount} unread` : 'No unread notifications'}
                    </p>
                  </div>
                  <Link
                    to="/inbox"
                    onClick={() => setIsNotificationsOpen(false)}
                    className="text-xs font-semibold text-[#0a66c2] hover:underline"
                  >
                    Inbox
                  </Link>
                </div>

                {notificationsLoading ? (
                  <div className="space-y-3 p-4">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <div key={index} className="flex animate-pulse gap-3">
                        <div className="h-9 w-9 rounded-full bg-gray-200" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="h-3 w-32 rounded bg-gray-200" />
                          <div className="h-3 w-full rounded bg-gray-200" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {!notificationsLoading && notificationsError ? (
                  <div className="p-4 text-sm text-red-700">{notificationsError}</div>
                ) : null}

                {!notificationsLoading && !notificationsError && notificationItems.length === 0 ? (
                  <div className="p-4 text-sm text-[#666666]">No notifications yet.</div>
                ) : null}

                {!notificationsLoading && notificationItems.length > 0 ? (
                  <div className="max-h-96 overflow-y-auto py-1">
                    {notificationItems.map((item) => {
                      const displayName =
                        item.interlocutor_name || item.interlocutor_uid || 'New message';
                      const itemUnreadCount = item.unread_count || 0;
                      const preview =
                        item.last_message?.msg_type && item.last_message.msg_type !== 'text'
                          ? 'File attachment'
                          : item.last_message?.text || 'New message';
                      return (
                        <Link
                          key={item.chat_id}
                          to="/inbox"
                          onClick={() => setIsNotificationsOpen(false)}
                          className={`flex gap-3 px-4 py-3 transition hover:bg-[#eef3f8] ${
                            itemUnreadCount > 0 ? 'bg-[#eef3f8]/70' : ''
                          }`}
                        >
                          <img
                            src={
                              item.interlocutor_avatar ??
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&size=64`
                            }
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-full object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-[#191919]">
                                {displayName}
                              </p>
                              {itemUnreadCount > 0 ? (
                                <span className="shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {itemUnreadCount}
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-xs text-[#666666]">{preview}</p>
                            {item.last_message?.created_at ? (
                              <p className="mt-1 text-[11px] text-[#999999]">
                                {new Date(item.last_message.created_at).toLocaleString()}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="hidden text-xs font-semibold text-[#666666] hover:text-[#0a66c2] sm:inline"
          >
            Sign out
          </button>
          <NavLink
            to="/profile"
            className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a66c2]"
            aria-label="Profile"
          >
            <img
              src={avatarSrc}
              alt=""
              className="h-8 w-8 rounded-full border border-black/10 object-cover sm:h-9 sm:w-9"
            />
          </NavLink>
        </div>
      </div>

      {/* ── Mobile drawer ───────────────────────────────────────────── */}
      {isMobileMenuOpen ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setIsMobileMenuOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85vw] overflow-y-auto bg-white shadow-2xl">
            <div className="flex h-[52px] items-center justify-between border-b border-black/10 px-4">
              <span className="text-lg font-semibold text-[#0a66c2]">LPNU Connect</span>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-md text-[#404040] hover:bg-black/[0.05]"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <nav className="flex flex-col py-2">
              {[
                { to: '/feed', label: 'Home', end: true },
                { to: '/inbox', label: 'Messaging' },
                { to: '/people', label: 'People' },
                { to: '/community', label: 'Groups' },
                { to: '/labs', label: 'Labs' },
                { to: '/schedule', label: 'Calendar' },
                { to: '/profile', label: 'Profile' },
                ...(isModerator ? [{ to: '/admin', label: 'Admin' }] : []),
              ].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `border-l-4 px-4 py-3 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'border-[#0a66c2] bg-[#eef3f8] text-[#0a66c2]'
                        : 'border-transparent text-[#191919] hover:bg-black/[0.04]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  void logout();
                }}
                className="mt-2 border-t border-black/10 px-4 py-3 text-left text-sm font-semibold text-[#666666] hover:bg-black/[0.04] hover:text-[#0a66c2]"
              >
                Sign out
              </button>
            </nav>
          </div>
        </div>
      ) : null}
    </header>
  );
};

export default Header;
