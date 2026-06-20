/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useMemo, useRef, useState } from 'react';

/**
 * Tracks which chat is currently open in the Inbox view. The NotificationContext
 * reads this to suppress toast popups + unread-count bumps for messages that
 * arrive in the chat the user is already looking at.
 *
 * We expose both a React state value (for components that want to re-render
 * based on it) and a ref (for the WebSocket handler in NotificationContext,
 * which runs inside a useEffect closure and would otherwise see stale state).
 */
interface ActiveChatContextValue {
  activeChatId: number | null;
  setActiveChatId: (id: number | null) => void;
  /** Read-only ref so non-React callers (sockets) get the current value. */
  activeChatIdRef: React.MutableRefObject<number | null>;
}

const ActiveChatContext = createContext<ActiveChatContextValue | null>(null);

export const ActiveChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeChatId, setActiveChatIdState] = useState<number | null>(null);
  const activeChatIdRef = useRef<number | null>(null);

  const setActiveChatId = (id: number | null) => {
    activeChatIdRef.current = id;
    setActiveChatIdState(id);
  };

  const value = useMemo<ActiveChatContextValue>(
    () => ({ activeChatId, setActiveChatId, activeChatIdRef }),
    [activeChatId],
  );

  return <ActiveChatContext.Provider value={value}>{children}</ActiveChatContext.Provider>;
};

export const useActiveChat = (): ActiveChatContextValue => {
  const ctx = useContext(ActiveChatContext);
  if (!ctx) throw new Error('useActiveChat must be used inside <ActiveChatProvider>');
  return ctx;
};
