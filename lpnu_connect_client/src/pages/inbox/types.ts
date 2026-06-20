export interface MessageRead {
  id: number | string;
  chat_id: number;
  sender_uid: string;
  text: string;
  msg_type: string;
  file_url?: string;
  created_at: string;
  is_read: boolean;
}

export interface ConversationRead {
  chat_id: number;
  type?: 'direct' | 'group' | string;
  name?: string | null;
  interlocutor_uid: string | null;
  participant_uids?: string[];
  last_message: MessageRead | null;
  created_at: string;
  interlocutor_name?: string;
  interlocutor_avatar?: string;
  unread_count?: number;
}

export interface UserSearchResult {
  uid: string;
  name: string;
  faculty: string | null;
  group: string | null;
  avatar_url: string | null;
}
