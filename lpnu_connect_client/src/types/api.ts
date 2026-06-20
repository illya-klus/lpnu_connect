export type Role = 'student' | 'moderator' | 'admin';

export interface Profile {
  uid: string;
  name: string;
  faculty: string;
  dept?: string | null;
  course: number;
  group: string;
  bio?: string | null;
  interests: string[];
  avatar_url?: string | null;
  role: Role;
  show_contacts?: boolean;
  telegram?: string | null;
  phone?: string | null;
  email?: string | null;
  created_at?: string | null;
}

export interface PostAuthor {
  uid: string;
  name: string;
  avatar_url?: string | null;
}

export interface FeedPost {
  id: string;
  author_id: string;
  /** Backend embeds author details when listing/getting posts. */
  author?: PostAuthor;
  text: string;
  tags: string[];
  scope: string;
  faculty?: string | null;
  group?: string | null;
  community_id?: string | null;
  community_name?: string | null;
  image_url?: string | null;
  like_count: number;
  comment_count: number;
  is_hidden: boolean;
  is_liked_by_me?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface FeedResponse {
  items: FeedPost[];
  next_cursor: string | null;
}

export interface Comment {
  id: string;
  post_id: string;
  author_id: string;
  /** Backend embeds the author's profile when listing/creating comments. */
  author?: PostAuthor | null;
  text: string;
  is_hidden: boolean;
  created_at?: string | null;
}

export interface LikeResponse {
  liked: boolean;
  like_count: number;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  type: string;
  owner_id: string;
  member_count: number;
  created_at?: string | null;
  /** Set by the server when listing — true if the requesting user is in this community. */
  is_member?: boolean;
  /** "owner" | "moderator" | "member" — only present when is_member=true. */
  member_role?: string | null;
}

export interface CalendarItem {
  id: string;
  author_id: string;
  kind: string;
  title: string;
  description: string;
  starts_at: string;
  ends_at?: string | null;
  location?: string | null;
  pinned: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface LabRequest {
  id: string;
  author_id: string;
  title: string;
  body: string;
  subject?: string | null;
  tech_stack: string[];
  status: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface UserSearchResult {
  uid: string;
  name: string;
  faculty: string;
  course: number;
  group: string;
  avatar_url?: string | null;
}

export interface Report {
  id: string;
  entity_type: string;
  entity_id: string;
  reason: string;
  reporter_id: string;
  status: string;
  notes?: string | null;
  created_at?: string | null;
}
