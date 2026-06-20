import React, { useState, useEffect } from "react";
import { apiJson } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import type { ConversationRead, UserSearchResult } from "./types";

interface ChatSidebarProps {
  threads: ConversationRead[];
  activeId: number | null;
  setActiveId: React.Dispatch<React.SetStateAction<number | null>>;
  token: string;
  onRightClick: (e: React.MouseEvent, chatId: number) => void;
  fetchConversations: () => void;
}

const ChatSidebar: React.FC<ChatSidebarProps> = ({
  threads,
  activeId,
  setActiveId,
  token,
  onRightClick,
  fetchConversations,
}) => {
  const toast = useToast();
  const [isCreatingChat, setIsCreatingChat] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  // Multi-select recipients for group chats.
  const [picked, setPicked] = useState<UserSearchResult[]>([]);
  const [groupName, setGroupName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isGroup = picked.length >= 2;

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const delaySearch = setTimeout(async () => {
      try {
        const data = await apiJson<UserSearchResult[]>(
          `/users/search?q=${encodeURIComponent(searchQuery)}`,
          { token }
        );
        setSearchResults(data);
      } catch (err) {
        console.error("Search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 400);
    return () => clearTimeout(delaySearch);
  }, [searchQuery, token]);

  const resetCreate = () => {
    setIsCreatingChat(false);
    setSearchQuery("");
    setPicked([]);
    setGroupName("");
  };

  // Add a user to the picked-recipients chip list (or jump straight into the
  // existing direct chat when the user is already in one).
  const togglePicked = (user: UserSearchResult) => {
    if (picked.some((p) => p.uid === user.uid)) {
      setPicked((current) => current.filter((p) => p.uid !== user.uid));
      return;
    }
    if (picked.length === 0) {
      const existing = threads.find((t) => t.interlocutor_uid === user.uid && t.type !== "group");
      if (existing) {
        setActiveId(existing.chat_id);
        resetCreate();
        return;
      }
    }
    setPicked((current) => [...current, user]);
  };

  const handleCreate = async () => {
    if (picked.length === 0) return;
    setSubmitting(true);
    try {
      const body =
        picked.length === 1
          ? { recipient_uid: picked[0].uid }
          : { recipient_uids: picked.map((p) => p.uid), name: groupName.trim() || null };
      const res = await apiJson<{ chat_id: number }>("/chat/conversations", {
        method: "POST",
        token,
        body: JSON.stringify(body),
      });
      resetCreate();
      fetchConversations();
      setActiveId(res.chat_id);
    } catch {
      toast.error("Could not start conversation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className={`${activeId ? "hidden md:flex" : "flex"} w-full max-w-full md:max-w-[320px] flex-col border-r border-black/10`}>
      <div className="flex justify-between items-center border-b border-black/10 px-4 py-3 bg-white">
        <h1 className="text-lg font-semibold text-[#191919]">Messaging</h1>
        <button
          onClick={() => {
            setIsCreatingChat(!isCreatingChat);
            setSearchQuery("");
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 hover:bg-black/10 transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={isCreatingChat ? "M6 18L18 6M6 6l12 12" : "M12 4v16m8-8H4"}></path>
          </svg>
        </button>
      </div>

      {isCreatingChat && (
        <div className="flex flex-col bg-[#f3f2ef] border-b border-black/10">
          {/* Picked chips */}
          {picked.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-3 pt-3">
              {picked.map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => togglePicked(u)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0a66c2] px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  title="Remove"
                >
                  {u.name}
                  <span aria-hidden>×</span>
                </button>
              ))}
            </div>
          )}

          {isGroup && (
            <div className="px-3 pt-2">
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name (optional)"
                className="w-full rounded border border-black/20 px-3 py-1.5 text-sm focus:outline-none focus:border-[#0a66c2]"
              />
            </div>
          )}

          <div className="p-3 pb-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={picked.length ? "Add more people…" : "Search by name…"}
              className="w-full rounded border border-black/20 px-3 py-1.5 text-sm focus:outline-none focus:border-[#0a66c2]"
              autoFocus
            />
          </div>

          {searchQuery && (
            <div className="max-h-48 overflow-y-auto px-3 pb-3">
              {isSearching ? (
                <p className="text-[10px] text-center text-gray-500">Searching…</p>
              ) : (
                searchResults
                  .filter((u) => !picked.some((p) => p.uid === u.uid))
                  .map((sUser) => (
                    <button
                      key={sUser.uid}
                      onClick={() => togglePicked(sUser)}
                      className="flex w-full items-center gap-2 p-2 mb-1 bg-white rounded border border-gray-100 hover:border-[#0a66c2] text-left transition shadow-sm"
                    >
                      <div className="h-7 w-7 rounded-full bg-blue-100 text-[#0a66c2] flex items-center justify-center text-[10px] font-bold">
                        {sUser.name.charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold truncate">{sUser.name}</p>
                        <p className="text-[9px] text-gray-500 truncate">{sUser.faculty} • {sUser.group}</p>
                      </div>
                    </button>
                  ))
              )}
            </div>
          )}

          {picked.length > 0 && (
            <div className="flex justify-end gap-2 border-t border-black/10 bg-white px-3 py-2">
              <button
                type="button"
                onClick={resetCreate}
                className="rounded-full border border-black/15 px-3 py-1 text-xs font-semibold text-[#404040] hover:bg-black/[0.04]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={submitting}
                className="rounded-full bg-[#0a66c2] px-3 py-1 text-xs font-semibold text-white hover:bg-[#084f96] disabled:opacity-60"
              >
                {submitting ? "Creating…" : isGroup ? `Create group (${picked.length})` : "Start chat"}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {threads.map((t) => {
          const unreadCount = t.unread_count || 0;
          return (
            <button
              key={t.chat_id}
              onClick={() => setActiveId(t.chat_id)}
              onContextMenu={(e) => onRightClick(e, t.chat_id)}
              className={`flex w-full gap-3 border-b border-black/5 px-4 py-3 text-left hover:bg-gray-50 transition ${activeId === t.chat_id ? "bg-[#eef3f8]" : ""}`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e9e5df] font-semibold text-[#404040] overflow-hidden">
                {t.interlocutor_avatar ? (
                  <img src={t.interlocutor_avatar} alt="avatar" className="h-full w-full object-cover" />
                ) : (
                  (t.interlocutor_name || t.interlocutor_uid || "G").charAt(0).toUpperCase()
                )}
              </div>
              <div className="min-w-0 flex-1 py-0.5">
                <div className="flex justify-between items-center">
                  <p className="truncate text-sm font-semibold text-[#191919]">
                    {t.type === "group"
                      ? t.name || `Group · ${(t.participant_uids?.length ?? 0)} members`
                      : t.interlocutor_name || t.interlocutor_uid || "Conversation"}
                  </p>
                  {t.last_message && (
                    <span className="text-[10px] text-gray-400">
                      {new Date(t.last_message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-center mt-0.5">
                  <p className={`truncate text-xs ${unreadCount > 0 ? "font-bold text-[#191919]" : "text-gray-500"}`}>
                    {t.last_message?.msg_type !== "text" ? "📎 Файл" : t.last_message?.text || "Немає повідомлень"}
                  </p>
                  {unreadCount > 0 && (
                    <div className="ml-2 flex h-5 min-w-[20px] px-1 shrink-0 items-center justify-center rounded-full bg-[#3390ec] text-[11px] font-bold text-white shadow-sm">
                      {unreadCount}
                    </div>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
};

export default ChatSidebar;
