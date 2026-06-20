import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../../context/ToastContext";
import { apiFetch, apiJson } from "../../lib/api";
import type { SocketMessage } from "../../context/NotificationContext";
import type { Profile } from "../../types/api";
import type { ConversationRead, MessageRead } from "./types";

interface ChatAreaProps {
  activeId: number;
  activeThread: ConversationRead;
  user: Profile | null;
  token: string;
  globalSocketMsg: SocketMessage | null;
  liveMessage: {
    eventId: number;
    chatId: number;
    message: MessageRead;
  } | null;
  setActiveId: React.Dispatch<React.SetStateAction<number | null>>;
  updateThreadLastMessage: (chatId: number, msg: MessageRead) => void;
  markAsRead: (chatId: number) => void;
}

const getSocketChatId = (data: SocketMessage): number | null => {
  const rawChatId = data.chat_id ?? data.message?.chat_id;
  const chatId = typeof rawChatId === "string" ? Number(rawChatId) : rawChatId;
  return typeof chatId === "number" && Number.isFinite(chatId) ? chatId : null;
};

const getMessageTime = (message: MessageRead) => {
  const time = new Date(message.created_at).getTime();
  return Number.isFinite(time) ? time : 0;
};

const upsertMessage = (messages: MessageRead[], message: MessageRead): MessageRead[] => {
  if (messages.some((item) => String(item.id) === String(message.id))) return messages;
  return [...messages, message].sort((a, b) => getMessageTime(a) - getMessageTime(b));
};

const mergeMessages = (...groups: MessageRead[][]): MessageRead[] => {
  const byId = new Map<string, MessageRead>();
  groups.flat().forEach((message) => {
    byId.set(String(message.id), message);
  });
  return Array.from(byId.values()).sort((a, b) => getMessageTime(a) - getMessageTime(b));
};

const ChatArea: React.FC<ChatAreaProps> = ({
  activeId,
  activeThread,
  user,
  token,
  globalSocketMsg,
  liveMessage: _liveMessage,
  setActiveId,
  updateThreadLastMessage,
  markAsRead,
}) => {
  const toast = useToast();
  const [messages, setMessages] = useState<MessageRead[]>([]);
  const [newMessageText, setNewMessageText] = useState("");
  
  // Пагінація
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevScrollHeight = useRef<number | null>(null);

  // Файли
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  // 1. Завантаження історії
  const loadMessages = useCallback(async (currentOffset: number) => {
    setIsLoadingHistory(true);
    try {
      const history = await apiJson<MessageRead[]>(
        `/chat/conversations/${activeId}/messages?limit=50&offset=${currentOffset}`,
        { token }
      );
      if (history.length < 50) setHasMore(false);

      const reversed = history.reverse();
      
      // Зберігаємо висоту скролу ПЕРЕД додаванням нових повідомлень
      if (currentOffset > 0 && scrollRef.current) {
        prevScrollHeight.current = scrollRef.current.scrollHeight;
      }

      setMessages((prev) => mergeMessages(reversed, prev));
      setOffset(currentOffset + 50);

      // Якщо це перше завантаження - скролимо в самий низ
      if (currentOffset === 0) {
        setTimeout(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }, 100);
      }
    } catch (err) {
      console.error(err);
      toast.error("Could not load messages.");
    } finally {
      setIsLoadingHistory(false);
    }
  }, [activeId, token, toast]);

  // Коли змінюється активний чат - обнуляємо стейт
  useEffect(() => {
    setMessages([]);
    setOffset(0);
    setHasMore(true);
    prevScrollHeight.current = null;
    void loadMessages(0);
    markAsRead(activeId);
  }, [activeId, loadMessages, markAsRead]);

  // Відновлення позиції скролу після підвантаження старих повідомлень
  useEffect(() => {
    if (prevScrollHeight.current !== null && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight - prevScrollHeight.current;
      prevScrollHeight.current = null;
    }
  }, [messages]);

  // Обробник скролу вгору
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    if (target.scrollTop === 0 && hasMore && !isLoadingHistory) {
      void loadMessages(offset);
    }
  };

  // 2. Обробка глобальних сокетів для ПОТОЧНОГО відкритого чату
  useEffect(() => {
    if (!globalSocketMsg) return;
    const data = globalSocketMsg;
    const socketChatId = getSocketChatId(data);

    if (data.type === "new_message" && socketChatId === activeId && data.message) {
      const message = data.message;
      setMessages((prev) => upsertMessage(prev, message));

      // Скролимо вниз при новому повідомленні
      setTimeout(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }, 100);

      if (message.sender_uid !== user?.uid) markAsRead(socketChatId);
    }

    if (data.type === "messages_read" && socketChatId === activeId && data.reader_uid !== user?.uid) {
      setMessages((prev) => prev.map((m) => (m.sender_uid === user?.uid ? { ...m, is_read: true } : m)));
    }
  }, [globalSocketMsg, activeId, markAsRead, user?.uid]);

  // 3. Відправка текстового повідомлення
  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!newMessageText.trim() || !activeId) return;
    const textToSend = newMessageText;
    setNewMessageText("");
    try {
      const sentMsg = await apiJson<MessageRead>(`/chat/conversations/${activeId}/messages`, {
        method: "POST", token, body: JSON.stringify({ text: textToSend, msg_type: "text" }),
      });
      setMessages((prev) => upsertMessage(prev, sentMsg));
      updateThreadLastMessage(activeId, sentMsg);
      setTimeout(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }, 100);
    } catch (err) {
      console.error(err);
      setNewMessageText(textToSend);
      toast.error("Could not send message.");
    }
  };

  // 4. Відправка файлу
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      // ВАЖЛИВО: Заміни URL нижче на свій реальний бекенд-роут для завантаження файлів (напр. /upload)
      const uploadRes = await apiFetch("/upload", {
        method: "POST",
        token,
        body: formData,
      });

      if (!uploadRes.ok) throw new Error("Upload failed");
      const uploadData = await uploadRes.json();
      const fileUrl = uploadData.url || uploadData.file_url; 

      const msgType = file.type.startsWith("image/") ? "image" : "file";

      const sentMsg = await apiJson<MessageRead>(`/chat/conversations/${activeId}/messages`, {
        method: "POST", token, body: JSON.stringify({ text: file.name, msg_type: msgType, file_url: fileUrl }),
      });

      setMessages((prev) => upsertMessage(prev, sentMsg));
      updateThreadLastMessage(activeId, sentMsg);
      setTimeout(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, 100);
    } catch {
      toast.error("File upload failed. Make sure the backend exposes /upload.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-white border-l border-black/10">
      <div className="flex items-center gap-3 border-b border-black/10 px-4 py-3 bg-white shadow-sm z-10">
        <button onClick={() => setActiveId(null)} className="md:hidden p-1 mr-1 text-gray-500 hover:bg-gray-100 rounded-full">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e9e5df] font-semibold text-[#404040] overflow-hidden">
          {activeThread.interlocutor_avatar ? (
            <img src={activeThread.interlocutor_avatar} alt="avatar" className="h-full w-full object-cover" />
          ) : (
            (activeThread.interlocutor_name || activeThread.interlocutor_uid || "G").charAt(0).toUpperCase()
          )}
        </div>
        <div>
          <h2 className="text-sm font-semibold truncate max-w-[150px] sm:max-w-none">
            {activeThread.interlocutor_name || activeThread.interlocutor_uid || "Group Chat"}
          </h2>
        </div>
      </div>

      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto p-4 bg-[#eff2f5] flex flex-col gap-3 relative">
        {isLoadingHistory && <p className="text-center text-xs text-gray-400 py-2">Завантаження...</p>}
        {messages.map((msg, idx) => {
          if (!msg) return null;
          const isMe = msg.sender_uid === user?.uid;
          const time = msg.created_at ? new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

          return (
            <div key={msg.id || idx} className={`flex flex-col max-w-[85%] sm:max-w-[65%] ${isMe ? "self-end" : "self-start"}`}>
              <div className={`px-3 py-2 rounded-2xl text-sm shadow-sm ${isMe ? "bg-[#eeffde] text-black rounded-br-sm" : "bg-white text-black rounded-bl-sm"}`}>
                
                {/* Рендер файлу або тексту */}
                {msg.msg_type === "image" && msg.file_url ? (
                  <div className="flex flex-col gap-1">
                    <img src={msg.file_url} alt="attachment" className="max-w-full rounded-md object-cover max-h-64" />
                    {msg.text && <span className="mt-1">{msg.text}</span>}
                  </div>
                ) : msg.msg_type === "file" && msg.file_url ? (
                  <a href={msg.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-blue-600 hover:underline break-all">
                    📎 {msg.text || "Завантажити файл"}
                  </a>
                ) : (
                  <span>{msg.text}</span>
                )}

                <div className={`flex items-center gap-1 mt-0.5 -mb-1 ${isMe ? "justify-end mr-1" : "ml-1"}`}>
                  {time && <span className="text-[9px] text-gray-400">{time}</span>}
                  {isMe && (
                    <div className="flex items-center">
                      {msg.is_read ? (
                        <svg className="w-3.5 h-3.5 text-[#42a5f5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M2 13l4 4L14 7" /><path d="M8 13l4 4L22 7" />
                        </svg>
                      ) : (
                        <svg className="w-3 h-3 text-[#42a5f5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-black/10 p-3 bg-[#eff2f5]">
        <form onSubmit={handleSendMessage} className="flex items-end gap-2 rounded-xl bg-white px-2 py-2 shadow-sm focus-within:ring-1 focus-within:ring-[#3390ec] transition-all relative">
          
          {/* Кнопка файлів */}
          <input type="file" className="hidden" ref={fileInputRef} onChange={handleFileChange} />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className={`p-2 transition rounded-full ${isUploading ? 'text-blue-500 animate-pulse' : 'text-gray-400 hover:text-[#3390ec]'}`}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
            </svg>
          </button>

          <input
            type="text"
            placeholder={isUploading ? "Завантаження файлу..." : "Напишіть повідомлення..."}
            disabled={isUploading}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm focus:outline-none py-1.5"
            value={newMessageText}
            onChange={(e) => setNewMessageText(e.target.value)}
          />

          <button type="submit" disabled={!newMessageText.trim() || isUploading} className={`p-2 rounded-full transition-colors ${newMessageText.trim() ? "text-[#3390ec] hover:bg-[#3390ec]/10" : "text-gray-300"}`}>
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" /></svg>
          </button>
        </form>
      </div>
    </section>
  );
};

const sameThreadHeader = (prev: ConversationRead, next: ConversationRead) =>
  prev.chat_id === next.chat_id &&
  prev.interlocutor_uid === next.interlocutor_uid &&
  prev.interlocutor_name === next.interlocutor_name &&
  prev.interlocutor_avatar === next.interlocutor_avatar;

export default memo(ChatArea, (prev, next) =>
  prev.activeId === next.activeId &&
  sameThreadHeader(prev.activeThread, next.activeThread) &&
  prev.user?.uid === next.user?.uid &&
  prev.token === next.token &&
  prev.globalSocketMsg === next.globalSocketMsg &&
  prev.setActiveId === next.setActiveId &&
  prev.updateThreadLastMessage === next.updateThreadLastMessage &&
  prev.markAsRead === next.markAsRead,
);
