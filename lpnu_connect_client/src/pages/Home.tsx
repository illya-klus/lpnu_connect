import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PostCard from '../components/PostCard';
import { PostCardSkeleton } from '../components/Skeletons';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiJson } from '../lib/api';
import { formatRelativeTime } from '../lib/time';
import type { FeedPost, UserSearchResult } from '../types/api';

type CreateScope = 'global' | 'faculty' | 'group';
const FEED_PAGE_SIZE = 10;

const Home: React.FC = () => {
  const { getIdToken, profile } = useAuth();
  const toast = useToast();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [people, setPeople] = useState<Record<string, UserSearchResult>>({});
  const [error, setError] = useState<string | null>(null);
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createText, setCreateText] = useState('');
  const [createImageUrl, setCreateImageUrl] = useState('');
  const [createImageLoadFailed, setCreateImageLoadFailed] = useState(false);
  const [createTags, setCreateTags] = useState('');
  const [createScope, setCreateScope] = useState<CreateScope>('global');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const loadFeed = useCallback(async () => {
    setError(null);
    const token = await getIdToken();
    if (!token) {
      setIsLoadingFeed(false);
      return;
    }
    setIsLoadingFeed(true);
    try {
      const list = await apiJson<FeedPost[]>(`/posts?limit=${FEED_PAGE_SIZE}`, { token });
      setPosts(list);
      setHasMorePosts(list.length === FEED_PAGE_SIZE);
      const search = await apiJson<UserSearchResult[]>('/users/search?limit=100', { token });
      const map: Record<string, UserSearchResult> = {};
      search.forEach((u) => {
        map[u.uid] = u;
      });
      setPeople(map);
    } catch (e) {
      const msg = e instanceof ApiError ? e.body : String(e);
      setError(msg);
      toast.error({ title: 'Could not load feed.', message: msg });
    } finally {
      setIsLoadingFeed(false);
    }
  }, [getIdToken, toast]);

  const loadMorePosts = async () => {
    if (isLoadingFeed || isLoadingMore || !hasMorePosts || posts.length === 0) return;

    const token = await getIdToken();
    if (!token) return;

    const cursor = posts[posts.length - 1]?.id;
    if (!cursor) return;

    setIsLoadingMore(true);
    setError(null);
    try {
      const list = await apiJson<FeedPost[]>(
        `/posts?limit=${FEED_PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}`,
        { token },
      );
      setPosts((current) => {
        const seen = new Set(current.map((post) => post.id));
        return [...current, ...list.filter((post) => !seen.has(post.id))];
      });
      setHasMorePosts(list.length === FEED_PAGE_SIZE);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setError(message);
      toast.error({ title: 'Could not load more posts.', message });
    } finally {
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!isCreateOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isCreating) {
        setIsCreateOpen(false);
        setCreateError(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, isCreating]);

  // Prefer the author embedded in the post payload (always present from the
  // backend); fall back to the search-results cache; finally to a short UID.
  const authorName = (post: { author_id?: string; author?: { name?: string } }) => {
    const uid = post.author_id;
    if (post.author?.name) return post.author.name;
    if (!uid) return 'Unknown';
    if (profile?.uid === uid && profile.name) return profile.name;
    return people[uid]?.name ?? uid.slice(0, 8);
  };

  const authorSubtitle = (uid: string | undefined) => {
    if (!uid) return 'Member';
    const u = people[uid];
    if (!u) return profile?.uid === uid ? 'You' : 'Member';
    return `${u.faculty} - ${u.group}`;
  };

  const handlePostUpdated = (updated: FeedPost) => {
    setPosts((current) => current.map((post) => (post.id === updated.id ? updated : post)));
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((current) => current.filter((post) => post.id !== postId));
  };

  const closeCreateModal = () => {
    if (isCreating) return;
    setIsCreateOpen(false);
    setCreateError(null);
  };

  const resetCreateForm = () => {
    setCreateText('');
    setCreateImageUrl('');
    setCreateImageLoadFailed(false);
    setCreateTags('');
    setCreateScope('global');
    setCreateError(null);
  };

  const handleCreatePost = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = createText.trim();
    if (!text || isCreating) return;

    const token = await getIdToken();
    if (!token) return;

    const tags = createTags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await apiJson<FeedPost>('/posts', {
        method: 'POST',
        token,
        body: JSON.stringify({
          text,
          tags,
          scope: createScope,
          faculty: createScope === 'faculty' ? profile?.faculty ?? null : null,
          group: createScope === 'group' ? profile?.group ?? null : null,
          image_url: createImageUrl.trim() || null,
        }),
      });
      setPosts((current) => [created, ...current]);
      resetCreateForm();
      setIsCreateOpen(false);
      toast.success('Post published.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setCreateError(message);
      toast.error({ title: 'Could not publish post.', message });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="grid h-full grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
      <aside className="col-span-3 hidden flex-col lg:flex">
        <div className="rounded-lg border border-black/10 bg-white p-4 text-sm shadow-sm">
          <p className="font-semibold text-[#191919]">Your profile</p>
          <p className="mt-1 text-[#666666]">{profile?.name}</p>
          <p className="text-xs text-[#666666]">
            {profile?.faculty} - {profile?.group}
          </p>
        </div>
      </aside>

      <div className="col-span-1 overflow-y-auto pb-10 lg:col-span-6">
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-black/10 bg-white p-3 shadow-sm">
          <img
            src={
              profile?.avatar_url ??
              `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.name ?? 'You')}`
            }
            alt=""
            className="h-12 w-12 shrink-0 rounded-full object-cover"
          />
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="min-h-[44px] flex-1 rounded-full border border-black/15 bg-white px-4 text-left text-sm text-[#666666] transition hover:bg-black/[0.02]"
          >
            Start a post
          </button>
        </div>

        {error ? (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        {isLoadingFeed && posts.length === 0
          ? Array.from({ length: 3 }).map((_, index) => <PostCardSkeleton key={index} />)
          : null}

        {posts.map((post) => (
          <PostCard
            key={post.id}
            postId={post.id}
            authorId={post.author_id}
            authorName={authorName(post)}
            authorSubtitle={authorSubtitle(post.author_id)}
            timeLabel={formatRelativeTime(post.created_at)}
            avatarUrl={
              post.author?.avatar_url ??
              `https://ui-avatars.com/api/?name=${encodeURIComponent(authorName(post))}&background=e9e5df&color=191919`
            }
            communityName={post.community_name}
            text={post.text}
            imageUrl={post.image_url}
            likeCount={post.like_count}
            commentCount={post.comment_count}
            isLikedByMe={post.is_liked_by_me}
            onChanged={() => void loadFeed()}
            onDeleted={handlePostDeleted}
            onUpdated={handlePostUpdated}
          />
        ))}
        {isLoadingMore ? <PostCardSkeleton /> : null}
        {!isLoadingFeed && !error && posts.length > 0 && hasMorePosts ? (
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={() => void loadMorePosts()}
              disabled={isLoadingMore}
              className="rounded-full border border-black/15 bg-white px-5 py-2 text-sm font-semibold text-[#0a66c2] shadow-sm transition hover:bg-[#eef3f8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoadingMore ? 'Loading...' : 'Load more'}
            </button>
          </div>
        ) : null}
        {!isLoadingFeed && !error && posts.length > 0 && !hasMorePosts ? (
          <p className="mt-4 text-center text-sm text-[#666666]">You're all caught up.</p>
        ) : null}
        {!isLoadingFeed && !error && posts.length === 0 ? (
          <p className="text-center text-sm text-[#666666]">No posts yet. Create the first one.</p>
        ) : null}
      </div>

      <aside className="col-span-3 hidden lg:block">
        <div className="rounded-lg border border-black/10 bg-white p-4 text-sm shadow-sm">
          <p className="font-semibold text-[#191919]">People you may know</p>
          {isLoadingFeed && Object.keys(people).length === 0 ? (
            <div className="mt-3 space-y-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="flex animate-pulse items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-gray-200" />
                  <div className="h-3 w-28 rounded bg-gray-200" />
                </div>
              ))}
            </div>
          ) : null}
          {Object.keys(people).length > 0 ? (
            <ul className="mt-3 space-y-2">
              {Object.values(people)
                .filter((u) => u.uid !== profile?.uid)
                .slice(0, 8)
                .map((u) => (
                  <li key={u.uid}>
                    <Link
                      to={`/profile/${u.uid}`}
                      className="-mx-1 flex items-center gap-2 rounded px-1 py-1 text-xs hover:bg-black/[0.03]"
                    >
                      <img
                        src={
                          u.avatar_url ??
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&size=48`
                        }
                        alt=""
                        className="h-8 w-8 rounded-full"
                      />
                      <span className="truncate font-medium text-[#191919]">{u.name}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      </aside>

      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
          <button
            type="button"
            aria-label="Close create post modal"
            className="absolute inset-0 cursor-default"
            onClick={closeCreateModal}
          />
          <form
            onSubmit={(event) => void handleCreatePost(event)}
            className="relative z-10 w-full max-w-xl rounded-lg bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={
                    profile?.avatar_url ??
                    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.name ?? 'You')}`
                  }
                  alt=""
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#191919]">{profile?.name}</p>
                  <p className="truncate text-xs text-[#666666]">{profile?.faculty}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <textarea
                value={createText}
                onChange={(e) => setCreateText(e.target.value)}
                placeholder="What do you want to share?"
                className="min-h-36 w-full resize-y border-0 text-[16px] leading-relaxed text-[#191919] outline-none placeholder:text-[#777777]"
                maxLength={5000}
                autoFocus
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#666666]">
                    Scope
                  </span>
                  <select
                    value={createScope}
                    onChange={(e) => setCreateScope(e.target.value as CreateScope)}
                    className="h-10 w-full rounded-lg border border-black/15 bg-white px-3 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  >
                    <option value="global">Global</option>
                    <option value="faculty">Faculty</option>
                    <option value="group">Group</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#666666]">
                    Tags
                  </span>
                  <input
                    value={createTags}
                    onChange={(e) => setCreateTags(e.target.value)}
                    placeholder="labs, exam, help"
                    className="h-10 w-full rounded-lg border border-black/15 bg-white px-3 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#666666]">
                  Image URL
                </span>
                <input
                  type="url"
                  value={createImageUrl}
                  onChange={(e) => {
                    setCreateImageUrl(e.target.value);
                    setCreateImageLoadFailed(false);
                  }}
                  placeholder="https://..."
                  className="h-10 w-full rounded-lg border border-black/15 bg-white px-3 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>

              {createImageUrl.trim() && !createImageLoadFailed ? (
                <div className="overflow-hidden rounded-lg border border-black/10">
                  <img
                    src={createImageUrl.trim()}
                    alt=""
                    onLoad={() => setCreateImageLoadFailed(false)}
                    onError={() => setCreateImageLoadFailed(true)}
                    className="max-h-56 w-full object-cover"
                  />
                </div>
              ) : null}

              {createImageUrl.trim() && createImageLoadFailed ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Image preview could not be loaded. Check the URL or try another image link.
                </div>
              ) : null}

              {createError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {createError}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between border-t border-black/10 px-5 py-4">
              <span className="text-xs text-[#666666]">{createText.trim().length}/5000</span>
              <button
                type="submit"
                disabled={!createText.trim() || isCreating}
                className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
              >
                {isCreating ? 'Posting...' : 'Post'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export default Home;
