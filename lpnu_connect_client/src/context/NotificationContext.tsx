/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiJson } from '../lib/api';
import { useToast } from './ToastContext';
import { useActiveChat } from './ActiveChatContext';
import type { MessageRead } from '../pages/inbox/types';

interface ConversationSummary {
  unread_count?: number | null;
}

export interface SocketMessage {
  type?: string;
  chat_id?: number | string;
  message?: MessageRead;
  reader_uid?: string;
}

interface NotificationContextType {
  hasUnreadChats: boolean;
  setHasUnreadChats: (val: boolean) => void;
  unreadCount: number;
  setUnreadCount: (val: number | ((current: number) => number)) => void;
  globalSocketMsg: SocketMessage | null;
}

export const NotificationContext = createContext<NotificationContextType>({
  hasUnreadChats: false,
  setHasUnreadChats: () => {},
  unreadCount: 0,
  setUnreadCount: () => {},
  globalSocketMsg: null,
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile } = useAuth();
  const toast = useToast();
  const { activeChatIdRef } = useActiveChat();
  const [hasUnreadChats, setHasUnreadChats] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [globalSocketMsg, setGlobalSocketMsg] = useState<SocketMessage | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setHasUnreadChats(unreadCount > 0);
  }, [unreadCount]);

  const refreshUnreadCount = useCallback(async (token: string) => {
    const chats = await apiJson<ConversationSummary[]>('/chat/conversations', { token });
    const totalUnread = chats.reduce((sum, chat) => sum + (chat.unread_count || 0), 0);
    setUnreadCount(totalUnread);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('lpnu_token');
    if (!token || !profile?.uid) {
      setUnreadCount(0);
      setHasUnreadChats(false);
      return;
    }

    let closedByEffect = false;
    let ws: WebSocket | null = null;

    void refreshUnreadCount(token)
      .catch((err) => console.error('Failed to fetch initial unread status:', err));

    const connect = () => {
      const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || window.location.origin).replace(
        /\/$/,
        '',
      );
      const wsBaseUrl = apiBase.replace(/^http/, 'ws');
      const wsUrl = `${wsBaseUrl}/chat/ws/notifications?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        let data: SocketMessage;
        try {
          data = JSON.parse(event.data) as SocketMessage;
        } catch (err) {
          console.error('Invalid notification payload:', err);
          return;
        }

        setGlobalSocketMsg(data);

        const message = data.message;
        if (data.type === 'new_message' && message && message.sender_uid !== profile.uid) {
          // Suppress the popup + counter bump when the user is already
          // looking at this chat — they're seeing the message live.
          const incomingChatId = typeof data.chat_id === 'string'
            ? Number(data.chat_id)
            : data.chat_id ?? null;
          const isViewingThisChat =
            incomingChatId !== null && incomingChatId === activeChatIdRef.current;
          if (isViewingThisChat) {
            return;
          }
          setUnreadCount((current) => current + 1);
          toast.success({
            title: 'New message',
            message:
              message.msg_type && message.msg_type !== 'text'
                ? 'You received an attachment.'
                : message.text || 'You received a message.',
          });
        } else if (data.type === 'new_notification') {
          setUnreadCount((current) => current + 1);
        } else if (data.type === 'messages_read') {
          void refreshUnreadCount(token).catch((err) =>
            console.error('Failed to refresh unread status:', err),
          );
        }
      };

      ws.onerror = (event) => {
        console.error('Notification socket error:', event);
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        reconnectTimerRef.current = window.setTimeout(connect, 3000);
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      ws?.close();
    };
  }, [profile?.uid, refreshUnreadCount, toast]);

  return (
    <NotificationContext.Provider
      value={{
        hasUnreadChats,
        setHasUnreadChats,
        unreadCount,
        setUnreadCount,
        globalSocketMsg,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotification = () => useContext(NotificationContext);
