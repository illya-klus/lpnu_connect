import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useActiveChat } from "../../context/ActiveChatContext";
import { useNotification } from "../../context/NotificationContext";
import { useToast } from "../../context/ToastContext";
import { apiJson } from "../../lib/api";
import ChatSidebar from "./ChatSideBar";
import ChatArea from "./ChatArea";
import type { SocketMessage } from "../../context/NotificationContext";
import type { ConversationRead, MessageRead } from "./types";

interface InterlocutorProfile {
  name?: string;
  avatar_url?: string | null;
}

interface LiveMessageEvent {
  eventId: number;
  chatId: number;
  message: MessageRead;
}

const getSocketChatId = (data: SocketMessage): number | null => {
  const rawChatId = data.chat_id ?? data.message?.chat_id;
  const chatId = typeof rawChatId === "string" ? Number(rawChatId) : rawChatId;
  return typeof chatId === "number" && Number.isFinite(chatId) ? chatId : null;
};

const normalizeSocketMessage = (message: MessageRead, chatId: number, eventId: number): MessageRead => {
  const partial = message as Partial<MessageRead>;
  return {
    ...message,
    id: partial.id ?? `socket-${chatId}-${eventId}`,
    chat_id: chatId,
    text: partial.text ?? "",
    msg_type: partial.msg_type || "text",
    created_at: partial.created_at || new Date().toISOString(),
    is_read: Boolean(partial.is_read),
  };
};

const Inbox: React.FC = () => {
  const { profile: user } = useAuth();
  const token = localStorage.getItem("lpnu_token");
  const { globalSocketMsg, setHasUnreadChats, setUnreadCount } = useNotification();
  const { setActiveChatId } = useActiveChat();
  const toast = useToast();

  const [threads, setThreads] = useState<ConversationRead[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Keep the global "currently open chat" in sync. The notification socket
  // reads this to silence toasts for the chat the user is already looking at.
  useEffect(() => {
    setActiveChatId(activeId);
    return () => setActiveChatId(null);
  }, [activeId, setActiveChatId]);

  // Honor /inbox?chat=<id> deep-link (used when "Message author" buttons land here).
  useEffect(() => {
    const chatParam = searchParams.get("chat");
    if (!chatParam) return;
    const id = Number(chatParam);
    if (Number.isFinite(id)) {
      setActiveId(id);
      const next = new URLSearchParams(searchParams);
      next.delete("chat");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const [liveMessage, setLiveMessage] = useState<LiveMessageEvent | null>(null);
  const liveEventIdRef = useRef(0);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; chatId: number } | null>(null);
  const [chatToDelete, setChatToDelete] = useState<number | null>(null);

  // Скидаємо світіння в хедері
  useEffect(() => {
    const totalUnread = threads.reduce((acc, t) => acc + (t.unread_count || 0), 0);
    setHasUnreadChats(totalUnread > 0);
    setUnreadCount(totalUnread);
  }, [threads, setHasUnreadChats, setUnreadCount]);

  // Закриваємо контекстне меню при кліку
  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const fetchConversations = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiJson<ConversationRead[]>("/chat/conversations", { token });
      const threadsWithNames = await Promise.all(
        data.map(async (chat) => {
          if (chat.interlocutor_uid) {
            try {
              const uProf = await apiJson<InterlocutorProfile>(`/users/${chat.interlocutor_uid}`, { token });
              return {
                ...chat,
                interlocutor_name: uProf.name,
                interlocutor_avatar: uProf.avatar_url ?? undefined,
              };
            } catch {
              return chat;
            }
          }
          return chat;
        })
      );
      setThreads(threadsWithNames);
    } catch {
      toast.error("Could not load chats.");
    }
  }, [token, toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchConversations(), 0);
    return () => window.clearTimeout(timer);
  }, [fetchConversations]);

  const confirmDeleteChat = async () => {
    if (!token || !chatToDelete) return;
    try {
      await apiJson(`/chat/conversations/${chatToDelete}`, { method: "DELETE", token });
      setThreads((prev) => prev.filter((t) => t.chat_id !== chatToDelete));
      if (activeId === chatToDelete) setActiveId(null);
      setChatToDelete(null);
      toast.success("Chat deleted.");
    } catch {
      toast.error("Could not delete chat.");
    }
  };

  const handleRightClick = (e: React.MouseEvent, chatId: number) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, chatId });
  };

  const markAsRead = useCallback(async (chatId: number) => {
    if (!token) return;
    try {
      await apiJson(`/chat/conversations/${chatId}/read-all`, { method: "POST", token });
      setThreads((prev) => prev.map((t) => (t.chat_id === chatId ? { ...t, unread_count: 0 } : t)));
    } catch {
      toast.error("Could not mark chat as read.");
    }
  }, [token, toast]);

  const updateThreadLastMessage = useCallback((chatId: number, message: MessageRead) => {
    setThreads((prev) => prev.map((t) => (t.chat_id === chatId ? { ...t, last_message: message } : t)));
  }, []);

  // Глобальне оновлення списку чатів
  useEffect(() => {
    if (
      !globalSocketMsg ||
      globalSocketMsg.type !== "new_message" ||
      !globalSocketMsg.message
    ) {
      return;
    }
    const message = globalSocketMsg.message;
    const chatId = getSocketChatId(globalSocketMsg);
    if (chatId === null) return;
    const eventId = liveEventIdRef.current + 1;
    liveEventIdRef.current = eventId;
    const normalizedMessage = normalizeSocketMessage(message, chatId, eventId);
    setLiveMessage({ eventId, chatId, message: normalizedMessage });

    const timer = window.setTimeout(() => {
      setThreads((prevThreads) => {
        const isChatExists = prevThreads.some((thread) => thread.chat_id === chatId);
        if (!isChatExists) {
          void fetchConversations();
          return prevThreads;
        }

        return prevThreads.map((thread) => {
          if (thread.chat_id !== chatId) return thread;

          const isChatActive = activeId === chatId;
          const isFromMe = normalizedMessage.sender_uid === user?.uid;
          const unreadCount = (thread.unread_count || 0) + (!isChatActive && !isFromMe ? 1 : 0);

          return { ...thread, last_message: normalizedMessage, unread_count: unreadCount };
        });
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [globalSocketMsg, activeId, user?.uid, fetchConversations]);

  const activeThread = threads.find((t) => t.chat_id === activeId);

  return (
    <>
      {contextMenu && (
        <div style={{ top: contextMenu.y, left: contextMenu.x }} className="fixed z-50 w-48 bg-white border border-gray-200 rounded-md shadow-lg py-1">
          <button onClick={() => setChatToDelete(contextMenu.chatId)} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition">
            Видалити чат
          </button>
        </div>
      )}

      {chatToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full mx-4 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Видалити розмову?</h3>
            <div className="flex justify-end gap-3 mt-4">
              <button onClick={() => setChatToDelete(null)} className="px-4 py-2 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg">Скасувати</button>
              <button onClick={confirmDeleteChat} className="px-4 py-2 text-sm text-white bg-red-500 hover:bg-red-600 rounded-lg">Видалити</button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto -mx-2 flex h-[calc(100vh-10rem)] overflow-hidden border-y border-black/10 bg-white sm:mx-auto sm:h-[min(720px,calc(100vh-8rem))] sm:max-w-[900px] sm:rounded-lg sm:border sm:shadow-sm">
        <ChatSidebar
          threads={threads}
          activeId={activeId}
          setActiveId={setActiveId}
          token={token!}
          onRightClick={handleRightClick}
          fetchConversations={fetchConversations}
        />
        
        {activeThread ? (
          <ChatArea
            activeId={activeId!}
            activeThread={activeThread}
            user={user}
            token={token!}
            globalSocketMsg={globalSocketMsg}
            liveMessage={liveMessage}
            setActiveId={setActiveId}
            updateThreadLastMessage={updateThreadLastMessage}
            markAsRead={markAsRead}
          />
        ) : (
          <section className="hidden md:flex min-w-0 flex-1 flex-col items-center justify-center bg-[#f4f4f5] p-8 text-center border-l border-black/10">
            <p className="text-sm font-semibold text-gray-800">Виберіть розмову</p>
          </section>
        )}
      </div>
    </>
  );
};

export default Inbox;
